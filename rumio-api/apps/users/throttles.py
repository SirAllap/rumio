import hashlib

from rest_framework.throttling import SimpleRateThrottle


class LoginRateThrottle(SimpleRateThrottle):
    """Throttle login attempts, keyed on submitted username *and* client IP.

    Keying on the username as well as the IP limits credential-stuffing
    against a single account from many rotating IPs (which a pure per-IP key
    would not catch), while still capping brute force from one source.

    Rate comes from DEFAULT_THROTTLE_RATES["login"].
    """

    scope = "login"

    def get_cache_key(self, request, view):
        username = ""
        if request.method == "POST":
            data = getattr(request, "data", None) or {}
            username = (data.get("username") or "").strip().lower()
        # Hash to keep the key bounded and avoid leaking the raw username.
        ident = self.get_ident(request)
        digest = hashlib.sha256(f"{username}|{ident}".encode()).hexdigest()
        return self.cache_format % {"scope": self.scope, "ident": digest}


class RegisterRateThrottle(SimpleRateThrottle):
    """Per-IP throttle for the registration endpoint (anti-flood/enumeration).

    Rate comes from DEFAULT_THROTTLE_RATES["register"].
    """

    scope = "register"

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class RefreshRateThrottle(SimpleRateThrottle):
    """Per-IP throttle for the token-refresh endpoint.

    Rate comes from DEFAULT_THROTTLE_RATES["refresh"].
    """

    scope = "refresh"

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }
