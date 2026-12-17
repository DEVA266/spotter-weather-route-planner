import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:8001",
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      executablePath: process.env.BROWSER_PATH,
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
  webServer: {
    command:
      "../.venv/bin/python ../backend/manage.py runserver 127.0.0.1:8001 --noreload",
    url: "http://127.0.0.1:8001/api/health/",
    reuseExistingServer: true,
  },
});
