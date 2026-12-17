import os
import sys
from pathlib import Path
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
os.environ["DJANGO_DEBUG"] = "False"
os.environ["DJANGO_ALLOWED_HOSTS"] = ".vercel.app,localhost,127.0.0.1"
from wsgi import application as _django


def app(environ, start_response):
    endpoint = parse_qs(environ.get("QUERY_STRING", "")).get("endpoint", [""])[0]
    if endpoint:
        environ["PATH_INFO"] = "/api/" + endpoint.strip("/") + "/"
    elif not environ["PATH_INFO"].endswith("/"):
        environ["PATH_INFO"] += "/"
    return _django(environ, start_response)
