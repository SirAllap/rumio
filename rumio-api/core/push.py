"""Expo push notifications.

Thin wrapper over Expo's push API so the backend can deliver pushes (e.g. the
web's "send this route to my phone"). Outbound HTTP uses ``urllib`` to match
``core.osm`` / ``core.thumbnail`` — no extra dependency.

Pushes are best-effort: any network/HTTP error is logged and swallowed so a
failed push never breaks the request that triggered it.

See https://docs.expo.dev/push-notifications/sending-notifications/.
"""

import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

logger = logging.getLogger("rumio.push")

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
_HTTP_TIMEOUT = 10


def is_expo_token(token: str) -> bool:
    """True for tokens shaped like ``ExponentPushToken[...]`` (Expo's format)."""
    return bool(token) and (
        token.startswith("ExponentPushToken[") or token.startswith("ExpoPushToken[")
    )


def send_push(tokens, title: str, body: str, data: dict | None = None) -> dict:
    """Send one notification to many Expo push tokens.

    Returns ``{"accepted": int, "invalid": [token, ...]}`` where ``invalid`` are
    tokens Expo reports as ``DeviceNotRegistered`` (the caller should delete
    them). Returns ``accepted == 0`` on any transport error.
    """
    valid = [t for t in tokens if is_expo_token(t)]
    if not valid:
        return {"accepted": 0, "invalid": []}

    messages = [
        {"to": t, "title": title, "body": body, "sound": "default", "data": data or {}}
        for t in valid
    ]
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    access = getattr(settings, "EXPO_ACCESS_TOKEN", "")
    if access:
        headers["Authorization"] = f"Bearer {access}"

    req = urllib.request.Request(
        EXPO_PUSH_URL,
        data=json.dumps(messages).encode(),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=_HTTP_TIMEOUT) as resp:
            payload = json.loads(resp.read().decode())
    except (urllib.error.URLError, OSError, ValueError) as exc:
        logger.warning("expo push failed: %s", exc)
        return {"accepted": 0, "invalid": []}

    # Expo replies {"data": [{"status": "ok"|"error", "details": {...}}, ...]},
    # one ticket per message, in order.
    tickets = payload.get("data", []) if isinstance(payload, dict) else []
    accepted, invalid = 0, []
    for token, ticket in zip(valid, tickets, strict=False):
        if not isinstance(ticket, dict):
            continue
        if ticket.get("status") == "ok":
            accepted += 1
        elif (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
            invalid.append(token)
    return {"accepted": accepted, "invalid": invalid}
