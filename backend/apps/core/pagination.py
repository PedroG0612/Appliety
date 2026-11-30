from rest_framework.pagination import CursorPagination, PageNumberPagination


class StandardPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class FeedCursorPagination(CursorPagination):
    """Stable pagination for feeds where new items are inserted at the top."""

    page_size = 10
    ordering = ("-created_at", "-id")
