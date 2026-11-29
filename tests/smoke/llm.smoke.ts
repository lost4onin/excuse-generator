import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { parseConfig } from "@/lib/config";
import type { ExcuseContext } from "@/lib/domain";
import { openAiCompatible } from "@/lib/llm";
import { seeded } from "@/lib/random";
import { llmWriter } from "@/lib/writer";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Free tiers count tokens per minute, and reasoning models spend plenty.
const PAUSE_MS = Number(process.env.SMOKE_PAUSE_MS ?? "5000");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const base = { time: "2026-11-25T08:30", localHour: 8, weekday: 3 } as const;
const dry = {
  quality: "live",
  temperatureC: 14,
  precipitationProbability: 5,
  code: 1,
  description: "mainly clear",
  isRaining: false,
} as const;
const wet = {
  ...dry,
  precipitationProbability: 90,
  code: 63,
  description: "rain",
  isRaining: true,
};

const cases: Record<string, ExcuseContext> = {
  "boss, dry, light traffic": {
    ...base,
    reason: "standup meeting",
    mode: "late",
    minutesLate: 15,
    audience: "boss",
    place: { city: "Tunis" },
    weather: dry,
    traffic: { quality: "estimated", level: "light", rushHour: false, reason: "quiet roads" },
  },
  "teacher, rain, rush hour": {
    ...base,
    reason: "physics lecture",
    mode: "late",
    minutesLate: 10,
    audience: "teacher",
    place: { city: "Sfax" },
    weather: wet,
    traffic: { quality: "estimated", level: "heavy", rushHour: true, reason: "morning rush hour" },
  },
  "friend hosting, no events": {
    ...base,
    time: "2026-11-28T20:00",
    localHour: 20,
    weekday: 6,
    reason: "Sam's birthday dinner",
    mode: "absent",
    audience: "friend",
    weather: dry,
  },
  "date, live event": {
    ...base,
    time: "2026-11-27T19:30",
    localHour: 19,
    weekday: 5,
    reason: "dinner at 8",
    mode: "late",
    minutesLate: 25,
    audience: "date",
    place: { city: "Tunis" },
    weather: dry,
    traffic: { quality: "estimated", level: "moderate", rushHour: false, reason: "evening" },
    events: {
      quality: "live",
      events: [{ name: "Derby Night", venue: "the main stadium", startsAt: "2026-11-27T19:00" }],
    },
  },
  "family, bare": {
    ...base,
    reason: "Sunday lunch at grandma's",
    mode: "absent",
    audience: "family",
  },
};

it("writes three checked slips with the real model", async () => {
  const config = parseConfig(process.env);
  if (!config.llm) throw new Error("Set LLM_BASE_URL, LLM_MODEL and LLM_API_KEY in .env.local");
  const rounds = Number(process.env.SMOKE_ROUNDS ?? "2");
  const tally = new Map<string, number>();
  let passed = 0;
  let total = 0;

  for (const [name, ctx] of Object.entries(cases)) {
    for (let round = 0; round < rounds; round++) {
      // A fresh adapter per ask: each one carries its own deadline, as in the route.
      const llm = config.llm;
      const write = () =>
        llmWriter({
          provider: openAiCompatible(fetch, llm, 20_000),
          rng: seeded(round * 7919 + name.length),
          takeBudget: () => Promise.resolve(true),
        }).write(ctx, []);
      await pause(PAUSE_MS);
      let result = await write();
      if (!result.ok && result.error.kind === "rate_limited") {
        await pause(PAUSE_MS * 6);
        result = await write();
      }
      total++;
      if (result.ok) {
        passed++;
        console.log(
          `PASS ${name}\n${result.value.map((e) => `  ${e.tier}: ${e.text}`).join("\n")}`,
        );
      } else {
        expect(result.error.kind, `${name}: ${result.error.message}`).toBe("upstream");
        expect(result.error.message).not.toMatch(/request failed/);
        tally.set(result.error.message, (tally.get(result.error.message) ?? 0) + 1);
        console.log(`FAIL ${name}: ${result.error.message}`);
      }
    }
  }
  console.log(`\n${String(passed)}/${String(total)} passed the checker`, Object.fromEntries(tally));
  expect(passed / total).toBeGreaterThanOrEqual(0.5);
});
