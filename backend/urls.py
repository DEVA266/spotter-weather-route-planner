from django.conf import settings
from django.http import FileResponse, Http404
from django.urls import path
from planner import views


def index(request):
    file = settings.WHITENOISE_ROOT / "index.html"
    if not file.exists():
        raise Http404("Run the Vite development server or build the frontend.")
    return FileResponse(file.open("rb"))


urlpatterns = [
    path("", index),
    path("api/health/", views.health),
    path("api/search/", views.search),
    path("api/plan/", views.plan),
    path("api/forecast/<slug:token>/", views.forecast),
]
