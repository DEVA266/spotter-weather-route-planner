# Spotter · Weather-aware truck routing

Compare three road corridors using the forecast when the driver reaches each stop. The Chicago → Columbus demo works without a routing key. It uses OSRM driving geometry and **simulated weather**. Live mode uses TomTom truck routes and Open-Meteo forecasts.

![Demo trip on the desktop map](docs/demo.png)

[Open the hosted planner](https://spotter-weather-planner.vercel.app)

## Run locally

Use Python 3.12 and Node 24. From the project root on Linux or macOS run

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cp .env.example .env
cd frontend
npm ci
npm run build
cd ..
.venv/bin/python backend/manage.py runserver 127.0.0.1:8001
```

Open [the planner](http://127.0.0.1:8001). For hot reload, keep Django running and run `npm run dev` from frontend. Vite proxies /api to port 8001. No migrations or database are required.

### Live setup

Set `TOMTOM_API_KEY` in the root .env to a key enabled for Search and Routing, then restart Django. Edit either stop directly or click **New trip** to clear both. Pick worldwide locations by touch, click or the arrow keys and Enter. The sample is always the initial view, and editing a trip requires **Find routes** to apply changes. Departure uses the browser time zone displayed over the field. The API uses UTC. Arrival labels use the destination zone when available. The slider and checkpoint details use the origin zone when available, otherwise the browser zone.

### Verification

```sh
(cd backend && ../.venv/bin/python manage.py test)
cd frontend
npm run build
npx playwright install chromium
npm test
```

Set BROWSER_PATH to an installed Chromium-compatible browser executable to skip the browser download. Browser tests substitute tiles to avoid depending on external imagery. The Django suite uses a separate in-memory cache and mocks upstream calls.

## Architecture

React + TypeScript → Django REST Framework → TomTom / Open-Meteo. The backend owns every recommendation. MapLibre renders the supplied road geometry, turning distance-based exposure into road segments. TanStack Query cancels obsolete fetches. Weather batches are deduplicated, run with at most four workers per request, and cached for 15 minutes. Routing is cached for five minutes. No user accounts or permanent trip history are required.

| Request | Result |
| --- | --- |
| GET /api/health/ | Whether live credentials are configured |
| GET /api/search/?q=Chicago | Named location candidates with longitude, latitude and available zone |
| POST /api/plan/ | Ranked alternatives, selected ID or null, progress, ETA weather and exposure |
| GET /api/forecast/{id}/ | Shared corridor grid and 49 hourly frames, using a signed forecast grid valid for one hour |

Example demo request body, replacing departure with an upcoming UTC time

```json
{
  "demo": true,
  "origin": [-87.6298, 41.8781],
  "destination": [-82.9988, 39.9612],
  "departure": "2026-12-18T14:00:00Z",
  "load": 38000,
  "interval": 25
}
```

### Calculation choices

1. Ask for a truck route and two alternatives. If necessary try toll avoidance and shortest routing. Discard identical polylines. Availability depends on TomTom coverage and connected truck-accessible roads. Some areas have fewer than three routes and nearby alternatives can share roads. Load in lb is cargo weight, so it only affects the assessment's risk rules. No gross truck weight or vehicle dimensions are inferred.
2. Use cumulative distance and time anchors from the road provider. Interpolate between anchors along road geometry with great-circle distances. Include mile 0, 10/25/50-mile increments and the exact destination. Estimated driving time excludes rest stops.
3. Interpolate wind at the arrival time. Hourly rain plus showers and snowfall are preceding-hour amounts, so use the interval ending at the first hourly timestamp at or after arrival. Reject unexpected units. The live arrival must fit the seven-day forecast.
4. The highest condition determines checkpoint risk. Shared endpoints take the higher category. Wind cutoffs in mph are 25, 35, 45 and 55 inclusive. Rain cutoffs in in/hr are 0.10, 0.25, 0.50 and strictly above 1. Snow cutoffs are 0.5, 1, 2 and strictly above 3. Wind of 35–<45 mph with more than 40,000 lb is Severe. Wind of 45–<55 mph with more than 30,000 lb is No Travel. At 55 mph all loads are No Travel.
5. Each sample represents its distance to the midpoints with adjacent samples. Score Low through No Travel as 0 through 4. Average risk is the sum of risk times represented miles divided by route miles. Remove No Travel routes and incomplete forecasts from recommendation. Sort by Severe miles, High miles, average risk, then travel seconds, in that order. If none qualify, the map remains inspectable without a recommendation.
6. Separately, build a regular Web Mercator grid around all roads. Start with 3–14 mile spacing depending on trip length and expand it on long trips to cap the grid at 240 cells. The forecast clock starts at the top of the current UTC hour. The location selector and map checkpoints expose hourly temperature in °C, wind in mph, rain and snow in inches per hour. The bars show wind across 49 snapshots. Live trips open with the wind overlay. The demo opens with weather risk. Wind, rain, snow and temperature interpolate colors between labeled stops on fixed scales. Dry cells are transparent on the precipitation layers. Route colors always represent risk at arrival. WebGL blends adjacent sample colors and varies opacity within Low risk. These snapshots are visual estimates and do not rescore the trip. The slider uses local frames after initial loading.

## Deploy

The Dockerfile builds React and serves it and Django together with Gunicorn and WhiteNoise. Use a single instance with writable ephemeral cache storage. Forecast links carry a signed grid so separate serverless instances can serve a trip. Set DJANGO_SECRET_KEY and TOMTOM_API_KEY as sensitive production variables in Vercel. Set DJANGO_SECRET_KEY to a random private value, DJANGO_ALLOWED_HOSTS to the public hostname and TOMTOM_API_KEY to a server-only key. Set DJANGO_DEBUG=False. Configure HTTPS on the hosting platform and use /api/health/ for checks. Keep .env out of source control.

The repository includes a Render Blueprint for a free Docker web service. In Render, create a Blueprint from this repository and supply the TomTom API key as a service secret. Render supplies the public hostname and generates Django's secret key. Once the service is live, test a live route and the forecast timeline using its public URL.

Before a public launch check routing and tile service terms, quota and attribution requirements. Open-Meteo usage depends on location count even with batching. The free endpoint is for non-commercial applications. This planning exercise does not certify legal truck access, hours of service, local restrictions or driving safety.

## Data and credits
 
- [OpenFreeMap](https://openfreemap.org/) vector tiles using the [OpenMapTiles](https://openmaptiles.org/) schema. Local fallback boundaries are derived from [Natural Earth via world-atlas](https://github.com/topojson/world-atlas) and [US Census Bureau data via us-atlas](https://github.com/topojson/us-atlas). If street tiles fail, the planner keeps the route overlays and world country and US state boundaries visible.

- [TomTom Routing](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) and Search for live routes and geocoding.
- [Open-Meteo](https://open-meteo.com/en/docs), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted into ETA estimates and risk categories.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The demo JSON contains sampled OSRM driving geometry and cumulative progress via Fort Wayne, Indianapolis and Toledo, derived from OpenStreetMap. [OSRM](https://project-osrm.org/) is only used for the sample fixture. Demo weather is generated locally.

See the [walkthrough outline](docs/walkthrough.md) for a guided demo of the planner.
