from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.generics import ListAPIView
from rest_framework.response import Response

from apps.social.serializers import author_payload

from .models import CATEGORY_TYPES, MUTABLE_CATEGORIES, TYPE_CATEGORY, Notification, NotificationPreference


class NotificationSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    actor = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = ["id", "type", "category", "title", "body", "link", "is_read", "created_at", "actor_name", "actor"]

    def get_actor_name(self, obj):
        return obj.actor.display_name if obj.actor else None

    def get_actor(self, obj):
        return author_payload(obj.actor) if obj.actor else None

    def get_category(self, obj):
        return TYPE_CATEGORY.get(obj.type, "other")

    def get_is_read(self, obj):
        return obj.read_at is not None


class NotificationListView(ListAPIView):
    """Own notifications. Filters: ``unread=1`` and ``category=applications|connections|messages|…``.

    The response also carries ``counts`` (all, unread and per category) for the sidebar.
    """

    serializer_class = NotificationSerializer

    def _base(self):
        return Notification.objects.filter(recipient=self.request.user)

    def get_queryset(self):
        qs = self._base().select_related("actor__candidate_profile", "actor__company_profile")
        if self.request.query_params.get("unread") == "1":
            qs = qs.filter(read_at__isnull=True)
        category = self.request.query_params.get("category")
        if category in CATEGORY_TYPES:
            qs = qs.filter(type__in=CATEGORY_TYPES[category])
        return qs

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        agg = self._base().aggregate(
            all=Count("id"),
            unread=Count("id", filter=Q(read_at__isnull=True)),
            **{cat: Count("id", filter=Q(type__in=types)) for cat, types in CATEGORY_TYPES.items()},
        )
        response.data["counts"] = agg
        return response


@api_view(["GET"])
def unread_count(request):
    from apps.messaging.services import unread_conversations_count

    return Response({
        "notifications": Notification.objects.filter(recipient=request.user, read_at__isnull=True).count(),
        "messages": unread_conversations_count(request.user),
    })


@api_view(["POST"])
def mark_read(request, pk: int):
    updated = Notification.objects.filter(pk=pk, recipient=request.user, read_at__isnull=True).update(read_at=timezone.now())
    return Response({"updated": updated})


@api_view(["POST"])
def mark_all_read(request):
    updated = Notification.objects.filter(recipient=request.user, read_at__isnull=True).update(read_at=timezone.now())
    return Response({"updated": updated})


@api_view(["GET", "PATCH"])
def preferences(request):
    """Which notification categories the user receives. PATCH accepts any subset of booleans."""
    pref = NotificationPreference.objects.filter(user=request.user).first() or NotificationPreference(user=request.user)
    if request.method == "PATCH":
        changed = False
        for field in MUTABLE_CATEGORIES:
            if field in request.data:
                value = request.data[field]
                if not isinstance(value, bool):
                    return Response({"detail": f"'{field}' deve ser verdadeiro ou falso."}, status=400)
                setattr(pref, field, value)
                changed = True
        if changed:
            pref.save()
    return Response({field: getattr(pref, field) for field in MUTABLE_CATEGORIES})
