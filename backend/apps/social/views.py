from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, F, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes
from rest_framework.generics import ListAPIView
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from apps.accounts import linkedin
from apps.core import storage
from apps.core.exceptions import ServiceError
from apps.core.pagination import FeedCursorPagination
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.profiles.models import CandidateProfile
from apps.profiles.serializers import CandidateSummarySerializer

from .models import Comment, Connection, Post, PostLike
from .serializers import CommentSerializer, PostSerializer

User = get_user_model()
AUTHOR_RELATED = ("author__candidate_profile", "author__company_profile")


def _require_verified(user):
    if not user.email_verified:
        raise ServiceError("Confirme seu e-mail para interagir na comunidade.", code="email_not_verified", http_status=403)


def posts_queryset(user):
    return (Post.objects.filter(is_hidden=False, author__is_active=True)
            .select_related("author", *AUTHOR_RELATED)
            .annotate(liked_by_me=Exists(PostLike.objects.filter(post=OuterRef("pk"), user=user))))


class FeedView(ListAPIView):
    serializer_class = PostSerializer
    pagination_class = FeedCursorPagination

    def get_queryset(self):
        qs = posts_queryset(self.request.user)
        author = self.request.query_params.get("author")
        if author and author.isdigit():
            qs = qs.filter(author_id=int(author))
        return qs


@api_view(["POST"])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def create_post(request):
    _require_verified(request.user)
    s = PostSerializer(data={"content": request.data.get("content", "")}, context={"request": request})
    s.is_valid(raise_exception=True)
    image = request.FILES.get("image")
    path = storage.store_public_image(image, "post", request.user.id).path if image else ""
    post = Post.objects.create(author=request.user, content=s.validated_data["content"].strip(), image_path=path)
    data = PostSerializer(posts_queryset(request.user).get(pk=post.pk), context={"request": request}).data
    if _truthy(request.data.get("share_linkedin")):
        # Text only. A LinkedIn failure never undoes the Appliety post; the result tells the UI what happened.
        data["linkedin"] = linkedin.share_text(request.user, post.content).as_dict()
    return Response(data, status=201)


def _truthy(value) -> bool:
    return str(value).lower() in {"1", "true", "yes", "on"}


@api_view(["PATCH", "DELETE"])
def post_detail(request, pk: int):
    post = get_object_or_404(Post, pk=pk, author=request.user)
    if request.method == "DELETE":
        image = post.image_path
        post.delete()
        if image:
            transaction.on_commit(lambda: storage.delete_public(image))
        return Response(status=204)
    s = PostSerializer(post, data={"content": request.data.get("content", "")}, partial=True, context={"request": request})
    s.is_valid(raise_exception=True)
    post.content = s.validated_data["content"].strip()
    post.edited = True
    post.save(update_fields=["content", "edited", "updated_at"])
    return Response(PostSerializer(posts_queryset(request.user).get(pk=pk), context={"request": request}).data)


@api_view(["POST", "DELETE"])
def like_post(request, pk: int):
    post = get_object_or_404(Post.objects.select_related("author"), pk=pk, is_hidden=False)
    if request.method == "POST":
        _require_verified(request.user)
        try:
            with transaction.atomic():
                PostLike.objects.create(post=post, user=request.user)
                Post.objects.filter(pk=pk).update(likes_count=F("likes_count") + 1)
            notify(post.author, Notification.Type.POST_LIKE, f"{request.user.display_name} curtiu sua publicação",
                   post.content[:120], f"/publicacoes/{post.id}", actor=request.user)
        except IntegrityError:
            pass  # already liked: idempotent
    else:
        deleted, _ = PostLike.objects.filter(post=post, user=request.user).delete()
        if deleted:
            Post.objects.filter(pk=pk, likes_count__gt=0).update(likes_count=F("likes_count") - 1)
    post.refresh_from_db(fields=["likes_count"])
    return Response({"liked": request.method == "POST", "likes_count": post.likes_count})


@api_view(["GET"])
def post_single(request, pk: int):
    post = get_object_or_404(posts_queryset(request.user), pk=pk)
    return Response(PostSerializer(post, context={"request": request}).data)


@api_view(["GET", "POST"])
def post_comments(request, pk: int):
    post = get_object_or_404(Post.objects.select_related("author"), pk=pk, is_hidden=False)
    if request.method == "POST":
        _require_verified(request.user)
        s = CommentSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            comment = Comment.objects.create(post=post, author=request.user, content=s.validated_data["content"].strip())
            Post.objects.filter(pk=pk).update(comments_count=F("comments_count") + 1)
        notify(post.author, Notification.Type.POST_COMMENT, f"{request.user.display_name} comentou sua publicação",
               comment.content[:120], f"/publicacoes/{post.id}", actor=request.user)
        comment = Comment.objects.select_related("author", *AUTHOR_RELATED).get(pk=comment.pk)
        return Response(CommentSerializer(comment, context={"request": request}).data, status=201)
    comments = (Comment.objects.filter(post=post, is_hidden=False, author__is_active=True)
                .select_related("author", *AUTHOR_RELATED).order_by("created_at")[:200])
    return Response(CommentSerializer(comments, many=True, context={"request": request}).data)


@api_view(["PATCH", "DELETE"])
def comment_detail(request, pk: int):
    comment = get_object_or_404(Comment.objects.select_related("author", *AUTHOR_RELATED), pk=pk, author=request.user)
    if request.method == "DELETE":
        with transaction.atomic():
            Post.objects.filter(pk=comment.post_id, comments_count__gt=0).update(comments_count=F("comments_count") - 1)
            comment.delete()
        return Response(status=204)
    s = CommentSerializer(comment, data=request.data, partial=True, context={"request": request})
    s.is_valid(raise_exception=True)
    comment.content = s.validated_data["content"].strip()
    comment.edited = True
    comment.save(update_fields=["content", "edited", "updated_at"])
    return Response(CommentSerializer(comment, context={"request": request}).data)


# -- connections (candidates only) ----------------------------------------------
def _ensure_candidate(user):
    if not user.is_candidate:
        raise ServiceError("Conexões estão disponíveis apenas entre candidatos.", http_status=403)


def _connection_payload(conn: Connection, me) -> dict:
    other = conn.addressee if conn.requester_id == me.id else conn.requester
    return {
        "id": conn.id, "status": conn.status, "direction": "outgoing" if conn.requester_id == me.id else "incoming",
        "created_at": conn.created_at, "user": CandidateSummarySerializer(other.candidate_profile).data,
    }


def _conn_qs():
    return Connection.objects.select_related("requester__candidate_profile", "addressee__candidate_profile")


@api_view(["GET"])
def connections_list(request):
    me = request.user
    if not me.is_candidate:
        return Response({"results": []})
    kind = request.query_params.get("type", "accepted")
    qs = _conn_qs().filter(Q(requester=me) | Q(addressee=me))
    if kind == "incoming":
        qs = qs.filter(addressee=me, status=Connection.Status.PENDING)
    elif kind == "outgoing":
        qs = qs.filter(requester=me, status=Connection.Status.PENDING)
    else:
        qs = qs.filter(status=Connection.Status.ACCEPTED)
    qs = qs.filter(requester__is_active=True, addressee__is_active=True).order_by("-created_at")[:500]
    return Response({"results": [_connection_payload(c, me) for c in qs]})


@api_view(["GET"])
def connection_status(request, user_id: int):
    me = request.user
    conn = Connection.objects.filter(pair_key=Connection.make_pair_key(me.id, user_id),
                                     status__in=[Connection.Status.PENDING, Connection.Status.ACCEPTED]).first()
    if conn is None:
        return Response({"status": "none", "id": None})
    direction = "outgoing" if conn.requester_id == me.id else "incoming"
    return Response({"status": conn.status, "direction": direction, "id": conn.id})


@api_view(["POST"])
def request_connection(request):
    me = request.user
    _ensure_candidate(me)
    _require_verified(me)
    target = get_object_or_404(User, pk=request.data.get("user_id"), is_active=True)
    if target.id == me.id:
        raise ServiceError("Você não pode se conectar com você mesmo.")
    if not target.is_candidate:
        raise ServiceError("Conexões estão disponíveis apenas entre candidatos.")
    if target.candidate_profile.visibility == CandidateProfile.Visibility.PRIVATE:
        raise ServiceError("Este perfil não aceita pedidos de conexão.")
    key = Connection.make_pair_key(me.id, target.id)
    existing = Connection.objects.filter(pair_key=key, status__in=[Connection.Status.PENDING, Connection.Status.ACCEPTED]).first()
    if existing:
        if existing.status == Connection.Status.ACCEPTED:
            raise ServiceError("Vocês já estão conectados.", code="already_connected", http_status=409)
        raise ServiceError("Já existe um pedido de conexão pendente entre vocês.", code="pending_exists", http_status=409)
    try:
        conn = Connection.objects.create(requester=me, addressee=target, pair_key=key)
    except IntegrityError as exc:
        raise ServiceError("Já existe um pedido de conexão pendente entre vocês.", http_status=409) from exc
    notify(target, Notification.Type.CONNECTION_REQUEST, f"{me.display_name} quer se conectar com você",
           me.candidate_profile.headline, "/conexoes?aba=recebidos", actor=me)
    return Response(_connection_payload(_conn_qs().get(pk=conn.pk), me), status=status.HTTP_201_CREATED)


@api_view(["POST"])
def connection_action(request, pk: int, action: str):
    me = request.user
    conn = get_object_or_404(_conn_qs(), pk=pk)
    if action in ("accept", "reject"):
        if conn.addressee_id != me.id or conn.status != Connection.Status.PENDING:
            raise ServiceError("Este pedido não pode mais ser respondido.", http_status=400)
        conn.status = Connection.Status.ACCEPTED if action == "accept" else Connection.Status.REJECTED
        conn.responded_at = timezone.now()
        conn.save(update_fields=["status", "responded_at"])
        if action == "accept":
            notify(conn.requester, Notification.Type.CONNECTION_ACCEPTED, f"{me.display_name} aceitou sua conexão",
                   "", f"/perfil/{me.candidate_profile.id}", actor=me)
        return Response(_connection_payload(conn, me))
    if action == "cancel":
        if conn.requester_id != me.id or conn.status != Connection.Status.PENDING:
            raise ServiceError("Apenas pedidos pendentes enviados por você podem ser cancelados.")
        conn.delete()
        return Response(status=204)
    if action == "remove":
        if me.id not in (conn.requester_id, conn.addressee_id) or conn.status != Connection.Status.ACCEPTED:
            raise ServiceError("Conexão não encontrada.", http_status=404)
        conn.delete()
        return Response(status=204)
    return Response({"detail": "Ação inválida."}, status=400)


@api_view(["GET"])
def connection_suggestions(request):
    """People who share skills with the user and are not yet connected (excludes private profiles)."""
    me = request.user
    if not me.is_candidate:
        return Response({"results": []})
    profile = me.candidate_profile
    my_skills = list(profile.skills.values_list("skill_id", flat=True))
    linked = set()
    for a, b in Connection.objects.filter(Q(requester=me) | Q(addressee=me), status__in=[Connection.Status.PENDING, Connection.Status.ACCEPTED]).values_list("requester_id", "addressee_id"):
        linked |= {a, b}
    qs = (CandidateProfile.objects.select_related("user").filter(user__is_active=True)
          .exclude(user_id__in=linked | {me.id}).exclude(visibility=CandidateProfile.Visibility.PRIVATE)
          .annotate(shared=Count("skills", filter=Q(skills__skill_id__in=my_skills)))
          .order_by("-shared", "-updated_at")[:6])
    return Response({"results": [{**CandidateSummarySerializer(p).data, "shared_skills": p.shared} for p in qs]})
