"""Trip calculations. Coordinates are always (longitude, latitude)."""

from bisect import bisect_left
from datetime import timedelta
from math import asin, cos, radians, sin, sqrt

MILE = 1609.344
LABELS = ["Low", "Moderate", "High", "Severe", "No Travel"]
FIELDS = ["wind", "rain", "snow"]


def wind_risk(wind, load):
    if wind >= 55 or (wind >= 45 and load > 30000):
        return 4
    if wind >= 45 or (wind >= 35 and load > 40000):
        return 3
    return sum(wind >= v for v in (25, 35))


def classify(values, load):
    wind, rain, snow = values
    return [
        wind_risk(wind, load),
        sum(rain >= v for v in (0.1, 0.25, 0.5)) + (rain > 1),
        sum(snow >= v for v in (0.5, 1, 2)) + (snow > 3),
    ]


def distance(a, b):
    x, y = map(radians, a)
    u, v = map(radians, b)
    h = sin((v - y) / 2) ** 2 + cos(y) * cos(v) * sin((u - x) / 2) ** 2
    return 12742000 * asin(sqrt(min(h, 1)))


def lerp(a, b, f):
    return a + (b - a) * f


def locate(values, target):
    i = max(1, min(len(values) - 1, bisect_left(values, target)))
    span = values[i] - values[i - 1]
    return i, (target - values[i - 1]) / span if span else 0


def sample(route, departure, interval):
    """Locate stops by road distance, interpolating within provider progress anchors."""
    coords = route["path"]
    progress = route["progress"]
    cumulative = [0]
    for a, b in zip(coords, coords[1:]):
        cumulative.append(cumulative[-1] + distance(a, b))
    distances = [p[1] for p in progress]
    step = interval * MILE
    targets = [i * step for i in range(int(distances[-1] / step) + 1)]
    if distances[-1] - targets[-1] > 0.01:
        targets.append(distances[-1])
    else:
        targets[-1] = distances[-1]

    def position(target):
        i, f = locate(distances, target)
        (a, _, t0), (b, _, t1) = progress[i - 1 : i + 1]
        j, k = locate(cumulative, lerp(cumulative[a], cumulative[b], f))
        return j, k, lerp(t0, t1, f)

    points = []
    for n, target in enumerate(targets):
        j, k, elapsed = position(target)
        boundary = (
            (target + targets[n + 1]) / 2 if n + 1 < len(targets) else distances[-1]
        )
        idx, offset, _ = position(boundary)
        xy = [lerp(x, y, k) for x, y in zip(coords[j - 1], coords[j])]
        points.append(
            dict(
                xy=xy,
                mile=target / MILE,
                eta=(departure + timedelta(seconds=elapsed)).isoformat(),
                endIndex=idx - 1 + offset,
            )
        )
    points[-1].update(
        xy=coords[-1],
        eta=(departure + timedelta(seconds=progress[-1][2])).isoformat(),
        endIndex=len(coords) - 1,
    )
    return dict(
        name=route["name"],
        points=points,
        path=coords,
        miles=distances[-1] / MILE,
        seconds=progress[-1][2],
    )


def summarize(route, load):
    points = route["points"]
    exposure = [0.0] * 5
    unknown = 0
    start = 0
    for i, p in enumerate(points):
        end = (
            (p["mile"] + points[i + 1]["mile"]) / 2
            if i + 1 < len(points)
            else route["miles"]
        )
        p["end"] = end
        if p["weather"] is None:
            unknown += end - start
            p.update(risk=-1, reason="Forecast unavailable")
        else:
            levels = classify(p["weather"], load)
            risk = max(levels)
            reasons = [name for name, level in zip(FIELDS, levels) if level == risk]
            if levels[0] == risk and levels[0] > wind_risk(p["weather"][0], 0):
                reasons[0] = (
                    "wind with load above "
                    + ("30,000" if risk == 4 else "40,000")
                    + " lb"
                )
            p.update(
                risk=risk,
                reason="Within low thresholds"
                if not risk
                else ", ".join(reasons).capitalize(),
            )
            exposure[risk] += end - start
        start = end
    average = (
        sum(i * m for i, m in enumerate(exposure)) / route["miles"]
        if not unknown
        else None
    )
    route.update(exposure=exposure, average=average, unknown=unknown)


def rank(routes):
    def key(r):
        e = r["exposure"]
        return (
            bool(e[4] or r["unknown"]),
            e[4],
            r["unknown"],
            round(e[3], 6),
            round(e[2], 6),
            r["average"],
            r["seconds"],
        )

    routes.sort(key=key)
    best = routes[0]
    return None if best["unknown"] or best["exposure"][4] else best["id"]
