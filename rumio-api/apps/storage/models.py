from django.db import models


class StoredFile(models.Model):
    """A single uploaded file kept in the database.

    Free hosting tiers (e.g. Render) give the web service an *ephemeral* disk
    that is wiped on every redeploy or cold start, so files written to
    ``MEDIA_ROOT`` disappear — avatars and route thumbnails 404 after a reload.
    The PostgreSQL database, by contrast, is persistent, so storing the bytes
    here (via :class:`apps.storage.backends.DatabaseStorage`) keeps uploads
    around. Suitable for a small/hobby deploy; switch to ``USE_R2`` object
    storage when uploads grow large.
    """

    # The storage "name" is the relative media path, e.g. ``avatars/me.png``.
    name = models.CharField(max_length=1024, unique=True)
    data = models.BinaryField()
    content_type = models.CharField(max_length=255, blank=True, default="")
    size = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "stored file"
        verbose_name_plural = "stored files"

    def __str__(self) -> str:
        return self.name
