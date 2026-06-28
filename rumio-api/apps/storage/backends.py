"""A Django storage backend that persists files in the database.

Why this exists: with local ``FileSystemStorage`` on a host with an ephemeral
disk (free Render/Fly/etc.), uploaded avatars, route thumbnails and photos are
wiped on every redeploy or cold start — they show right after upload, then 404
on the next reload. Storing the bytes in the (persistent) PostgreSQL database
fixes that without any external object-storage account. For larger deployments
set ``USE_R2=True`` to use Cloudflare R2 instead.
"""
from __future__ import annotations

import mimetypes

from django.core.files.base import ContentFile
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible


@deconstructible
class DatabaseStorage(Storage):
    def _model(self):
        # Imported lazily: the storage is instantiated at settings import time,
        # before the app registry (and models) are ready.
        from .models import StoredFile

        return StoredFile

    # --- reading -------------------------------------------------------------

    def _open(self, name, mode="rb"):
        model = self._model()
        try:
            obj = model.objects.get(name=name)
        except model.DoesNotExist as exc:
            # Match the filesystem contract so callers' FileNotFoundError
            # handling (e.g. GPX download fallback) works unchanged.
            raise FileNotFoundError(name) from exc
        return ContentFile(bytes(obj.data), name=name)

    # --- writing -------------------------------------------------------------

    def _save(self, name, content):
        content.seek(0)
        data = content.read()
        if isinstance(data, str):
            data = data.encode()
        content_type = getattr(content, "content_type", "") or (
            mimetypes.guess_type(name)[0] or ""
        )
        self._model().objects.update_or_create(
            name=name,
            defaults={
                "data": data,
                "size": len(data),
                "content_type": content_type,
            },
        )
        return name

    # --- bookkeeping ---------------------------------------------------------

    def delete(self, name):
        self._model().objects.filter(name=name).delete()

    def exists(self, name):
        return self._model().objects.filter(name=name).exists()

    def size(self, name):
        return self._model().objects.get(name=name).size

    def url(self, name):
        from django.conf import settings

        base = settings.MEDIA_URL
        if not base.endswith("/"):
            base += "/"
        return base + str(name).lstrip("/")
