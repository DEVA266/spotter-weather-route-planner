import { basemap } from "./basemap";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import {
  Map as GLMap,
  LngLatBounds,
  Marker,
  AttributionControl,
  type CanvasSource,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Minus,
  Plus,
  Scan,
  Layers,
  Check,
  X,
  Wind,
  CloudRain,
  Snowflake,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  colors,
  labels,
  duration,
  miles,
  fmt,
  type Plan,
  type Route,
  type XY,
  type Forecast,
} from "./core";
import { paint } from "./heat";

setWorkerUrl(workerUrl);

type Props = {
  plan: Plan;
  active: Route;
  onPoint: (route: number, index: number) => void;
  select: (id: number) => void;
  names: string[];
  grid?: Forecast;
  hour: number;
  mode: number;
  show: boolean;
  zone?: string;
};
function fit(map: GLMap, plan: Plan) {
  const bounds = new LngLatBounds();
  plan.routes.forEach((r) => r.path.forEach((xy) => bounds.extend(xy)));
  const narrow = map.getContainer().clientWidth < 640;
  map.fitBounds(bounds, {
    padding: {
      top: 95,
      right: narrow ? 45 : 110,
      left: narrow ? 45 : 110,
      bottom: narrow ? 275 : 264,
    },
    duration: 0,
    maxZoom: 13,
  });
}

function features(r: Route, selected: boolean) {
  // Split at shared midpoints so adjacent colors always meet.
  let start = 0;
  const lines = r.points.map((p) => {
    const end = p.endIndex;
    function at(index: number) {
      const a = r.path[Math.floor(index)],
        b = r.path[Math.ceil(index)];
      return a.map((x, j) => x + (b[j] - x) * (index % 1));
    }
    const coordinates = [
      at(start),
      ...r.path.slice(Math.floor(start) + 1, Math.ceil(end)),
      at(end),
    ];
    start = end;
    return {
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates },
      properties: { id: r.id, color: colors[p.risk] || "#7a838e", selected },
    };
  });
  const dots = r.points.map((p, i) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: p.xy },
    properties: { id: r.id, i, color: colors[p.risk] || "#7a838e", selected },
  }));
  return [...lines, ...dots];
}

export default function RouteMap({
  plan,
  active,
  select,
  onPoint,
  names,
  grid,
  hour,
  mode,
  show,
  zone,
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<GLMap>();
  const [selection, setSelection] = useState<{
    route: number;
    point: number;
  }>();
  const popup = selection?.route === active.id ? selection.point : undefined;
  const inspect = (point?: number, route = active.id) => {
    if (point !== undefined) onPoint(route, point);
    setSelection(point === undefined ? undefined : { route, point });
  };
  const [settings, setSettings] = useState(false);
  const [riskLines, setRiskLines] = useState(true);
  const [dots, setDots] = useState(true);
  const [error, setError] = useState("");
  const [canvas] = useState(() => document.createElement("canvas"));
  const p = popup === undefined ? null : active.points[popup];
  useEffect(() => {
    let m: GLMap;
    try {
      m = new GLMap({
        container: el.current!,
        bounds: plan.routes.reduce((bounds, r) => {
          r.path.forEach((p) => bounds.extend(p));
          return bounds;
        }, new LngLatBounds()),
        fitBoundsOptions: { padding: 95, maxZoom: 13 },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        style: basemap,
      });
    } catch {
      setError("Map needs WebGL 2. Enable hardware acceleration and reload.");
      return;
    }
    m.addControl(new AttributionControl({ compact: false }));
    m.on("error", (e) => {
      if ("sourceId" in e && e.sourceId === "base")
        setError(
          "Street detail unavailable. Routes and checkpoints are still visible.",
        );
    });
    m.on("sourcedata", (e) => {
      if (e.sourceId === "base" && e.sourceDataType === "content") setError("");
    });
    m.once("style.load", () => setMap(m));
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(el.current!);
    return () => {
      resize.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    if (!map) return;
    fit(map, plan);
    inspect(undefined);
    const observer = new ResizeObserver(() => fit(map, plan));
    observer.observe(el.current!);
    return () => observer.disconnect();
  }, [map, plan]);
  useEffect(() => {
    if (!map) return;
    const markers: Marker[] = [];
    function mark(
      xy: XY,
      text: string,
      cl: string,
      click: () => void,
      offset: [number, number],
    ) {
      const node = document.createElement("button");
      node.className = "mapTag " + cl;
      node.textContent = text;
      node.onclick = (e) => {
        e.stopPropagation();
        click();
      };
      markers.push(
        new Marker({ element: node, offset }).setLngLat(xy).addTo(map!),
      );
    }
    const ordered = [...plan.routes.filter((r) => r !== active), active];
    const data = ordered.flatMap((r) => features(r, r === active));
    map.addSource("trip", {
      type: "geojson",
      data: { type: "FeatureCollection", features: data },
      tolerance: 0,
    });
    for (const selected of [false, true]) {
      const suffix = selected ? "on" : "off";
      for (const [id, width, color] of [
        ["outline", selected ? 11 : 7, "white"],
        ["route", selected ? 7 : 4, selected ? "#084f65" : "#718296"],
      ] as const)
        map.addLayer({
          id: id + suffix,
          source: "trip",
          type: "line",
          filter: [
            "all",
            ["==", "$type", "LineString"],
            ["==", "selected", selected],
          ],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-width": width, "line-color": color },
        });
      if (selected && riskLines)
        map.addLayer({
          id: "stripe",
          source: "trip",
          type: "line",
          filter: [
            "all",
            ["==", "$type", "LineString"],
            ["==", "selected", true],
          ],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-width": 4, "line-color": ["get", "color"] },
        });
      if (dots)
        map.addLayer({
          id: "dots" + suffix,
          source: "trip",
          type: "circle",
          filter: [
            "all",
            ["==", "$type", "Point"],
            ["==", "selected", selected],
          ],
          paint: {
            "circle-color": ["get", "color"],
            "circle-radius": selected ? 5 : 3.5,
            "circle-stroke-color": "white",
            "circle-stroke-width": selected ? 2 : 1.5,
          },
        });
    }
    ordered.forEach((r) =>
      mark(
        r.path[Math.floor(r.path.length * 0.49)],
        duration(r.seconds),
        r === active ? "active" : "",
        () => {
          select(r.id);
          inspect(undefined);
        },
        [0, -23],
      ),
    );
    [0, active.points.length - 1].forEach((i, k) =>
      mark(
        active.points[i].xy,
        names[k].split(",")[0],
        k ? "dest" : "start",
        () => inspect(i),
        [0, -22],
      ),
    );
    const hit = (point: { x: number; y: number }) =>
      map
        .queryRenderedFeatures([
          [point.x - 5, point.y - 5],
          [point.x + 5, point.y + 5],
        ])
        .filter((f) => f.source === "trip");
    const click = (e: { point: { x: number; y: number } }) => {
      const items = hit(e.point);
      const f = items.find((f) => f.geometry.type === "Point") ?? items[0];
      if (f) select(f.properties.id);
      inspect(f?.properties.i, f?.properties.id);
    };
    const move = (e: { point: { x: number; y: number } }) => {
      map.getCanvas().style.cursor = hit(e.point).length ? "pointer" : "";
    };
    map.on("click", click);
    map.on("mousemove", move);
    return () => {
      markers.forEach((m) => m.remove());
      map.off("click", click);
      map.off("mousemove", move);
      if (map.getStyle()?.layers) {
        for (const layer of map.getStyle().layers)
          if ("source" in layer && layer.source === "trip")
            map.removeLayer(layer.id);
        map.removeSource("trip");
      }
    };
  }, [map, plan, active, select, names, dots, riskLines]);
  useEffect(() => {
    if (!map || !grid) return;
    const [[w, n], [e, s]] = grid.bounds;
    paint(canvas, grid, 0, 3);
    map.addSource("heat", {
      type: "canvas",
      canvas: canvas,
      coordinates: [
        [w, n],
        [e, n],
        [e, s],
        [w, s],
      ],
      animate: false,
    });
    map.addLayer(
      {
        id: "weather",
        source: "heat",
        type: "raster",
        paint: { "raster-fade-duration": 0, "raster-opacity": 0.73 },
      },
      "outlineoff",
    );
    return () => {
      if (map.getStyle()?.layers) {
        map.removeLayer("weather");
        map.removeSource("heat");
      }
    };
  }, [map, grid]);
  useEffect(() => {
    if (!map || !grid) return;
    map.setLayoutProperty("weather", "visibility", show ? "visible" : "none");
    if (!show) return;
    paint(canvas, grid, hour, mode);
    const src = map.getSource("heat") as CanvasSource;
    src.play();
    const stop = () => src.pause();
    map.once("render", stop);
    return () => {
      map.off("render", stop);
      src.pause();
    };
  }, [map, grid, hour, mode, show]);
  return (
    <>
      <div className="map" ref={el} />
      {error && <div className="mapError">{error}</div>}
      <div className="controls">
        <button title="Map layers" onClick={() => setSettings(!settings)}>
          <Layers />
        </button>
        {settings && (
          <div className="options">
            {(
              [
                ["Checkpoints", dots, setDots],
                ["Risk segments", riskLines, setRiskLines],
              ] as const
            ).map(([label, on, set]) => (
              <button key={String(label)} onClick={() => set(!on)}>
                {String(label)}
                {on && <Check size={16} />}
              </button>
            ))}
          </div>
        )}
        <button title="Fit routes" onClick={() => map && fit(map, plan)}>
          <Scan />
        </button>
        <button title="Zoom in" onClick={() => map?.zoomIn()}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => map?.zoomOut()}>
          <Minus />
        </button>
      </div>
      {p && popup !== undefined && (
        <div className="inspect">
          <div className="row">
            <b>Mile {miles(p.mile)}</b>
            <button
              aria-label="Close checkpoint"
              onClick={() => inspect(undefined)}
            >
              <X size={17} />
            </button>
          </div>
          <small>ETA · {fmt(p.eta, zone)}</small>
          <h4 style={{ color: colors[p.risk] }}>
            {labels[p.risk] ?? "Unknown"}
          </h4>
          <p>{p.reason}</p>
          {p.weather &&
            [Wind, CloudRain, Snowflake].map((Icon, i) => (
              <div className="measure" key={i}>
                <Icon size={15} />
                {["Wind", "Rain", "Snow"][i]}
                <b>
                  {p.weather![i].toFixed(i ? 3 : 1)} {i ? "in/hr" : "mph"}
                </b>
              </div>
            ))}
          <div className="row">
            <button
              aria-label="Previous checkpoint"
              disabled={!popup}
              onClick={() => inspect(popup - 1)}
            >
              <ChevronLeft />
            </button>
            {popup + 1} of {active.points.length}
            <button
              aria-label="Next checkpoint"
              disabled={popup === active.points.length - 1}
              onClick={() => inspect(popup + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
