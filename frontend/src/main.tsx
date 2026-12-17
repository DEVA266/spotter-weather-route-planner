import { Hourly } from "./Hourly";
import { useRef, useState, useEffect, useMemo, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  ArrowDownUp,
  X,
  CalendarDays,
  Truck,
  Route as Road,
  ShieldCheck,
  CloudSun,
  Play,
  Pause,
  LoaderCircle,
  TriangleAlert,
  CircleDot,
  MapPin,
  ArrowRight,
  Info,
  ChevronDown,
  Navigation,
  Clock3,
} from "lucide-react";
import {
  api,
  colors,
  labels,
  demoPlaces,
  duration,
  fmt,
  explanation,
  miles,
  modes,
  units,
  type Trip,
  type Place,
  type Route,
  type Plan,
  type Forecast,
} from "./core";
import "./style.css";
import { ramps } from "./heat";
const RouteMap = lazy(() => import("./RouteMap"));

const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 600000 },
  },
});
const nextHour = new Date(Math.ceil((Date.now() + 60000) / 3600000) * 3600000);
const localTime = new Date(+nextHour - nextHour.getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 16);
const initial: Trip = {
  origin: demoPlaces[0],
  destination: demoPlaces[1],
  departure: localTime,
  load: 38000,
  interval: 25,
  demo: true,
};
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const empty: Place = { name: "", xy: [0, 0] };
function Location({
  place,
  label,
  update,
  live,
}: {
  place: Place;
  label: string;
  update: (v: Place) => void;
  live: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, query] = useState("");
  const [index, highlight] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const term = place.name.trim();
  const id = label + "-locations";
  useEffect(() => {
    highlight(0);
    const timer = setTimeout(() => query(term), 250);
    return () => clearTimeout(timer);
  }, [term]);
  const visible = open && term.length >= 2 && live;
  const results = useQuery({
    queryKey: ["location", q],
    enabled: visible && q === term,
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/search/?q=" + encodeURIComponent(q), {
        signal,
      });
      if (!res.ok)
        throw Error(
          "Search failed. Check the connection or try another search.",
        );
      return res.json() as Promise<Place[]>;
    },
  });
  const options = q === term ? results.data : undefined;
  const select = (item: Place) => {
    update(item);
    setOpen(false);
    input.current?.blur();
  };
  useEffect(() => {
    if (visible && options?.length)
      document.getElementById(id + index)?.scrollIntoView({ block: "nearest" });
  }, [visible, options, index, id]);
  return (
    <div
      className="place"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      {label === "Origin" ? <CircleDot size={17} /> : <MapPin size={17} />}
      <input
        ref={input}
        value={place.name}
        required
        autoComplete="off"
        role="combobox"
        aria-label={label}
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          visible && options?.[index] ? id + index : undefined
        }
        placeholder={label + " city or address"}
        onFocus={(e) => {
          setOpen(true);
          e.target.select();
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setOpen(true);
          update({ ...empty, name: e.target.value });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            return;
          }
          if (!visible) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (options?.[index]) select(options[index]);
            return;
          }
          if (
            options?.length &&
            (e.key === "ArrowDown" || e.key === "ArrowUp")
          ) {
            e.preventDefault();
            highlight(
              (index + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                options.length,
            );
          }
        }}
      />
      {place.name && (
        <button
          type="button"
          className="clearPlace"
          aria-label={"Clear " + label.toLowerCase()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            update(empty);
            input.current?.focus();
          }}
        >
          <X size={16} />
        </button>
      )}
      {visible && (
        <div
          className="suggestions"
          role="listbox"
          id={id}
          aria-label={label + " suggestions"}
        >
          {q !== term || results.isPending
            ? "Searching…"
            : results.error
              ? results.error.message
              : options?.length
                ? options.map((v, i) => (
                    <button
                      id={id + i}
                      role="option"
                      aria-selected={index === i}
                      tabIndex={-1}
                      key={i}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => select(v)}
                    >
                      <MapPin size={16} />
                      {v.name}
                    </button>
                  ))
                : "No results. Try adding the country or region."}
        </div>
      )}
    </div>
  );
}

function Form({
  value: v,
  update,
  pending,
  submit,
  live,
}: {
  value: Trip;
  update: (v: Trip) => void;
  pending: boolean;
  submit: () => void;
  live: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="row">
        <h2>Plan your trip</h2>
        <button
          className="text"
          type="button"
          onClick={() =>
            update(
              v.demo
                ? { ...v, demo: false, origin: empty, destination: empty }
                : initial,
            )
          }
        >
          {v.demo ? "New trip" : "Load demo"} <ArrowRight size={14} />
        </button>
      </div>
      {!live && !v.demo && (
        <p className="notice">
          Live routing needs a TomTom key in the server .env. Load the demo to
          explore.
        </p>
      )}
      <div className="places">
        <Location
          label="Origin"
          place={v.origin}
          live={live}
          update={(origin) => update({ ...v, origin, demo: false })}
        />
        <Location
          label="Destination"
          place={v.destination}
          live={live}
          update={(destination) => update({ ...v, destination, demo: false })}
        />
        {live && (
          <button
            type="button"
            aria-label="Swap stops"
            className="swap"
            onClick={() =>
              update({
                ...v,
                demo: false,
                origin: v.destination,
                destination: v.origin,
              })
            }
          >
            <ArrowDownUp size={15} />
          </button>
        )}
      </div>
      <div className="row">
        <label htmlFor="date">Departure</label>
        <small>{timeZone.replaceAll("_", " ")}</small>
      </div>
      <div className="input">
        <CalendarDays />
        <input
          required
          type="datetime-local"
          id="date"
          value={v.departure}
          onChange={(e) => update({ ...v, departure: e.target.value })}
        />
      </div>
      <div className="pair">
        <div>
          <label htmlFor="load">Load weight</label>
          <div className="input">
            <Truck />
            <input
              id="load"
              required
              type="number"
              min="0"
              max="1000000"
              value={Number.isNaN(v.load) ? "" : v.load}
              onChange={(e) => update({ ...v, load: e.target.valueAsNumber })}
            />
            lb
          </div>
        </div>
        <div>
          <label>Checkpoints · mi</label>
          <div className="seg">
            {[10, 25, 50].map((n) => (
              <button
                type="button"
                key={n}
                aria-pressed={n === v.interval}
                onClick={() => update({ ...v, interval: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <button className="primary" disabled={pending || (!live && !v.demo)}>
        {pending ? <LoaderCircle className="spin" /> : <Road />}
        {pending ? "Analyzing weather…" : "Find routes"}
      </button>
    </form>
  );
}

function Card({
  r,
  plan,
  active,
  choose,
  zone,
}: {
  r: Route;
  plan: Plan;
  active: boolean;
  choose: () => void;
  zone?: string;
}) {
  const best = r.id === plan.best;
  const blocked = r.exposure[4] > 0 || !!r.unknown;
  return (
    <button
      className={"card " + (active ? "selected" : "")}
      onClick={choose}
      aria-pressed={active}
    >
      <span className="row">
        <strong>{r.name}</strong>
        {best ? (
          <span className="badge">
            <ShieldCheck size={14} />
            Recommended
          </span>
        ) : blocked ? (
          <span className="bad">
            {r.exposure[4] ? "No Travel" : "Incomplete"}
          </span>
        ) : (
          <small>Alternative</small>
        )}
      </span>
      <span className="metrics">
        <b>{duration(r.seconds)}</b> · {Math.round(r.miles)} mi{" "}
        <small>ETA {fmt(r.points.at(-1)!.eta, zone)}</small>
      </span>
      <span className="bar">
        {[...r.exposure, r.unknown].map(
          (n, i) =>
            n > 0 && (
              <span
                key={i}
                title={(labels[i] || "Unknown") + " · " + miles(n) + " mi"}
                style={{
                  width: (100 * n) / r.miles + "%",
                  background: colors[i] || "#aaa",
                }}
              />
            ),
        )}
      </span>
      <span className="stats">
        <span>
          <i style={{ background: colors[3] }} />
          {miles(r.exposure[3])} mi severe
        </span>
        <span>
          <i style={{ background: colors[2] }} />
          {miles(r.exposure[2])} mi high
        </span>
        <span>Avg {r.average?.toFixed(2) ?? "—"}/4</span>
      </span>
      {blocked && (
        <span className="bad">
          {miles(r.exposure[4] || r.unknown)} mi{" "}
          {r.exposure[4] ? "No Travel" : "without a forecast"}
        </span>
      )}
      {best && (
        <span className="why">
          <Info size={14} />
          {explanation(plan)}
        </span>
      )}
    </button>
  );
}

function Results({ plan, trip }: { plan: Plan; trip: Trip }) {
  const [selected, choose] = useState<number | null>(null);
  const [hour, jump] = useState(0);
  const [playing, play] = useState(false);
  const [mode, setMode] = useState(plan.demo ? 3 : 0);
  const ramp = ramps[mode];
  const [show, display] = useState(true);
  const active = plan.routes.find((r) => r.id === selected) ?? plan.routes[0];
  const [focus, focusPoint] = useState({ route: -1, index: 0 });
  const location = focus.route === active.id ? focus.index : 0;
  const wind = active.points[location].hourly.map((v) => v?.[0] ?? 0);
  const peak = Math.max(1, ...wind);
  const names = useMemo(
    () => [trip.origin.name, trip.destination.name],
    [trip],
  );
  const forecast = useQuery({
    queryKey: ["forecast", plan.id],
    queryFn: ({ signal }) => api<Forecast>("forecast/" + plan.id, { signal }),
  });
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => jump((t) => (t + 1) % 49), 700);
    return () => clearInterval(timer);
  }, [playing]);
  const stamp = new Date(+new Date(plan.base) + hour * 3600000);
  const isPartial = forecast.data?.frames[hour].some((x) => x?.[mode] == null);
  return (
    <>
      <section className="results">
        <div className="row">
          <h3>
            Route options <span>{plan.routes.length}</span>
          </h3>
          <small>Ranked by risk</small>
        </div>
        {plan.routes.length < 3 && (
          <p>Only {plan.routes.length} distinct truck route(s) found.</p>
        )}
        {plan.best === null && (
          <p className="notice">
            <TriangleAlert size={16} /> {explanation(plan)}
          </p>
        )}
        {plan.routes.map((r) => (
          <Card
            key={r.id}
            r={r}
            plan={plan}
            active={r === active}
            choose={() => {
              choose(r.id);
              if (matchMedia("(max-width:820px)").matches)
                document
                  .querySelector("main")
                  ?.scrollIntoView({ block: "start" });
            }}
            zone={trip.destination.zone}
          />
        ))}
        <p className="foot">
          {plan.demo
            ? "Demo · OSRM driving routes, simulated weather."
            : "Truck routes by TomTom · Weather adapted from Open-Meteo."}{" "}
          Planning estimates only. Confirm road conditions before travel.
        </p>
      </section>
      <main>
        <Suspense fallback={<div className="empty">Loading map…</div>}>
          <RouteMap
            plan={plan}
            active={active}
            select={choose}
            onPoint={(route, index) => focusPoint({ route, index })}
            names={names}
            grid={forecast.data}
            hour={hour}
            mode={mode}
            show={show}
            zone={trip.origin.zone}
          />
        </Suspense>
        <div className="toolbar">
          <button
            aria-pressed={show}
            onClick={() => {
              display(!show);
              play(false);
            }}
          >
            <CloudSun size={19} />
            Weather <span className="switch" />
          </button>
          <div className="pick">
            <select
              aria-label="Weather layer"
              value={mode}
              onChange={(e) => {
                setMode(+e.target.value);
                display(true);
              }}
            >
              {modes.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </div>
        </div>
        <div className="timeline">
          {show && ramp ? (
            <div className="legend weatherScale">
              <strong>
                {modes[mode]} · {units[mode]}
              </strong>
              <div className="scaleTrack">
                <div
                  className="scaleStrip"
                  style={{ background: ramp.gradient }}
                />
                <div className="scaleLabels">
                  {ramp.stops.map((n, i) => (
                    <span
                      key={n}
                      style={{
                        left: (i * 100) / (ramp.stops.length - 1) + "%",
                      }}
                    >
                      {n}
                      {i === ramp.stops.length - 1 ? "+" : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="legend">
              {labels.map((s, i) => (
                <span key={s}>
                  <i style={{ background: colors[i] }} />
                  {s}
                </span>
              ))}
            </div>
          )}
          <div className="panel">
            <div className="row">
              <h3>
                <Clock3 size={17} />
                48-hour forecast
              </h3>
              <b>
                +{hour}h · {fmt(stamp.toISOString(), trip.origin.zone)}
              </b>
            </div>
            <Hourly
              route={active}
              index={location}
              names={names}
              hour={hour}
              setIndex={(index) => focusPoint({ route: active.id, index })}
            />
            {forecast.error ? (
              <button className="text" onClick={() => forecast.refetch()}>
                Map overlay unavailable · Retry
              </button>
            ) : forecast.isPending ? (
              <small>Loading weather overlay…</small>
            ) : null}
            {
              <>
                <div className="scrub">
                  <button
                    aria-label={playing ? "Pause" : "Play forecast"}
                    onClick={() => {
                      play(!playing);
                      display(true);
                    }}
                  >
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <div>
                    <div className="windChart">
                      <div className="windBars" aria-hidden="true">
                        {wind.map((w, i) => (
                          <i
                            key={i}
                            style={{
                              height: (w / peak) * 100 + "%",
                              background:
                                i === hour
                                  ? "#e07820"
                                  : i < hour
                                    ? "#128783"
                                    : "#add7d3",
                            }}
                          />
                        ))}
                      </div>
                      <input
                        type="range"
                        aria-label="Forecast hour"
                        aria-valuetext={fmt(
                          stamp.toISOString(),
                          trip.origin.zone,
                        )}
                        min={0}
                        max={48}
                        value={hour}
                        onChange={(e) => {
                          play(false);
                          display(true);
                          jump(+e.target.value);
                        }}
                      />
                    </div>
                    <div className="row">
                      {[0, 12, 24, 36, 48].map((t) => (
                        <button
                          key={t}
                          onClick={() => {
                            jump(t);
                            display(true);
                            play(false);
                          }}
                        >
                          {t ? "+" + t + "h" : "0h"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {isPartial && (
                  <small>Some grid forecasts are unavailable.</small>
                )}
              </>
            }
            <small className="caption">
              Bars show wind speed. Route colors show risk at arrival.
            </small>
          </div>
        </div>
      </main>
    </>
  );
}

function App() {
  const [v, update] = useState(initial);
  const [trip, commit] = useState(initial);
  const [request, refresh] = useState(0);
  const [message, warn] = useState("");
  const server = useQuery({
    queryKey: ["health"],
    queryFn: () => api<{ live: boolean }>("health"),
  });
  const plan = useQuery({
    queryKey: ["plan", trip, request],
    queryFn: ({ signal }) =>
      api<Plan>("plan", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...trip,
          origin: trip.origin.xy,
          destination: trip.destination.xy,
          departure: new Date(trip.departure).toISOString(),
        }),
      }),
  });
  useEffect(() => {
    if (plan.error)
      document
        .querySelector("[role=alert]")
        ?.scrollIntoView({ block: "nearest" });
  }, [plan.error]);
  const submit = () => {
    if ([v.origin, v.destination].some((p) => p.xy === empty.xy)) {
      warn("Choose both locations from search results.");
      return;
    }
    warn("");
    commit(v);
    refresh((i) => i + 1);
    if (matchMedia("(max-width:820px)").matches)
      requestAnimationFrame(() =>
        document.querySelector("main")?.scrollIntoView({ block: "start" }),
      );
  };
  return (
    <>
      <header>
        <div className="brand">
          <span>
            <i />
            <i />
            <i />
          </span>
          spotter
        </div>
        <div className="title">Route Planner</div>
        <span className="status">
          <i />
          {v !== trip
            ? v.demo
              ? "Demo trip"
              : "Editing trip"
            : trip.demo
              ? "Demo · Simulated weather"
              : "Live forecast"}
        </span>
      </header>
      <div className="layout">
        <div className="sidebar">
          <Form
            value={v}
            update={(value) => {
              warn("");
              update(value);
            }}
            pending={plan.isPending}
            submit={submit}
            live={!!server.data?.live}
          />
          {v !== trip && (
            <div className="notice">
              {trip.demo
                ? "Showing demo results."
                : "Showing previous results."}{" "}
              Select Find routes to update.
            </div>
          )}
          {(message || plan.error) && (
            <div role="alert" className="notice">
              {message || plan.error?.message}
            </div>
          )}
        </div>
        {plan.data ? (
          <Results key={plan.data.id} plan={plan.data} trip={trip} />
        ) : (
          <main className="empty">
            <Navigation size={36} />
            {plan.isPending
              ? "Mapping your trip…"
              : "Review your trip details and retry."}
          </main>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <App />
  </QueryClientProvider>,
);
