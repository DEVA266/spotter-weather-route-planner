import { colors, type Forecast } from "./core";

// Each adjacent pair occupies one equal-width interval on the displayed legend.
// Small precipitation amounts get more space than they would on a linear scale.
function scale(stops: number[], palette: string[]) {
  const rgb = palette.map((c) =>
    [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
  );
  return {
    stops,
    rgb,
    gradient: "linear-gradient(to right," + palette.join(",") + ")",
  };
}
export const ramps = [
  scale(
    [0, 5, 10, 15, 20, 25, 35],
    [
      "#b9e4ff",
      "#3376e5",
      "#00c7dc",
      "#37c88b",
      "#f7df42",
      "#ff8729",
      "#da2546",
    ],
  ),
  scale(
    [0, 0.01, 0.05, 0.1, 0.25, 0.5, 1],
    [
      "#f3fbff",
      "#97e6ff",
      "#38bdf8",
      "#2777ef",
      "#3840cb",
      "#7835c3",
      "#bc229a",
    ],
  ),
  scale(
    [0, 0.1, 0.25, 0.5, 1, 2, 3],
    [
      "#ffffff",
      "#d8f3ff",
      "#79d5fa",
      "#529bfa",
      "#465bd3",
      "#854bcd",
      "#54238d",
    ],
  ),
  null,
  scale(
    [-10, 0, 10, 20, 25, 30, 40],
    [
      "#4432c5",
      "#2779ff",
      "#24d2eb",
      "#55cf81",
      "#ffdf43",
      "#ff7f24",
      "#ce203b",
    ],
  ),
];
const riskRGB = scale([0, 1, 2, 3, 4], colors).rgb;
export function pixel(
  values: NonNullable<Forecast["frames"][number][number]>,
  mode: number,
) {
  const ramp = ramps[mode];
  if (!ramp) {
    const risk = values[3];
    const intensity = Math.max(
      values[0] / 25,
      values[1] / 0.1,
      values[2] / 0.5,
    );
    return [
      ...riskRGB[risk],
      risk === 0 ? 12 + 125 * intensity : 135 + risk * 23,
    ];
  }
  const v = values[mode];
  const precip = mode === 1 || mode === 2;
  if (v == null || (precip && v === 0)) return [0, 0, 0, 0];
  const { stops, rgb } = ramp;
  let i = 0;
  while (i < stops.length - 2 && v > stops[i + 1]) i++;
  const t = Math.max(
    0,
    Math.min(1, (v - stops[i]) / (stops[i + 1] - stops[i])),
  );
  const result = rgb[i].map((start, k) => start + (rgb[i + 1][k] - start) * t);
  return [...result, precip ? Math.min(215, 115 + 35 * (i + t)) : 185];
}

export function paint(
  canvas: HTMLCanvasElement,
  grid: Forecast,
  hour: number,
  mode: number,
) {
  canvas.width = grid.width;
  canvas.height = grid.height;
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.createImageData(grid.width, grid.height);
  grid.frames[hour].forEach((v, i) => {
    if (v) pixels.data.set(pixel(v, mode), grid.indices[i] * 4);
  });
  ctx.putImageData(pixels, 0, 0);
}
