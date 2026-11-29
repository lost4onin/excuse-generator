import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { parseConfig } from "@/lib/config";
import { openAiCompatible } from "@/lib/llm";
import { seeded } from "@/lib/random";
import { llmWriter } from "@/lib/writer";
import { SMOKE_CONTEXTS } from "@/tests/fixtures/smoke-contexts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Free tiers count tokens per minute, and reasoning models spend plenty.
const PAUSE_MS = Number(process.env.SMOKE_PAUSE_MS ?? "5000");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Row {
  case: string;
  result: string;
  safeWords: number | "";
  creativeUses: string;
  ms: number;
}

it("writes three checked slips for every fixture with the real model", async () => {
  const config = parseConfig(process.env);
  if (!config.llm) throw new Error("Set LLM_BASE_URL, LLM_MODEL and LLM_API_KEY in .env.local");
  const llm = config.llm;
  const rows: Row[] = [];

  for (const [name, ctx] of Object.entries(SMOKE_CONTEXTS)) {
    // A fresh adapter per ask: each one carries its own deadline, as in the route.
    const write = () =>
      llmWriter({
        provider: openAiCompatible(fetch, llm, 20_000),
        rng: seeded(name.length * 7919),
        takeBudget: () => Promise.resolve(true),
      }).write(ctx, []);
    await pause(PAUSE_MS);
    const started = Date.now();
    let result = await write();
    if (!result.ok && result.error.kind === "rate_limited") {
      await pause(PAUSE_MS * 6);
      result = await write();
    }
    const ms = Date.now() - started;
    if (result.ok) {
      const [safe, creative] = result.value;
      rows.push({
        case: name,
        result: "ok (llm)",
        safeWords: safe.text.split(" ").length,
        creativeUses: creative.tag,
        ms,
      });
      console.log(`${name}\n${result.value.map((e) => `  ${e.tier}: ${e.text}`).join("\n")}`);
    } else {
      rows.push({
        case: name,
        result: `fallback: ${result.error.message}`,
        safeWords: "",
        creativeUses: "",
        ms,
      });
    }
  }
  console.table(rows);
  const passed = rows.filter((r) => r.result === "ok (llm)").length;
  console.log(`${String(passed)}/${String(rows.length)} passed the checker (target: all)`);
  expect(rows.filter((r) => /request failed/.test(r.result))).toEqual([]);
  expect(passed).toBe(rows.length);
});
