from rest_framework import serializers

from apps.core.storage import public_url

from .models import Comment, Post


def author_payload(user) -> dict:
    data = {"user_id": user.id, "role": user.role, "name": user.display_name, "avatar_url": None, "headline": "",
            "profile_id": None, "is_verified": False}
    if user.is_candidate and hasattr(user, "candidate_profile"):
        p = user.candidate_profile
        data.update(avatar_url=public_url(p.avatar_path), headline=p.headline, profile_id=p.id)
    elif user.is_company and hasattr(user, "company_profile"):
        c = user.company_profile
        data.update(avatar_url=public_url(c.logo_path), headline=c.industry or "Empresa", profile_id=c.id, is_verified=c.is_verified)
    return data


class AuthorField(serializers.Field):
    def to_representation(self, value):
        return author_payload(value)


class CommentSerializer(serializers.ModelSerializer):
    author = AuthorField(read_only=True)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ["id", "author", "content", "edited", "created_at", "is_mine"]
        extra_kwargs = {"content": {"min_length": 1, "max_length": 1500}}

    def get_is_mine(self, obj):
        request = self.context.get("request")
        return bool(request and obj.author_id == request.user.id)


class PostSerializer(serializers.ModelSerializer):
    author = AuthorField(read_only=True)
    image_url = serializers.SerializerMethodField()
    liked_by_me = serializers.BooleanField(read_only=True, default=False)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = ["id", "author", "content", "image_url", "likes_count", "comments_count", "liked_by_me", "edited",
                  "created_at", "updated_at", "is_mine"]
        read_only_fields = ["likes_count", "comments_count", "edited"]
        extra_kwargs = {"content": {"min_length": 1, "max_length": 3000}}

    def get_image_url(self, obj):
        return public_url(obj.image_path)

    def get_is_mine(self, obj):
        request = self.context.get("request")
        return bool(request and obj.author_id == request.user.id)
