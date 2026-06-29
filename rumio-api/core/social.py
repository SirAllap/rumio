"""Verify third-party OIDC ID tokens (Google, Apple) for social login.

A signed-in client obtains an ID token from the provider's native/JS SDK and
sends it to ``/api/auth/social/``. We verify the token's signature against the
provider's published JWKS and check its issuer, audience and expiry, then trust
the ``email``/``sub`` claims to find-or-create the Rumio account. The provider
has already verified the email, so no Rumio verification email is needed.
"""
import jwt
from django.conf import settings


class SocialAuthError(Exception):
    """Raised when an ID token can't be verified or the provider is disabled."""


_PROVIDERS = {
    "google": {
        "jwks_uri": "https://www.googleapis.com/oauth2/v3/certs",
        "issuers": {"https://accounts.google.com", "accounts.google.com"},
        "audiences_setting": "GOOGLE_CLIENT_IDS",
    },
    "apple": {
        "jwks_uri": "https://appleid.apple.com/auth/keys",
        "issuers": {"https://appleid.apple.com"},
        "audiences_setting": "APPLE_CLIENT_IDS",
    },
}

# PyJWKClient caches fetched signing keys; keep one per JWKS URL.
_jwk_clients: dict[str, jwt.PyJWKClient] = {}


def _jwk_client(uri: str) -> jwt.PyJWKClient:
    client = _jwk_clients.get(uri)
    if client is None:
        client = jwt.PyJWKClient(uri)
        _jwk_clients[uri] = client
    return client


def _truthy(value) -> bool:
    # Providers send email_verified as a bool or the string "true"/"false".
    return value is True or str(value).lower() == "true"


def verify_id_token(provider: str, token: str) -> dict:
    """Verify an ID token and return ``{"sub", "email", "name"}``.

    Raises ``SocialAuthError`` for an unknown/disabled provider or any token
    that fails signature, issuer, audience, expiry or email-verification checks.
    """
    cfg = _PROVIDERS.get(provider)
    if cfg is None:
        raise SocialAuthError("Unsupported provider.")

    audiences = getattr(settings, cfg["audiences_setting"])
    if not audiences:
        raise SocialAuthError(f"{provider.title()} login is not configured.")

    try:
        signing_key = _jwk_client(cfg["jwks_uri"]).get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=list(audiences),
            # Issuer is checked below against the provider's set (Google has two).
            options={"require": ["exp", "iss", "aud", "sub"]},
        )
    except Exception as exc:
        # jwt decode errors or a JWKS transport/lookup failure — treat any
        # failure to verify as an invalid token rather than a 500.
        raise SocialAuthError("Could not verify the sign-in token.") from exc

    if claims.get("iss") not in cfg["issuers"]:
        raise SocialAuthError("Invalid token issuer.")

    email = claims.get("email")
    if not email or not _truthy(claims.get("email_verified", False)):
        raise SocialAuthError("A verified email is required for social login.")

    return {
        "sub": claims["sub"],
        "email": email,
        "name": claims.get("name", "") or "",
    }
