from datetime import UTC, datetime, timedelta
from unittest.mock import patch
from django.test import SimpleTestCase, override_settings
from . import domain as d, providers as api


class Rules(SimpleTestCase):
    def test_wind_load(self):
        for w, l, r in [
            (24.99, 45000, 0),
            (25, 45000, 1),
            (34.99, 45000, 1),
            (35, 40000, 2),
            (35, 40001, 3),
            (44.99, 42000, 3),
            (45, 30000, 3),
            (45, 30001, 4),
            (54.99, 0, 3),
            (55, 0, 4),
        ]:
            with self.subTest(w=w, l=l):
                self.assertEqual(d.wind_risk(w, l), r)

    def test_precipitation(self):
        for value, level in zip([0.099, 0.1, 0.25, 0.5, 1, 1.001], [0, 1, 2, 3, 3, 4]):
            self.assertEqual(d.classify((0, value, 0), 0)[1], level)
        for value, level in zip([0.49, 0.5, 1, 2, 3, 3.001], [0, 1, 2, 3, 3, 4]):
            self.assertEqual(d.classify((0, 0, value), 0)[2], level)

    def test_distance_and_time(self):
        route = {
            "name": "test",
            "path": [[0, 0], [1, 0], [2, 0], [2, 1]],
            "progress": [(0, 0, 0), (2, 50 * d.MILE, 7200), (3, 60 * d.MILE, 7800)],
        }
        start = datetime(2026, 1, 1, 23, tzinfo=UTC)
        result = d.sample(route, start, 25)
        pts = result["points"]
        self.assertEqual([round(p["mile"]) for p in pts], [0, 25, 50, 60])
        self.assertEqual(pts[1]["xy"], [1, 0])
        self.assertEqual(pts[1]["eta"], "2026-01-02T00:00:00+00:00")
        self.assertEqual(pts[-1]["eta"], (start + timedelta(seconds=7800)).isoformat())
        for p, w in zip(pts, [10, 25, 35, 45]):
            p["weather"] = [w, 0, 0]
        d.summarize(result, 0)
        self.assertEqual(
            [round(v, 1) for v in result["exposure"]], [12.5, 25, 17.5, 5, 0]
        )
        self.assertAlmostEqual(result["average"], 1.25)
        pts[-1]["weather"] = None
        d.summarize(result, 0)
        self.assertIsNone(result["average"])
        self.assertAlmostEqual(result["unknown"], 5)

    def test_short_exact(self):
        for length, count in [(10, 2), (25, 2), (50, 3)]:
            r = {
                "name": "test",
                "path": [[1, 1], [2, 3]],
                "progress": [(0, 0, 0), (1, length * d.MILE, 900)],
            }
            self.assertEqual(len(d.sample(r, datetime.now(UTC), 25)["points"]), count)

    def test_rank(self):
        def route(i, severe, high, avg, time, blocked=0, unknown=0):
            return dict(
                id=i,
                seconds=time,
                exposure=[0, 0, high, severe, blocked],
                average=avg,
                unknown=unknown,
            )

        rs = [
            route(1, 2, 0, 0, 1),
            route(2, 1, 2, 0, 1),
            route(3, 1, 1, 1, 2),
            route(4, 1, 1, 1, 1),
            route(5, 1, 1, 2, 0),
            route(6, 0, 0, 0, 0, 1),
            route(7, 0, 0, None, 0, 0, 1),
        ]
        self.assertEqual(d.rank(rs), 4)
        self.assertEqual([r["id"] for r in rs[:5]], [4, 3, 5, 2, 1])
        self.assertIsNone(d.rank(rs[5:]))

    def test_hourly_weather(self):
        series = {0: [30, 0, 0], 3600: [40, 0.25, 1]}
        self.assertEqual(
            api.at_eta(series, datetime.fromtimestamp(1800, UTC)), [35, 0.25, 1]
        )
        self.assertEqual(
            api.at_eta(series, datetime.fromtimestamp(3600, UTC)), series[3600]
        )
        self.assertIsNone(api.at_eta(series, datetime.fromtimestamp(4000, UTC)))

    def test_normalize(self):
        units = dict(
            rain="inch", showers="inch", snowfall="inch", wind_speed_10m="mp/h"
        )
        fields = dict(
            temperature_2m=[28],
            time=[0],
            rain=[0.2],
            showers=[0.05],
            snowfall=[1],
            wind_speed_10m=[24],
        )
        self.assertEqual(
            api.parse_weather(dict(hourly_units=units, hourly=fields))[0],
            (24, 0.25, 1, 28),
        )
        units["rain"] = "mm"
        with self.assertRaises(api.Unavailable):
            api.parse_weather(dict(hourly_units=units, hourly=fields))


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
)
class Endpoints(SimpleTestCase):
    def setUp(self):
        self.data = dict(
            origin=[-87.6298, 41.8781],
            destination=[-82.9988, 39.9612],
            departure=(datetime.now(UTC) + timedelta(minutes=10)).isoformat(),
            interval=25,
            load=38000,
            demo=True,
        )

    def post(self, **kw):
        return self.client.post(
            "/api/plan/", {**self.data, **kw}, content_type="application/json"
        )

    def test_demo(self):
        for interval in (10, 25, 50):
            result = self.post(interval=interval).json()
            self.assertEqual(len(result["routes"]), 3)
            self.assertEqual(result["best"], result["routes"][0]["id"])
            for r in result["routes"]:
                self.assertAlmostEqual(sum(r["exposure"]), r["miles"])
                self.assertEqual(r["points"][1]["mile"], interval)
        self.assertEqual(len(result["routes"][0]["points"][0]["hourly"]), 49)
        grid = self.client.get("/api/forecast/" + result["id"] + "/").json()
        self.assertEqual(len(grid["frames"]), 49)
        for frame in grid["frames"]:
            for wind, rain, snow, risk, temp in frame:
                self.assertEqual(risk, max(d.classify((wind, rain, snow), 38000)))
                self.assertIsInstance(temp, float)
        self.assertLessEqual(len(grid["indices"]), 240)
        self.assertNotEqual(grid["frames"][0], grid["frames"][48])

    def test_invalid(self):
        for kw in [
            dict(load=-1),
            dict(interval=15),
            dict(destination=self.data["origin"]),
            dict(departure="2000-01-01"),
        ]:
            self.assertEqual(self.post(**kw).status_code, 400)

    @patch("planner.providers.forecasts")
    @patch("planner.providers.tomtom")
    def test_live_contract(self, tomtom, forecasts):
        tomtom.return_value = {
            "routes": [
                dict(
                    legs=[
                        dict(
                            points=[
                                dict(latitude=41, longitude=-87),
                                dict(latitude=42, longitude=-86),
                            ]
                        )
                    ],
                    progress=[
                        dict(pointIndex=0, distanceInMeters=0, travelTimeInSeconds=0),
                        dict(
                            pointIndex=1,
                            distanceInMeters=60000,
                            travelTimeInSeconds=2800,
                        ),
                    ],
                )
            ]
        }
        forecasts.side_effect = lambda points, *args: [{} for p in points]
        result = self.post(demo=False).json()
        self.assertEqual(len(result["routes"]), 1)
        self.assertIsNone(result["best"])
        self.assertEqual(tomtom.call_args.args[1]["travelMode"], "truck")

    @patch("planner.providers.tomtom")
    def test_worldwide_search(self, tomtom):
        tomtom.return_value = {
            "results": [
                {
                    "address": {
                        "freeformAddress": "Pune, Maharashtra",
                        "country": "India",
                    },
                    "position": {"lon": 73.86, "lat": 18.52},
                }
            ]
        }
        response = self.client.get("/api/search/", {"q": "Pune"})
        self.assertNotIn("countrySet", tomtom.call_args.args[1])
        self.assertEqual(response.json()[0]["name"], "Pune, Maharashtra, India")
        self.assertEqual(response.json()[0]["xy"], [73.86, 18.52])
