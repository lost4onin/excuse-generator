import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Live checks against the real LLM. Never part of `npm test` or CI.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    include: ["tests/smoke/**/*.smoke.ts"],
    environment: "node",
    testTimeout: 600_000,
    // The tally is the point of the run, so print it even when it passes.
    silent: false,
  },
});
