from django.http import JsonResponse


def health(_request):
    """Lightweight liveness probe (no auth, no DB) for load balancers."""
    return JsonResponse({"status": "ok"})
