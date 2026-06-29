"""Helpers for auth-event logging (monitoring / intrusion detection)."""


def client_ip(request) -> str:
    """Best-effort client IP for logs.

    Behind a proxy (Render terminates TLS at one), the real client is the first
    entry of X-Forwarded-For; fall back to REMOTE_ADDR otherwise.
    """
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "")
