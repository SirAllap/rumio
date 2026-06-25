from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from .models import Challenge, ChallengeUser

User = get_user_model()

SAMPLE_GPX = """<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>
    <trkpt lat="37.31" lon="-5.89"><ele>50</ele></trkpt>
    <trkpt lat="37.33" lon="-5.87"><ele>120</ele></trkpt>
  </trkseg></trk>
</gpx>
"""


class ChallengeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="david", email="d@x.com", password="testpass123"
        )
        self.challenge = Challenge.objects.create(
            title="3 mountain routes",
            activity_type="hiking",
            target_count=3,
            start_date=date.today(),
            end_date=date.today() + timedelta(days=30),
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "david", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_list_challenges(self):
        resp = self.client.get("/api/challenges/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_join_challenge(self):
        resp = self.client.post(f"/api/challenges/{self.challenge.id}/join/")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["progress"], 0)

    def test_progress_advances_on_matching_route_upload(self):
        self.client.post(f"/api/challenges/{self.challenge.id}/join/")
        # Upload a hiking route → should advance progress to 1.
        self.client.post(
            "/api/routes/",
            {
                "title": "Hike 1",
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "a.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        )
        cu = ChallengeUser.objects.get(challenge=self.challenge, user=self.user)
        self.assertEqual(cu.progress, 1)
        self.assertIsNone(cu.completed_at)

    def test_non_matching_activity_does_not_advance(self):
        self.client.post(f"/api/challenges/{self.challenge.id}/join/")
        self.client.post(
            "/api/routes/",
            {
                "title": "Ride",
                "activity_type": "cycling",
                "gpx_file": SimpleUploadedFile(
                    "b.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        )
        cu = ChallengeUser.objects.get(challenge=self.challenge, user=self.user)
        self.assertEqual(cu.progress, 0)

    def test_completion_sets_completed_at(self):
        self.challenge.target_count = 1
        self.challenge.save()
        self.client.post(f"/api/challenges/{self.challenge.id}/join/")
        self.client.post(
            "/api/routes/",
            {
                "title": "Hike",
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "c.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        )
        cu = ChallengeUser.objects.get(challenge=self.challenge, user=self.user)
        self.assertEqual(cu.progress, 1)
        self.assertIsNotNone(cu.completed_at)
