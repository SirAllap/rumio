"""Transactional email helpers for account verification and password reset.

Both build a tokenized link back to the web frontend. The uid is the user's pk
base64-encoded; the token is a signed, time-limited, single-use value from the
relevant generator. Delivery uses whatever ``EMAIL_BACKEND`` is configured
(console in development, SMTP in production).
"""
from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from .tokens import email_verification_token


def _link(path: str, user) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    return f"{settings.FRONTEND_URL}/{path}?uid={uid}"


def send_verification_email(user) -> None:
    """Email the user a link to confirm their address. Best-effort."""
    if not user.email:
        return
    token = email_verification_token.make_token(user)
    link = f"{_link('verify-email', user)}&token={token}"
    send_mail(
        subject="Verify your Rumio email",
        message=(
            f"Hi {user.name or user.username},\n\n"
            "Confirm your email address to finish setting up your Rumio "
            f"account:\n\n{link}\n\n"
            "If you didn't create a Rumio account, you can ignore this email."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=True,
    )


def send_password_reset_email(user) -> None:
    """Email the user a link to choose a new password. Best-effort."""
    if not user.email:
        return
    token = default_token_generator.make_token(user)
    link = f"{_link('reset-password', user)}&token={token}"
    send_mail(
        subject="Reset your Rumio password",
        message=(
            f"Hi {user.name or user.username},\n\n"
            "We received a request to reset your Rumio password. Choose a new "
            f"one here:\n\n{link}\n\n"
            "This link expires shortly. If you didn't request a reset, you can "
            "safely ignore this email — your password won't change."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=True,
    )
