"""Provider responses are normalized here, before domain calculations."""

from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from urllib.parse import quote

import httpx
from django.conf import settings
from django.core.cache import cache


class Unavailable(Exception):
    pass


def cached(key, fetch, ttl=900):
    key = sha256(str(key).encode()).hexdigest()
    data = cache.get(key)
    if data is None:
        data = fetch()
        cache.set(key, data, ttl)
    return data


def tomtom(path, params):
    if not settings.TOMTOM_API_KEY:
        raise Unavailable("Live routing needs a TomTom API key. Try the demo trip.")
    response = httpx.get(
        "https://api.tomtom.com/" + path,
        params={**params, "key": settings.TOMTOM_API_KEY},
        timeout=20,
    )
    if response.status_code in (401, 403):
        raise Unavailable("Routing credentials were rejected.")
    if response.status_code == 400:
        raise Unavailable(
            "No truck route found. Check your locations and departure time."
        )
    response.raise_for_status()
    return response.json()


def location_name(address):
    name = address["freeformAddress"]
    country = address.get("country")
    if country and country.casefold() not in name.casefold().split(", "):
        return f"{name}, {country}"
    return name


def search(q):
    def lookup():
        data = tomtom(
            "search/2/geocode/" + quote(q, safe="") + ".json",
            {
                "limit": 5,
                "extendedPostalCodesFor": "None",
                "timeZone": "iana",
            },
        )
        return [
            dict(
                name=location_name(r["address"]),
                xy=[r["position"]["lon"], r["position"]["lat"]],
                zone=r.get("timeZone", {}).get("ianaId"),
            )
            for r in data["results"]
        ]

    return cached(("world-search", q), lookup)


def normalize(r, name):
    path = [[p["longitude"], p["latitude"]] for leg in r["legs"] for p in leg["points"]]
    progress = [
        (p["pointIndex"], p["distanceInMeters"], p["travelTimeInSeconds"])
        for p in r["progress"]
    ]
    if len(path) < 2 or not progress or progress[-1][1] <= 0:
        raise Unavailable("No usable road geometry found.")
    return dict(path=path, progress=progress, name=name)


def routes(origin, destination, departure):
    def lookup():
        coords = ":".join(f"{lat},{lon}" for lon, lat in (origin, destination))
        params = dict(
            travelMode="truck",
            maxAlternatives=2,
            routeType="fastest",
            traffic="true",
            departAt=departure.isoformat(),
            routeRepresentation="polyline",
            extendedRouteRepresentation=["distance", "travelTime"],
        )
        path = "routing/1/calculateRoute/" + coords + "/json"
        found = []
        for extra in ({}, {"avoid": "tollRoads"}, {"routeType": "shortest"}):
            if len(found) == 3:
                break
            try:
                response = tomtom(path, {**params, **extra})
            except (Unavailable, httpx.HTTPError):
                if found:
                    break
                raise
            for candidate in response["routes"]:
                item = normalize(candidate, f"Truck route {len(found) + 1}")
                if any(r["path"] == item["path"] for r in found):
                    continue
                found.append(item)
                if len(found) == 3:
                    break
        if not found:
            raise Unavailable("No truck routes available between these points.")
        return found

    return cached((origin, destination, departure), lookup, 300)


def parse_weather(item):
    units = item["hourly_units"]
    if units["wind_speed_10m"] not in ("mp/h", "mph") or any(
        units[v] != "inch" for v in ("rain", "showers", "snowfall")
    ):
        raise Unavailable("Unexpected forecast units.")
    h = item["hourly"]
    return {
        t: None
        if None in (wind, rain, showers, snow)
        else (wind, round(rain + showers, 5), snow, temp)
        for t, wind, rain, showers, snow, temp in zip(
            h["time"],
            h["wind_speed_10m"],
            h["rain"],
            h["showers"],
            h["snowfall"],
            h["temperature_2m"],
            strict=True,
        )
    }


def forecasts(points, start, end):
    keys = list(dict.fromkeys(tuple(round(n, 5) for n in p) for p in points))

    def batch(coords):
        def fetch():
            params = dict(
                latitude=",".join(str(p[1]) for p in coords),
                longitude=",".join(str(p[0]) for p in coords),
                wind_speed_unit="mph",
                precipitation_unit="inch",
                hourly="wind_speed_10m,rain,showers,snowfall,temperature_2m",
                temperature_unit="celsius",
                timeformat="unixtime",
                timezone="GMT",
                start_date=start.date(),
                end_date=end.date(),
            )
            res = httpx.get(
                "https://api.open-meteo.com/v1/forecast", params=params, timeout=20
            )
            res.raise_for_status()
            data = res.json()
            return [
                parse_weather(row)
                for row in (data if isinstance(data, list) else [data])
            ]

        try:
            return cached(("weather-v2", coords, start.date(), end.date()), fetch)
        except httpx.HTTPError:
            return [{} for _ in coords]

    with ThreadPoolExecutor(max_workers=4) as pool:
        groups = pool.map(batch, [keys[i : i + 40] for i in range(0, len(keys), 40)])
        by_coord = dict(
            zip(keys, (row for group in groups for row in group), strict=True)
        )
    if not any(by_coord.values()):
        raise Unavailable("Weather provider unavailable. Please retry in a moment.")
    return [by_coord[tuple(round(n, 5) for n in p)] for p in points]


def at_eta(series, eta):
    hour = eta.replace(minute=0, second=0, microsecond=0)
    timestamp = int(hour.timestamp())
    a = series.get(timestamp)
    fraction = (eta - hour).total_seconds() / 3600
    if not fraction:
        return a[:3] if a else None
    b = series.get(timestamp + 3600)
    if not a or not b:
        return None
    return [a[0] + (b[0] - a[0]) * fraction, b[1], b[2]]
