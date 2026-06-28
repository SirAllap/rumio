import mimetypes

from django.http import FileResponse, Http404

from .models import StoredFile


def serve_stored_file(request, path):
    """Serve a database-backed media file at ``MEDIA_URL``.

    Replaces Django's filesystem media serving when files live in the DB
    (local storage, ``USE_R2=False``). With R2 the bucket serves files
    directly and this view is not wired up.
    """
    try:
        obj = StoredFile.objects.get(name=path)
    except StoredFile.DoesNotExist as exc:
        raise Http404("File not found") from exc

    content_type = obj.content_type or mimetypes.guess_type(obj.name)[0] or (
        "application/octet-stream"
    )
    response = FileResponse(
        iter([bytes(obj.data)]),
        content_type=content_type,
    )
    response["Content-Length"] = str(obj.size)
    # Uploaded media is content-addressed enough for aggressive caching; the
    # filename changes when the underlying file does.
    response["Cache-Control"] = "public, max-age=86400"
    return response
