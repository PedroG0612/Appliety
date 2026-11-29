from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.generics import ListAPIView
from rest_framework.response import Response

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = ["id", "type", "title", "body", "link", "is_read", "created_at", "actor_name"]

    def get_actor_name(self, obj):
        return obj.actor.display_name if obj.actor else None

    def get_is_read(self, obj):
        return obj.read_at is not None


class NotificationListView(ListAPIView):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(recipient=self.request.user).select_related(
            "actor__candidate_profile", "actor__company_profile"
        )
        if self.request.query_params.get("unread") == "1":
            qs = qs.filter(read_at__isnull=True)
        return qs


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
