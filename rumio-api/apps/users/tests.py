from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from core.badges import BADGES, compute_badges
from core.push import is_expo_token, send_push

User = get_user_model()


class BadgeLogicTests(SimpleTestCase):
    def test_thresholds_unlock_and_progress(self):
        stats = {
            "routes_completed": 5,
            "total_distance_km": 60,
            "total_elevation_m": 0,
            "activity_types": 1,
            "routes_created": 0,
            "followers": 0,
        }
        badges = {b["slug"]: b for b in compute_badges(stats)}
        self.assertEqual(len(badges), len(BADGES))
        self.assertTrue(badges["first_steps"]["earned"])
        self.assertTrue(badges["trailblazer"]["earned"])  # 5 completed
        self.assertTrue(badges["half_century"]["earned"])  # 60 km
        self.assertFalse(badges["explorer"]["earned"])  # needs 25
        # Progress is capped at the target.
        self.assertEqual(badges["explorer"]["progress"], 5)
        self.assertEqual(badges["explorer"]["target"], 25)

    def test_empty_stats_earn_nothing(self):
        badges = compute_badges({})
        self.assertTrue(all(not b["earned"] for b in badges))


class HealthTests(APITestCase):
    def test_health_ok(self):
        resp = self.client.get("/api/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")


class LogoutTests(APITestCase):
    def setUp(self):
        User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        self.tokens = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        ).data

    def test_logout_blacklists_refresh_token(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tokens['access']}")
        out = self.client.post(
            "/api/auth/logout/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(out.status_code, 205)
        # The blacklisted refresh token can no longer be used.
        refreshed = self.client.post(
            "/api/auth/refresh/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)

    def test_refresh_rotates_token(self):
        refreshed = self.client.post(
            "/api/auth/refresh/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 200)
        self.assertIn("refresh", refreshed.data)
        self.assertNotEqual(refreshed.data["refresh"], self.tokens["refresh"])

    def test_refresh_token_lasts_a_year(self):
        from datetime import timedelta

        from rest_framework_simplejwt.tokens import RefreshToken

        token = RefreshToken(self.tokens["refresh"])
        lifetime = token["exp"] - token["iat"]
        self.assertGreaterEqual(lifetime, int(timedelta(days=365).total_seconds()))


class _FakeResp:
    """Minimal context-manager stand-in for urlopen()'s response."""

    def __init__(self, body: bytes):
        self._body = body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self._body


class PushHelperTests(SimpleTestCase):
    def test_is_expo_token(self):
        self.assertTrue(is_expo_token("ExponentPushToken[abc]"))
        self.assertTrue(is_expo_token("ExpoPushToken[abc]"))
        self.assertFalse(is_expo_token("fcm-raw-token"))
        self.assertFalse(is_expo_token(""))

    def test_send_push_skips_non_expo_without_network(self):
        # No valid tokens -> never hits the network.
        with mock.patch("core.push.urllib.request.urlopen") as urlopen:
            out = send_push(["not-a-token"], "t", "b")
        urlopen.assert_not_called()
        self.assertEqual(out, {"accepted": 0, "invalid": []})

    def test_send_push_counts_ok_and_flags_dead_tokens(self):
        body = (
            b'{"data": [{"status": "ok"},'
            b' {"status": "error", "details": {"error": "DeviceNotRegistered"}}]}'
        )
        good, dead = "ExponentPushToken[good]", "ExponentPushToken[dead]"
        with mock.patch(
            "core.push.urllib.request.urlopen", return_value=_FakeResp(body)
        ):
            out = send_push([good, dead], "Title", "Body", {"route_id": 1})
        self.assertEqual(out["accepted"], 1)
        self.assertEqual(out["invalid"], [dead])

    def test_send_push_swallows_network_error(self):
        with mock.patch(
            "core.push.urllib.request.urlopen", side_effect=OSError("boom")
        ):
            out = send_push(["ExponentPushToken[x]"], "t", "b")
        self.assertEqual(out, {"accepted": 0, "invalid": []})


class PushTokenEndpointTests(APITestCase):
    def setUp(self):
        User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_register_and_unregister_token(self):
        from .models import DeviceToken

        resp = self.client.post(
            "/api/auth/me/push-token/",
            {"token": "ExponentPushToken[abc]", "platform": "ios"},
            format="json",
        )
        self.assertEqual(resp.status_code, 204)
        self.assertEqual(DeviceToken.objects.count(), 1)

        # Re-registering the same token is idempotent.
        self.client.post(
            "/api/auth/me/push-token/",
            {"token": "ExponentPushToken[abc]", "platform": "ios"},
            format="json",
        )
        self.assertEqual(DeviceToken.objects.count(), 1)

        out = self.client.delete(
            "/api/auth/me/push-token/",
            {"token": "ExponentPushToken[abc]"},
            format="json",
        )
        self.assertEqual(out.status_code, 204)
        self.assertEqual(DeviceToken.objects.count(), 0)

    def test_register_requires_token(self):
        resp = self.client.post("/api/auth/me/push-token/", {}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_register_requires_auth(self):
        self.client.credentials()
        resp = self.client.post(
            "/api/auth/me/push-token/",
            {"token": "ExponentPushToken[abc]"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)


class FollowTests(APITestCase):
    def setUp(self):
        self.a = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        self.b = User.objects.create_user(
            username="bob", email="b@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_follow_and_unfollow(self):
        resp = self.client.post("/api/users/bob/follow/")
        self.assertEqual(resp.status_code, 201)

        profile = self.client.get("/api/users/bob/")
        self.assertEqual(profile.data["followers_count"], 1)

        resp = self.client.delete("/api/users/bob/follow/")
        self.assertEqual(resp.status_code, 204)

    def test_cannot_follow_self(self):
        resp = self.client.post("/api/users/alice/follow/")
        self.assertEqual(resp.status_code, 400)

    def test_is_following_flag(self):
        self.assertFalse(self.client.get("/api/users/bob/").data["is_following"])
        self.client.post("/api/users/bob/follow/")
        self.assertTrue(self.client.get("/api/users/bob/").data["is_following"])

    def test_followers_and_following_lists(self):
        # alice follows bob
        self.client.post("/api/users/bob/follow/")
        bobs_followers = self.client.get("/api/users/bob/followers/")
        self.assertEqual(bobs_followers.data["count"], 1)
        self.assertEqual(bobs_followers.data["results"][0]["username"], "alice")

        alice_following = self.client.get("/api/users/alice/following/")
        self.assertEqual(alice_following.data["count"], 1)
        self.assertEqual(alice_following.data["results"][0]["username"], "bob")


class ProfileTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_update_profile(self):
        resp = self.client.patch(
            "/api/auth/me/", {"name": "Alice A.", "bio": "Hiker"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["name"], "Alice A.")
        self.assertEqual(resp.data["bio"], "Hiker")

    def test_change_password(self):
        resp = self.client.post(
            "/api/auth/password/",
            {"old_password": "testpass123", "new_password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(resp.status_code, 204)
        ok = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)

    def test_change_password_wrong_old(self):
        resp = self.client.post(
            "/api/auth/password/",
            {"old_password": "wrong", "new_password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_email_only_visible_to_owner(self):
        User.objects.create_user(
            username="bob", email="bob@x.com", password="testpass123"
        )
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.data["email"], "a@x.com")
        bob = self.client.get("/api/users/bob/")
        self.assertIsNone(bob.data["email"])

    def test_oversized_avatar_rejected(self):
        from io import BytesIO

        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        buf = BytesIO()
        Image.new("RGB", (8, 8), (0, 0, 0)).save(buf, "PNG")
        avatar = SimpleUploadedFile("a.png", buf.getvalue(), content_type="image/png")
        with override_settings(MAX_PHOTO_UPLOAD_BYTES=10):
            resp = self.client.patch(
                "/api/auth/me/", {"avatar": avatar}, format="multipart"
            )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("avatar", resp.data)


class EmailVerificationTests(APITestCase):
    def test_registration_sends_verification_email(self):
        from django.core import mail

        resp = self.client.post(
            "/api/auth/register/",
            {
                "username": "alice",
                "email": "alice@x.com",
                "password": "testpass123",
                "name": "Alice",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        user = User.objects.get(username="alice")
        self.assertFalse(user.email_verified)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("alice@x.com", mail.outbox[0].to)

    def test_verification_email_has_branded_html_alternative(self):
        from django.core import mail

        self.client.post(
            "/api/auth/register/",
            {
                "username": "alice",
                "email": "alice@x.com",
                "password": "testpass123",
                "name": "Alice",
            },
            format="json",
        )
        msg = mail.outbox[0]
        # Plain-text body is always present...
        self.assertIn("verify-email", msg.body)
        # ...plus a branded HTML alternative with the CTA link.
        html = {ct: c for c, ct in msg.alternatives}.get("text/html")
        self.assertIsNotNone(html)
        self.assertIn("Rumio", html)
        self.assertIn("verify-email", html)
        self.assertIn("Verify email", html)

    def test_verify_email_with_valid_token(self):
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        from apps.users.tokens import email_verification_token

        user = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = email_verification_token.make_token(user)
        resp = self.client.post(
            "/api/auth/verify-email/", {"uid": uid, "token": token}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.email_verified)

    def test_verify_email_rejects_bad_token(self):
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        user = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        resp = self.client.post(
            "/api/auth/verify-email/", {"uid": uid, "token": "not-a-token"}, format="json"
        )
        self.assertEqual(resp.status_code, 400)
        user.refresh_from_db()
        self.assertFalse(user.email_verified)

    def test_verify_token_invalid_once_verified(self):
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        from apps.users.tokens import email_verification_token

        user = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = email_verification_token.make_token(user)
        self.client.post(
            "/api/auth/verify-email/", {"uid": uid, "token": token}, format="json"
        )
        # The same link should no longer work after the address is verified.
        again = self.client.post(
            "/api/auth/verify-email/", {"uid": uid, "token": token}, format="json"
        )
        self.assertEqual(again.status_code, 400)


class PasswordResetTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice", email="alice@x.com", password="testpass123"
        )

    def test_reset_request_sends_email_for_known_address(self):
        from django.core import mail

        resp = self.client.post(
            "/api/auth/password/reset/", {"email": "alice@x.com"}, format="json"
        )
        self.assertEqual(resp.status_code, 204)
        self.assertEqual(len(mail.outbox), 1)

    def test_reset_request_unknown_address_does_not_enumerate(self):
        from django.core import mail

        resp = self.client.post(
            "/api/auth/password/reset/", {"email": "nobody@x.com"}, format="json"
        )
        # Same 204, but no email sent.
        self.assertEqual(resp.status_code, 204)
        self.assertEqual(len(mail.outbox), 0)

    def test_reset_confirm_sets_new_password(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)
        resp = self.client.post(
            "/api/auth/password/reset/confirm/",
            {"uid": uid, "token": token, "new_password": "freshpass456"},
            format="json",
        )
        self.assertEqual(resp.status_code, 204)
        # Old password no longer works; new one does.
        self.assertFalse(
            self.client.post(
                "/api/auth/login/",
                {"username": "alice", "password": "testpass123"},
                format="json",
            ).status_code
            == 200
        )
        ok = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "freshpass456"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)

    def test_reset_confirm_rejects_bad_token(self):
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        resp = self.client.post(
            "/api/auth/password/reset/confirm/",
            {"uid": uid, "token": "bad-token", "new_password": "freshpass456"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_reset_confirm_enforces_password_validators(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)
        resp = self.client.post(
            "/api/auth/password/reset/confirm/",
            {"uid": uid, "token": token, "new_password": "123"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_resend_verification_requires_auth(self):
        resp = self.client.post("/api/auth/verify-email/resend/")
        self.assertEqual(resp.status_code, 401)


class SocialLoginTests(APITestCase):
    """The view is tested with verification mocked; the JWKS/crypto path is
    PyJWT's. These cover account resolution and the token response."""

    INFO = {"sub": "google-123", "email": "newbie@x.com", "name": "New Bie"}

    def _post(self, provider="google"):
        return self.client.post(
            "/api/auth/social/",
            {"provider": provider, "id_token": "fake-token"},
            format="json",
        )

    def test_creates_user_and_returns_tokens(self):
        from unittest.mock import patch

        with patch("apps.users.views.verify_id_token", return_value=self.INFO):
            resp = self._post()
        self.assertEqual(resp.status_code, 200)
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        user = User.objects.get(email="newbie@x.com")
        self.assertTrue(user.email_verified)
        self.assertFalse(user.has_usable_password())
        self.assertEqual(user.social_accounts.count(), 1)

    def test_same_identity_reuses_account(self):
        from unittest.mock import patch

        with patch("apps.users.views.verify_id_token", return_value=self.INFO):
            self._post()
            self._post()
        self.assertEqual(User.objects.filter(email="newbie@x.com").count(), 1)
        self.assertEqual(User.objects.get(email="newbie@x.com").social_accounts.count(), 1)

    def test_links_to_existing_email_account(self):
        from unittest.mock import patch

        existing = User.objects.create_user(
            username="bob", email="newbie@x.com", password="testpass123"
        )
        self.assertFalse(existing.email_verified)
        with patch("apps.users.views.verify_id_token", return_value=self.INFO):
            resp = self._post()
        self.assertEqual(resp.status_code, 200)
        existing.refresh_from_db()
        self.assertTrue(existing.email_verified)  # provider-verified email
        self.assertEqual(existing.social_accounts.count(), 1)
        # No duplicate account was created.
        self.assertEqual(User.objects.filter(email="newbie@x.com").count(), 1)

    def test_invalid_token_returns_400(self):
        from unittest.mock import patch

        from core.social import SocialAuthError

        with patch(
            "apps.users.views.verify_id_token",
            side_effect=SocialAuthError("Could not verify the sign-in token."),
        ):
            resp = self._post()
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_unconfigured_provider_is_disabled(self):
        # No GOOGLE_CLIENT_IDS set in tests → verification short-circuits before
        # any network call and the provider reports as not configured.
        resp = self._post()
        self.assertEqual(resp.status_code, 400)

    def test_bad_provider_rejected(self):
        resp = self._post(provider="facebook")
        self.assertEqual(resp.status_code, 400)


class PremiumPromoTests(APITestCase):
    """Launch promo: new users get premium free for a window; effective premium
    flows through the API and the IsPremium gate."""

    def _auth(self, username, password="testpass123"):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": password},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    def _register(self, username, email):
        return self.client.post(
            "/api/auth/register/",
            {"username": username, "email": email, "password": "testpass123"},
            format="json",
        )

    def test_registration_grants_promo(self):
        from django.utils import timezone

        resp = self._register("promo", "promo@x.com")
        self.assertEqual(resp.status_code, 201, resp.data)
        user = User.objects.get(username="promo")
        self.assertIsNotNone(user.premium_until)
        self.assertTrue(user.premium_until > timezone.now())
        self.assertTrue(user.has_premium)

    def test_me_reports_effective_premium(self):
        self._register("promo2", "promo2@x.com")
        self._auth("promo2")
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertTrue(me.data["is_premium"])
        self.assertIsNotNone(me.data["premium_until"])

    def test_social_signup_grants_promo(self):
        from unittest.mock import patch

        info = {"sub": "g-promo", "email": "soc@x.com", "name": "Soc"}
        with patch("apps.users.views.verify_id_token", return_value=info):
            resp = self.client.post(
                "/api/auth/social/",
                {"provider": "google", "id_token": "fake"},
                format="json",
            )
        self.assertEqual(resp.status_code, 200)
        user = User.objects.get(email="soc@x.com")
        self.assertIsNotNone(user.premium_until)
        self.assertTrue(user.has_premium)

    def test_promo_user_can_use_premium_endpoint(self):
        self._register("promo3", "promo3@x.com")
        self._auth("promo3")
        resp = self.client.post(
            "/api/tracking/sessions/", {"title": "Hi"}, format="json"
        )
        self.assertEqual(resp.status_code, 201, resp.data)

    @override_settings(PREMIUM_FREE_FOR_ALL=False)
    def test_expired_promo_is_not_premium(self):
        from datetime import timedelta

        from django.utils import timezone

        user = User.objects.create_user(
            username="exp", email="exp@x.com", password="testpass123"
        )
        user.premium_until = timezone.now() - timedelta(days=1)
        user.save(update_fields=["premium_until"])
        self.assertFalse(user.has_premium)

        self._auth("exp")
        me = self.client.get("/api/auth/me/")
        self.assertFalse(me.data["is_premium"])
        blocked = self.client.post(
            "/api/tracking/sessions/", {"title": "x"}, format="json"
        )
        self.assertEqual(blocked.status_code, 403)


class AuthLoggingTests(APITestCase):
    def setUp(self):
        User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )

    def test_failed_login_logs_warning(self):
        with self.assertLogs("rumio.auth", level="WARNING") as cm:
            resp = self.client.post(
                "/api/auth/login/",
                {"username": "alice", "password": "wrong"},
                format="json",
            )
        self.assertEqual(resp.status_code, 401)
        self.assertTrue(any("login failed" in line for line in cm.output))

    def test_successful_login_logs_info(self):
        with self.assertLogs("rumio.auth", level="INFO") as cm:
            resp = self.client.post(
                "/api/auth/login/",
                {"username": "alice", "password": "testpass123"},
                format="json",
            )
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(any("login ok" in line for line in cm.output))


class EmailOrUsernameLoginTests(APITestCase):
    def setUp(self):
        User.objects.create_user(
            username="alice", email="alice@x.com", password="testpass123"
        )

    def _login(self, identifier):
        return self.client.post(
            "/api/auth/login/",
            {"username": identifier, "password": "testpass123"},
            format="json",
        )

    def test_login_with_username(self):
        self.assertEqual(self._login("alice").status_code, 200)

    def test_login_with_email(self):
        resp = self._login("alice@x.com")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("access", resp.data)

    def test_login_with_email_case_insensitive(self):
        self.assertEqual(self._login("ALICE@X.COM").status_code, 200)

    def test_login_wrong_password_fails(self):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": "alice@x.com", "password": "nope"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_login_unknown_identifier_fails(self):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": "ghost@x.com", "password": "testpass123"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)


SAMPLE_GPX = """<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>
    <trkpt lat="37.31" lon="-5.89"><ele>50</ele></trkpt>
    <trkpt lat="37.33" lon="-5.87"><ele>120</ele></trkpt>
  </trkseg></trk>
</gpx>
"""


class AccountLifecycleTests(APITestCase):
    """Anonymize-on-delete and data export (App Store 5.1.1 + GDPR)."""

    def setUp(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.gpx = SimpleUploadedFile
        self.user = User.objects.create_user(
            username="alice", email="al@x.com", password="testpass123", name="Alice"
        )
        self.tokens = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        ).data
        self._auth()

    def _auth(self):
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {self.tokens['access']}"
        )

    def _make_route(self, title="Trail"):
        from django.core.files.uploadedfile import SimpleUploadedFile

        return self.client.post(
            "/api/routes/",
            {
                "title": title,
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "a.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        ).data["id"]

    def test_delete_anonymizes_identity_and_keeps_routes(self):
        from apps.routes.models import Route

        rid = self._make_route("My trail")
        resp = self.client.delete("/api/auth/me/")
        self.assertEqual(resp.status_code, 204)

        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)
        self.assertEqual(self.user.username, f"deleted_{self.user.pk}")
        self.assertEqual(self.user.email, f"deleted_{self.user.pk}@deleted.invalid")
        self.assertEqual(self.user.name, "")
        self.assertEqual(self.user.bio, "")
        self.assertFalse(self.user.has_usable_password())
        self.assertFalse(self.user.email_verified)

        # The route survives, still de-authored to the anonymized row.
        route = Route.objects.get(id=rid)
        self.assertEqual(route.user_id, self.user.pk)

    def test_delete_removes_social_accounts(self):
        from apps.users.models import SocialAccount

        SocialAccount.objects.create(user=self.user, provider="google", uid="g1")
        self.client.delete("/api/auth/me/")
        self.assertEqual(SocialAccount.objects.filter(user=self.user).count(), 0)

    def test_delete_blacklists_refresh_token(self):
        self.client.delete("/api/auth/me/")
        # Old refresh token is dead → cannot mint new access.
        refreshed = self.client.post(
            "/api/auth/refresh/",
            {"refresh": self.tokens["refresh"]},
            format="json",
        )
        self.assertEqual(refreshed.status_code, 401)

    def test_deleted_user_cannot_log_in(self):
        self.client.delete("/api/auth/me/")
        self.client.credentials()
        resp = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)

    def test_delete_requires_auth(self):
        self.client.credentials()
        resp = self.client.delete("/api/auth/me/")
        self.assertEqual(resp.status_code, 401)

    def test_export_returns_archive(self):
        from apps.routes.models import Route
        from apps.social.models import Collection, Comment, Completion

        rid = self._make_route("Exported trail")
        route = Route.objects.get(id=rid)
        Completion.objects.create(user=self.user, route=route)
        Comment.objects.create(user=self.user, route=route, body="nice")
        Collection.objects.create(owner=self.user, name="Favorites")

        resp = self.client.post("/api/auth/me/export/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("attachment", resp["Content-Disposition"])
        data = resp.json()
        self.assertEqual(data["profile"]["username"], "alice")
        self.assertEqual(data["profile"]["email"], "al@x.com")
        self.assertEqual(len(data["routes"]), 1)
        self.assertEqual(data["routes"][0]["title"], "Exported trail")
        self.assertEqual(len(data["completions"]), 1)
        self.assertEqual(len(data["comments"]), 1)
        self.assertEqual(len(data["collections"]), 1)
        self.assertEqual(data["collections"][0]["route_ids"], [])

    def test_export_requires_auth(self):
        self.client.credentials()
        resp = self.client.post("/api/auth/me/export/")
        self.assertEqual(resp.status_code, 401)


class BackfillPromoTests(TestCase):
    """`backfill_promo` grants the launch promo to existing users who missed it."""

    def test_grants_promo_to_eligible_user(self):
        user = User.objects.create_user(username="newcomer", email="n@x.com", password="x")
        self.assertIsNone(user.premium_until)

        call_command("backfill_promo", "--months", "6")

        user.refresh_from_db()
        self.assertIsNotNone(user.premium_until)
        self.assertTrue(user.has_premium)
        # ~6 months out (30*6 days), allow a day of slack for clock/rounding.
        expected = timezone.now() + timedelta(days=30 * 6)
        self.assertLess(abs((user.premium_until - expected).total_seconds()), 86400)

    def test_does_not_shorten_existing_promo(self):
        far = timezone.now() + timedelta(days=365)
        user = User.objects.create_user(
            username="early", email="e@x.com", password="x", premium_until=far
        )

        call_command("backfill_promo", "--months", "6")

        user.refresh_from_db()
        self.assertEqual(user.premium_until, far)

    def test_skips_permanent_premium(self):
        user = User.objects.create_user(
            username="vip", email="v@x.com", password="x", is_premium=True
        )

        call_command("backfill_promo")

        user.refresh_from_db()
        self.assertIsNone(user.premium_until)

    def test_dry_run_changes_nothing(self):
        user = User.objects.create_user(username="curious", email="c@x.com", password="x")

        call_command("backfill_promo", "--dry-run")

        user.refresh_from_db()
        self.assertIsNone(user.premium_until)

    def test_user_filter_targets_single_account(self):
        target = User.objects.create_user(username="pick", email="p@x.com", password="x")
        other = User.objects.create_user(username="leave", email="l@x.com", password="x")

        call_command("backfill_promo", "--user", "pick")

        target.refresh_from_db()
        other.refresh_from_db()
        self.assertIsNotNone(target.premium_until)
        self.assertIsNone(other.premium_until)


class BootstrapAdminTests(TestCase):
    """`bootstrap_admin` promotes an existing account to full admin (env-driven)."""

    def test_promotes_existing_user(self):
        u = User.objects.create_user(username="dave", email="d@x.com", password="x")
        self.assertFalse(u.is_superuser)
        call_command("bootstrap_admin", username="dave")
        u.refresh_from_db()
        self.assertTrue(u.is_staff)
        self.assertTrue(u.is_superuser)
        self.assertTrue(u.is_moderator)

    def test_match_by_email(self):
        User.objects.create_user(username="e1", email="match@x.com", password="x")
        call_command("bootstrap_admin", email="match@x.com")
        self.assertTrue(User.objects.get(username="e1").is_superuser)

    def test_missing_user_without_password_is_noop(self):
        call_command("bootstrap_admin", username="ghost")
        self.assertFalse(User.objects.filter(username="ghost").exists())

    def test_creates_when_password_given(self):
        call_command(
            "bootstrap_admin", username="new", email="n@x.com", password="secretpass1"
        )
        created = User.objects.get(username="new")
        self.assertTrue(created.is_superuser and created.is_moderator)

    def test_password_is_not_reset_on_an_existing_account(self):
        # Regression: the env password used to overwrite the owner's own
        # password on every boot, undoing any change they had made.
        u = User.objects.create_user(username="dave2", email="d2@x.com", password="mine-123")
        call_command(
            "bootstrap_admin", username="dave2", password="from-the-env-var"
        )
        u.refresh_from_db()
        self.assertTrue(u.is_superuser)
        self.assertTrue(u.check_password("mine-123"))
        self.assertFalse(u.check_password("from-the-env-var"))

    def test_explicit_reset_sets_the_password_on_an_existing_account(self):
        u = User.objects.create_user(username="dave3", email="d3@x.com", password="forgotten")
        call_command(
            "bootstrap_admin", username="dave3", password="new-pass-123", reset_password=True
        )
        u.refresh_from_db()
        self.assertTrue(u.check_password("new-pass-123"))
        self.assertTrue(u.is_superuser)
