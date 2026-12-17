import { test, expect } from "@playwright/test";

test("compare routes, inspect ETA risk, explore offline frames and replan", async ({
  page,
}) => {
  page.setDefaultTimeout(6500);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A denied basemap must never prevent planning or checkpoint inspection.
  await page.route("https://tiles.openfreemap.org/**", (r) =>
    r.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" } }),
  );
  page.on("request", (r) => {
    if (r.url().includes("tile.openstreetmap.org/"))
      errors.push("Blocked raster host still requested");
  });
  let apiCalls = 0;
  page.on("request", (req) => {
    if (req.url().includes("/api/")) apiCalls++;
  });
  await page.goto("/");
  const cards = page.locator(".card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("Recommended");
  await expect(page.locator(".mapTag")).toHaveCount(5);
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.locator(".mapTag.start").click();
  await page.getByLabel("Next checkpoint").click();
  await expect(page.locator(".inspect")).toContainText("Mile 25");
  await page.getByLabel("Close checkpoint").click();
  await page.getByLabel("Weather layer").selectOption("1");
  const slider = page.getByLabel("Forecast hour");
  await expect(slider).toHaveValue("0");
  await expect(page.getByLabel("Forecast location")).toHaveValue("1");
  const before = await page.locator(".readings").innerText();
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  await expect(page.locator(".readings")).not.toHaveText(before);
  const calls = apiCalls;
  await page.getByText("+48h").click();
  await expect(slider).toHaveValue("48");
  await page.getByRole("button", { name: "Play forecast" }).click();
  await expect(slider).not.toHaveValue("48");
  await page.getByRole("button", { name: "Pause" }).click();
  expect(apiCalls).toBe(calls);
  await page.getByLabel("Load weight").fill("40001");
  await page.getByRole("button", { name: "10", exact: true }).click();
  await page.getByRole("button", { name: "Find routes" }).click();
  await page.locator(".mapTag.start").click();
  await page.getByLabel("Next checkpoint").click();
  await expect(page.locator(".inspect")).toContainText("Mile 10");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".timeline")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});

test("edit the demo directly and choose locations with keyboard and touch", async ({
  browser,
}) => {
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await page.route("**/api/health/", (r) =>
    r.fulfill({ json: { live: true } }),
  );
  await page.route("**/api/search/**", (r) =>
    r.fulfill({
      json: [
        { name: "Dallas, TX", xy: [-96.8, 32.78] },
        { name: "Austin, TX", xy: [-97.74, 30.27] },
      ],
    }),
  );
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.goto("http://127.0.0.1:8001/");
  const origin = page.getByRole("combobox", { name: "Origin", exact: true });
  const dest = page.getByRole("combobox", { name: "Destination", exact: true });
  await expect(origin).toBeEditable();
  await origin.fill("Dal");
  await page.getByRole("option", { name: "Dallas, TX" }).tap();
  await expect(origin).toHaveValue("Dallas, TX");
  await dest.fill("Aus");
  await page.getByRole("option", { name: "Austin, TX" }).waitFor();
  await dest.press("ArrowDown");
  await dest.press("Enter");
  await expect(dest).toHaveValue("Austin, TX");
  await page.getByLabel("Swap stops").tap();
  await expect(dest).toHaveValue("Dallas, TX");
  await page.getByLabel("Clear origin").tap();
  await expect(origin).toHaveValue("");
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  await page.close();
});

test("weather gradients vary within Low risk without changing risk colors", async () => {
  const { pixel } = await import("../src/heat");
  const cool: [number, number, number, number, number] = [2, 0, 0, 0, 18];
  const warm: [number, number, number, number, number] = [10, 0.02, 0.1, 0, 29];
  for (const layer of [0, 1, 2, 4])
    expect(pixel(cool, layer)).not.toEqual(pixel(warm, layer));
  expect(pixel(cool, 3).slice(0, 3)).toEqual(pixel(warm, 3).slice(0, 3));
  expect(pixel(cool, 1)[3]).toBe(0);
  expect(pixel(cool, 2)[3]).toBe(0);
  expect(pixel([0, 0, 0, 0, null], 4)[3]).toBe(0);
  expect(pixel([3, 0, 0, 0, 20], 0)[0]).not.toEqual(
    pixel([4, 0, 0, 0, 20], 0)[0],
  );
});
