from datetime import UTC, datetime, timedelta
from functools import wraps
from math import isfinite

import httpx
from django.conf import settings
from django.core import signing
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import providers, trip


class TripInput(serializers.Serializer):
    demo = serializers.BooleanField(default=False)
    origin = serializers.ListField(
        child=serializers.FloatField(), min_length=2, max_length=2
    )
    destination = serializers.ListField(
        child=serializers.FloatField(), min_length=2, max_length=2
    )
    departure = serializers.DateTimeField()
    interval = serializers.ChoiceField(choices=[10, 25, 50])
    load = serializers.IntegerField(min_value=0, max_value=1000000)

    def validate(self, data):
        for x, y in (data["origin"], data["destination"]):
            if not all(map(isfinite, [x, y])) or not (
                -180 <= x <= 180 and -85.05112878 <= y <= 85.05112878
            ):
                raise serializers.ValidationError("Invalid coordinates.")
        if data["origin"] == data["destination"]:
            raise serializers.ValidationError("Choose different stops.")
        now = datetime.now(UTC)
        if (
            not now - timedelta(minutes=2)
            <= data["departure"]
            <= now + timedelta(days=6)
        ):
            raise serializers.ValidationError(
                "Choose a departure within the next six days."
            )
        if data["demo"] and (
            data["origin"] != [-87.6298, 41.8781]
            or data["destination"] != [-82.9988, 39.9612]
        ):
            raise serializers.ValidationError("Demo only supports Chicago to Columbus.")
        return data


def endpoint(method):
    def decorate(fn):
        @api_view([method])
        @wraps(fn)
        def wrapped(request, **kwargs):
            try:
                return Response(fn(request, **kwargs))
            except providers.Unavailable as e:
                return Response({"detail": str(e)}, status=503)
            except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError):
                return Response(
                    {"detail": "Could not read provider data. Please retry."},
                    status=502,
                )

        return wrapped

    return decorate


@endpoint("GET")
def health(request):
    return {"live": bool(settings.TOMTOM_API_KEY)}


@endpoint("GET")
def search(request):
    q = request.query_params.get("q", "").strip()
    return providers.search(q) if 2 <= len(q) <= 150 else []


@endpoint("POST")
def plan(request):
    form = TripInput(data=request.data)
    form.is_valid(raise_exception=True)
    return trip.plan(form.validated_data)


@endpoint("GET")
def forecast(request, token):
    try:
        args = signing.loads(token, max_age=3600)
    except signing.BadSignature:
        raise providers.Unavailable("Forecast expired. Recalculate routes to refresh.")
    return providers.cached(("grid-data-v3", token), lambda: trip.corridor(*args))
