import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8798";
// Start a real local Worker with an isolated D1 directory. Never reuse a
// listener, and do not accept an arbitrary target URL for these write tests.
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 35_000,
  expect: { timeout: 6000 },
  reporter: "list",
  use: {
    baseURL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    viewport: { width: 1280, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    url: baseURL,
    command:
      "node scripts/local-db.mjs --test && node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --local --config dist/server/wrangler.json --persist-to .wrangler/e2e --ip 127.0.0.1 --port 8798 --inspector-port 0",
    reuseExistingServer: false,
    timeout: 100_000,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
