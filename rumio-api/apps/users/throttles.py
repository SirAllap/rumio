from rest_framework.throttling import SimpleRateThrottle


class LoginRateThrottle(SimpleRateThrottle):
    """Per-IP throttle for login attempts (brute-force protection).

    Rate comes from DEFAULT_THROTTLE_RATES["login"].
    """

    scope = "login"

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class PasswordResetRateThrottle(SimpleRateThrottle):
    """Per-IP throttle for password-reset requests (email-bomb protection).

    Rate comes from DEFAULT_THROTTLE_RATES["password_reset"].
    """

    scope = "password_reset"

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class UsernameRateThrottle(SimpleRateThrottle):
    """Per-account throttle for login attempts, keyed on the submitted username.

    Complements the per-IP throttle: it caps how fast any single account can be
    attacked even from many IPs. The rate is generous so it slows credential
    stuffing without becoming a lock-out-the-victim DoS. Requests without a
    username aren't throttled here (the per-IP throttle still applies).
    """

    scope = "login_user"

    def get_cache_key(self, request, view):
        username = (request.data.get("username") or "").strip().lower()
        if not username:
            return None  # nothing to key on → not throttled by this class
        return self.cache_format % {"scope": self.scope, "ident": username}
