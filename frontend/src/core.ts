export type XY = [number, number];
export type Place = { xy: XY; name: string; zone?: string };
export type Trip = {
  origin: Place;
  destination: Place;
  load: number;
  departure: string;
  interval: number;
  demo: boolean;
};
export type Point = {
  xy: XY;
  mile: number;
  end: number;
  endIndex: number;
  eta: string;
  hourly: (number[] | null)[];
  weather: number[] | null;
  risk: number;
  reason: string;
};
export type Route = {
  id: number;
  name: string;
  miles: number;
  seconds: number;
  points: Point[];
  path: XY[];
  exposure: number[];
  average: number | null;
  unknown: number;
};
export type Plan = {
  id: string;
  routes: Route[];
  best: number | null;
  base: string;
  load: number;
  demo: boolean;
};
export type Forecast = {
  width: number;
  height: number;
  indices: number[];
  bounds: [XY, XY];
  frames: ([number, number, number, number, number | null] | null)[][];
};
export const labels = ["Low", "Moderate", "High", "Severe", "No Travel"];
export const colors = ["#13a57c", "#efb323", "#f07827", "#de424c", "#861744"];
export const modes = ["Wind", "Rain", "Snow", "Weather risk", "Temperature"];
export const units = ["mph", "in/hr", "in/hr", "", "°C"];
export const duration = (s: number) =>
  Math.floor(Math.round(s / 60) / 60) +
  "h " +
  String(Math.round(s / 60) % 60).padStart(2, "0") +
  "m";
export const fmt = (iso: string, zone?: string) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone || undefined,
    timeZoneName: "short",
  });
export const miles = (n: number) =>
  n > 0 && n < 0.1 ? "<0.1" : String(Math.round(n * 10) / 10);
export const demoPlaces: Place[] = [
  { name: "Chicago, IL", xy: [-87.6298, 41.8781], zone: "America/Chicago" },
  { name: "Columbus, OH", xy: [-82.9988, 39.9612], zone: "America/New_York" },
];
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch("/api/" + path + "/", options);
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Planner unavailable. Check the server and try again.");
  const data = await res.json();
  if (!res.ok) throw Error(data.detail || Object.values(data).flat().join(" "));
  return data;
}
export function explanation(plan: Plan) {
  const [best, ...others] = plan.routes;
  if (plan.best === null)
    return "No route recommended. Check No Travel conditions or missing forecasts before planning another departure.";
  const eligible = others.filter((r) => !r.unknown && !r.exposure[4]);
  if (!eligible.length)
    return "Only route with complete coverage and no No Travel conditions.";
  const next = eligible[0];
  const difference = (i: number) => miles(next.exposure[i] - best.exposure[i]);
  const extra = Math.round(
    (best.seconds - Math.min(...plan.routes.map((r) => r.seconds))) / 60,
  );
  const why =
    next.exposure[3] - best.exposure[3] > 1e-6
      ? difference(3) + " fewer severe miles"
      : next.exposure[2] - best.exposure[2] > 1e-6
        ? difference(2) + " fewer high-risk miles"
        : best.average! < next.average!
          ? "Lower average risk"
          : "Shortest time at equal risk";
  return (
    why +
    " vs. " +
    next.name.replace("Via ", "") +
    "." +
    (extra > 0 ? " Adds " + extra + " min vs. fastest." : "")
  );
}
