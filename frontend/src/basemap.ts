import type { StyleSpecification } from "maplibre-gl";

// Keep the style local so a map service outage cannot block the trip layers.
export const basemap: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    states: {
      type: "geojson",
      data: "/boundaries.geojson",
      attribution: "Natural Earth · US Census Bureau",
    },
    base: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
      attribution:
        '<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#f3f3ec" },
    },
    {
      id: "state-lines",
      type: "line",
      source: "states",
      maxzoom: 10,
      paint: {
        "line-color": "#adb8be",
        "line-width": 1.2,
        "line-dasharray": [4, 2],
      },
    },
    {
      id: "forest",
      type: "fill",
      source: "base",
      "source-layer": "landcover",
      filter: ["==", "class", "wood"],
      paint: { "fill-color": "#dae8d6", "fill-opacity": 0.7 },
    },
    {
      id: "cities",
      type: "fill",
      source: "base",
      "source-layer": "landuse",
      filter: ["==", "class", "residential"],
      paint: { "fill-color": "#e2e5e5" },
    },
    {
      id: "water",
      type: "fill",
      source: "base",
      "source-layer": "water",
      paint: { "fill-color": "#b9dce9" },
    },
    {
      id: "boundaries",
      type: "line",
      source: "base",
      "source-layer": "boundary",
      filter: ["<=", "admin_level", 4],
      paint: {
        "line-color": "#9398a0",
        "line-width": 1,
        "line-dasharray": [4, 2],
      },
    },
    {
      id: "local-roads",
      type: "line",
      source: "base",
      "source-layer": "transportation",
      minzoom: 9,
      paint: {
        "line-color": "#ffffff",
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 15, 4],
      },
    },
    {
      id: "roads",
      type: "line",
      source: "base",
      "source-layer": "transportation",
      filter: ["in", "class", "motorway", "trunk", "primary", "secondary"],
      paint: {
        "line-color": [
          "match",
          ["get", "class"],
          "motorway",
          "#dcb98d",
          "#c8c9c6",
        ],
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          5,
          0.5,
          9,
          1.2,
          15,
          6,
        ],
      },
    },
    {
      id: "places",
      type: "symbol",
      source: "base",
      "source-layer": "place",
      filter: ["in", "class", "city", "town", "village", "state", "country"],
      layout: {
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Regular"],
        "text-size": ["match", ["get", "class"], "city", 14, "state", 16, 12],
        "symbol-sort-key": ["coalesce", ["get", "rank"], 20],
        "text-padding": 8,
      },
      paint: {
        "text-color": "#4e636c",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.5,
      },
    },
  ],
};
