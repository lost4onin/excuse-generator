import { defineConfig, devices } from "@playwright/test";

const port = 3100;

// `next start` reads .env.local, but never overrides variables already set. A blank
// value counts as unset in our config, so the smoke stays offline and costs no quota.
const offline = Object.fromEntries(
  [
    "LLM_BASE_URL",
    "LLM_MODEL",
    "LLM_API_KEY",
    "LLM_REASONING_EFFORT",
    "TICKETMASTER_API_KEY",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "KV_REST_API_URL",
    "KV_REST_API_TOKEN",
  ].map((name) => [name, " "]),
);

// Runs against the production build (`npm run build` first).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${String(port)}`,
    ...devices["Pixel 7"],
    viewport: { width: 360, height: 780 },
  },
  webServer: {
    command: `npm run start -- -p ${String(port)}`,
    port,
    env: offline,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
