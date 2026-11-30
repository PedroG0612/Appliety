from rest_framework.decorators import throttle_classes
from rest_framework.throttling import SimpleRateThrottle


class _ScopeThrottle(SimpleRateThrottle):
    """Rate limit with a fixed scope (rates live in settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]).

    Keyed by user id when authenticated, otherwise by client IP.
    """

    scope = ""

    def get_cache_key(self, request, view):
        ident = request.user.pk if request.user and request.user.is_authenticated else self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


def scoped(scope: str):
    cls = type(f"{scope.title().replace('_', '')}Throttle", (_ScopeThrottle,), {"scope": scope})
    return throttle_classes([cls])
