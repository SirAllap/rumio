import io

from django.core.files.base import ContentFile
from django.core.files.storage import storages
from django.test import TestCase
from PIL import Image

from .models import StoredFile


def _png_bytes(color=(0, 120, 60)):
    buf = io.BytesIO()
    Image.new("RGB", (10, 10), color).save(buf, "PNG")
    return buf.getvalue()


class DatabaseStorageTests(TestCase):
    def setUp(self):
        self.storage = storages["default"]

    def test_default_storage_is_database_backed(self):
        # The whole point: without R2 we must NOT be on the ephemeral disk.
        from .backends import DatabaseStorage

        self.assertIsInstance(self.storage, DatabaseStorage)

    def test_save_persists_bytes_in_db_and_round_trips(self):
        png = _png_bytes()
        name = self.storage.save("avatars/me.png", ContentFile(png))
        self.assertEqual(name, "avatars/me.png")
        self.assertTrue(StoredFile.objects.filter(name=name).exists())
        with self.storage.open(name) as fh:
            self.assertEqual(fh.read(), png)

    def test_content_type_inferred_from_extension(self):
        name = self.storage.save("thumbnails/t.png", ContentFile(_png_bytes()))
        self.assertEqual(StoredFile.objects.get(name=name).content_type, "image/png")

    def test_url_is_under_media_url(self):
        name = self.storage.save("avatars/u.png", ContentFile(_png_bytes()))
        self.assertEqual(self.storage.url(name), "/media/avatars/u.png")

    def test_missing_file_raises_file_not_found(self):
        with self.assertRaises(FileNotFoundError):
            self.storage.open("nope/missing.png")

    def test_save_does_not_clobber_existing_name(self):
        first = self.storage.save("avatars/dup.png", ContentFile(b"one"))
        second = self.storage.save("avatars/dup.png", ContentFile(b"two"))
        self.assertNotEqual(first, second)
        self.assertEqual(self.storage.open(first).read(), b"one")

    def test_delete_removes_row(self):
        name = self.storage.save("avatars/gone.png", ContentFile(_png_bytes()))
        self.storage.delete(name)
        self.assertFalse(self.storage.exists(name))


class MediaServingTests(TestCase):
    def test_stored_file_served_with_correct_content_type(self):
        png = _png_bytes()
        name = storages["default"].save("avatars/served.png", ContentFile(png))
        resp = self.client.get(f"/media/{name}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "image/png")
        self.assertEqual(b"".join(resp.streaming_content), png)

    def test_missing_media_returns_404(self):
        resp = self.client.get("/media/avatars/does-not-exist.png")
        self.assertEqual(resp.status_code, 404)
