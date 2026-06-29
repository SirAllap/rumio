"""Signed, single-use tokens for email-based account flows.

Password reset uses Django's built-in ``default_token_generator``. Email
verification needs its own generator so that confirming an address invalidates
the verification link without also invalidating password-reset links (and vice
versa) — the two flows must not share a token's validity window.
"""
from django.contrib.auth.tokens import PasswordResetTokenGenerator


class EmailVerificationTokenGenerator(PasswordResetTokenGenerator):
    """Token for verifying a user's email address.

    Folds ``email`` and ``email_verified`` into the hash so the link becomes
    invalid as soon as the address is verified (or changed).
    """

    def _make_hash_value(self, user, timestamp):
        return f"{user.pk}{user.email}{user.email_verified}{timestamp}"


email_verification_token = EmailVerificationTokenGenerator()
