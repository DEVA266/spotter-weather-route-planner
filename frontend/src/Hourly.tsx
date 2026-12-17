import { Wind, Thermometer, CloudRain, Snowflake } from "lucide-react";
import type { Route } from "./core";
import { miles } from "./core";

export function Hourly({
  route,
  names,
  index,
  setIndex,
  hour,
}: {
  route: Route;
  names: string[];
  index: number;
  setIndex: (i: number) => void;
  hour: number;
}) {
  const point = route.points[index];
  const reading = point.hourly[hour];
  return (
    <div className="hourly">
      <select
        aria-label="Forecast location"
        value={index}
        onChange={(e) => setIndex(Number(e.target.value))}
      >
        {route.points.map((p, i) => (
          <option key={i} value={i}>
            {i === 0
              ? names[0]
              : i === route.points.length - 1
                ? names[1]
                : "Mile " + miles(p.mile)}
          </option>
        ))}
      </select>
      {reading ? (
        <div className="readings">
          <span>
            <Thermometer />
            {reading[3] === null ? "—" : reading[3] + "°C"}
          </span>
          <span>
            <Wind />
            {reading[0].toFixed(1)} mph
          </span>
          <span>
            <CloudRain />
            {reading[1] === 0 ? "No rain" : reading[1] + " in/hr"}
          </span>
          <span>
            <Snowflake />
            {reading[2] === 0 ? "No snow" : reading[2] + " in/hr"}
          </span>
        </div>
      ) : (
        <small>Forecast unavailable at this hour</small>
      )}
    </div>
  );
}
