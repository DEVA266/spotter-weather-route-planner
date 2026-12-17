import json
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path
from django.core import signing


from . import domain, providers

DEMO = json.loads(Path(__file__).with_name("demo.json").read_text())


def simulated(xy, h):
    x, y = xy

    def storm(cx, cy, width):
        return math.exp(-(((x - cx) * 0.76) ** 2 + (y - cy) ** 2) / width)

    wind = (
        14
        + 29 * storm(-85.55 + 0.68 * math.sin(h / 4), 41.2, 0.29)
        + 14 * storm(-86.2, 40.45, 0.65)
    )
    rain = 0.65 * storm(-83.8 + 0.4 * math.sin(h / 3), 41.66, 0.25) + 0.17 * storm(
        -84.7, 39.92, 0.3
    )
    snow = 1.75 * storm(
        -86.6 + 0.9 * math.sin(h / 6), 42.55 - 0.7 * math.sin(h / 5), 0.16
    )
    return [round(wind, 1), round(rain, 3), round(snow, 3)]


def demo_snapshot(xy, h):
    temperature = round(9 + 5 * math.sin(h * math.pi / 12) + xy[1] - 41, 1)
    return [*simulated(xy, h), temperature]


def plan(data):
    now = datetime.now(UTC)
    base = now.replace(minute=0, second=0, microsecond=0)
    departure = data["departure"].astimezone(UTC)
    demo = data["demo"]
    paths = (
        DEMO
        if demo
        else providers.routes(data["origin"], data["destination"], departure)
    )
    routes = [domain.sample(r, departure, data["interval"]) for r in paths]
    points = [point for route in routes for point in route["points"]]
    last = max(datetime.fromisoformat(p["eta"]) for p in points)
    if not demo and last + timedelta(hours=1) >= base.replace(hour=0) + timedelta(
        days=7
    ):
        raise providers.Unavailable(
            "Arrival exceeds the seven-day forecast. Choose an earlier departure."
        )
    if not demo:
        series = providers.forecasts(
            [p["xy"] for p in points],
            min(base, departure),
            max(base + timedelta(hours=48), last + timedelta(hours=1)),
        )
    for i, p in enumerate(points):
        # Keep the snapshot weather separate from arrival-based risk.
        p["hourly"] = [
            demo_snapshot(p["xy"], h)
            if demo
            else series[i].get(int(base.timestamp()) + h * 3600)
            for h in range(49)
        ]
        eta = datetime.fromisoformat(p["eta"])
        p["weather"] = (
            simulated(p["xy"], (eta - base).total_seconds() / 3600)
            if demo
            else providers.at_eta(series[i], eta)
        )
    for i, r in enumerate(routes):
        r["id"] = i
        domain.summarize(r, data["load"])
    best = domain.rank(routes)
    # Serverless invocations can run on different hosts. Sign compact grid coordinates.
    result, coords = grid([r["path"] for r in routes])
    token = signing.dumps(
        [
            result,
            [[round(x, 5), round(y, 5)] for x, y in coords],
            base.isoformat(),
            demo,
            data["load"],
        ],
        compress=True,
    )
    return dict(
        id=token, routes=routes, best=best, base=base, demo=demo, load=data["load"]
    )


def grid(paths):
    """Sparse grid around all roads, capped for long trips. Use Mercator coordinates."""

    def project(x, y):
        return x, math.degrees(math.asinh(math.tan(math.radians(y))))

    vertices = [project(*p) for path in paths for p in path]
    scale = 69 * math.cos(math.radians(paths[0][0][1]))
    span = max(max(v) - min(v) for v in zip(*vertices))
    step = max(3, min(14, span * scale / 8)) / scale
    while True:
        cells = set()
        for x, y in vertices:
            i, j = round(x / step), round(y / step)
            if (i, j) in cells:
                continue
            cells.add((i, j))
        cells = {
            (i + a, j + b)
            for i, j in cells
            for a in range(-2, 3)
            for b in range(-2, 3)
            if a * a + b * b <= 5
        }
        if len(cells) <= 240:
            break
        step *= 1.3

    def lat(y):
        return math.degrees(math.atan(math.sinh(math.radians(y))))

    left, right = min(x for x, y in cells), max(x for x, y in cells)
    south, north = min(y for x, y in cells), max(y for x, y in cells)
    left, right, south, north = left - 1, right + 1, south - 1, north + 1
    return dict(
        bounds=[
            [(left - 0.5) * step, lat((north + 0.5) * step)],
            [(right + 0.5) * step, lat((south - 0.5) * step)],
        ],
        width=right - left + 1,
        height=north - south + 1,
        indices=[(north - y) * (right - left + 1) + x - left for x, y in cells],
    ), [(x * step, lat(y * step)) for x, y in cells]


def corridor(result, coords, base, demo, load):
    base = datetime.fromisoformat(base)
    if not demo:
        series = providers.forecasts(coords, base, base + timedelta(hours=48))
    frames = []
    for h in range(49):
        frame = []
        for i, xy in enumerate(coords):
            values = (
                demo_snapshot(xy, h)
                if demo
                else series[i].get(int(base.timestamp()) + 3600 * h)
            )
            frame.append(
                [*values[:3], max(domain.classify(values[:3], load)), values[3]]
                if values
                else None
            )
        frames.append(frame)
    return {**result, "frames": frames}
