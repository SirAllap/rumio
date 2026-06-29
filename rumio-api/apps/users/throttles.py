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
