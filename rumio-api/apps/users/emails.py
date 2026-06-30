"""Transactional email helpers for account verification and password reset.

Both build a tokenized link back to the web frontend. The uid is the user's pk
base64-encoded; the token is a signed, time-limited, single-use value from the
relevant generator. Delivery uses whatever ``EMAIL_BACKEND`` is configured
(console in development, SMTP in production).

Each email is sent as multipart: a plain-text body (always) plus a branded HTML
alternative, so clients that block HTML still get a readable message.
"""
from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode

from .tokens import email_verification_token

# Brand
_BRAND = "Rumio"
_PRIMARY = "#15803d"  # primary green (matches the apps)


def _link(path: str, user) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    return f"{settings.FRONTEND_URL}/{path}?uid={uid}"


def _html(*, heading: str, intro: str, button_label: str, link: str, footer: str) -> str:
    """Wrap a call-to-action in a simple, email-client-safe branded layout.

    Table-based with inline styles (Gmail/Outlook strip <style> and flexbox), on
    a light background, with a green header band and a primary button.
    """
    return f"""\
<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
        <tr><td style="background:{_PRIMARY};padding:20px 28px;">
          <span style="color:#ffffff;font-size:20px;font-weight:800;letter-spacing:-0.3px;">{_BRAND}</span>
        </td></tr>
        <tr><td style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:20px;color:#111827;">{heading}</h1>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151;">{intro}</p>
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:{_PRIMARY};">
            <a href="{link}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">{button_label}</a>
          </td></tr></table>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#6b7280;">
            Or paste this link into your browser:<br>
            <a href="{link}" style="color:{_PRIMARY};word-break:break-all;">{link}</a>
          </p>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#6b7280;">{footer}</p>
        </td></tr>
        <tr><td style="padding:16px 28px;border-top:1px solid #e5e7eb;">
          <span style="font-size:12px;color:#9ca3af;">© {_BRAND} · Discover and share outdoor GPS routes</span>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>"""


def send_verification_email(user) -> None:
    """Email the user a link to confirm their address. Best-effort."""
    if not user.email:
        return
    token = email_verification_token.make_token(user)
    link = f"{_link('verify-email', user)}&token={token}"
    greeting = user.name or user.username
    send_mail(
        subject="Verify your Rumio email",
        message=(
            f"Hi {greeting},\n\n"
            "Confirm your email address to finish setting up your Rumio "
            f"account:\n\n{link}\n\n"
            "If you didn't create a Rumio account, you can ignore this email."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        html_message=_html(
            heading=f"Welcome, {greeting}",
            intro="Confirm your email address to finish setting up your Rumio account.",
            button_label="Verify email",
            link=link,
            footer="If you didn't create a Rumio account, you can ignore this email.",
        ),
        fail_silently=True,
    )


def send_password_reset_email(user) -> None:
    """Email the user a link to choose a new password. Best-effort."""
    if not user.email:
        return
    token = default_token_generator.make_token(user)
    link = f"{_link('reset-password', user)}&token={token}"
    greeting = user.name or user.username
    send_mail(
        subject="Reset your Rumio password",
        message=(
            f"Hi {greeting},\n\n"
            "We received a request to reset your Rumio password. Choose a new "
            f"one here:\n\n{link}\n\n"
            "This link expires shortly. If you didn't request a reset, you can "
            "safely ignore this email — your password won't change."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        html_message=_html(
            heading="Reset your password",
            intro="We received a request to reset your Rumio password. Choose a new one below. This link expires shortly.",
            button_label="Choose a new password",
            link=link,
            footer="If you didn't request a reset, you can safely ignore this email — your password won't change.",
        ),
        fail_silently=True,
    )
