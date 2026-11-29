import { describe, expect, it } from "vitest";
import type { ExcuseContext } from "@/lib/domain";
import type { LlmProvider } from "@/lib/llm";
import { seeded } from "@/lib/random";
import { err, ok, type Result } from "@/lib/result";
import { llmWriter } from "@/lib/writer";

const ctx: ExcuseContext = {
  reason: "team meeting",
  mode: "late",
  minutesLate: 10,
  time: "2026-11-25T13:00",
  localHour: 13,
  weekday: 3,
  audience: "boss",
};

const valid = JSON.stringify({
  excuses: [
    { tier: "safe", text: "Running ten minutes behind, starting now." },
    { tier: "creative", text: "My laptop chose this exact moment to install updates." },
    { tier: "bold", text: "I locked myself out and had to climb back in a window." },
  ],
});

/** Replies in order; records the seeds it was asked with. */
function scripted(...replies: Result<string>[]) {
  const seeds: number[] = [];
  const provider: LlmProvider = {
    complete: (_messages, seed) => {
      seeds.push(seed);
      return Promise.resolve(replies[seeds.length - 1] ?? err("upstream", "no more replies"));
    },
  };
  return { provider, seeds };
}

function budget(units: number) {
  let left = units;
  return () => Promise.resolve(left-- > 0);
}

const write = (provider: LlmProvider, takeBudget = budget(10)) =>
  llmWriter({ provider, rng: seeded(7), takeBudget }).write(ctx, []);

describe("llmWriter", () => {
  it("returns three checked excuses in tier order", async () => {
    const r = await write(scripted(ok(valid)).provider);
    expect(r.ok && r.value.map((e) => e.tier)).toEqual(["safe", "creative", "bold"]);
  });

  it("asks once more, with a new seed, when the reply is not JSON", async () => {
    const { provider, seeds } = scripted(ok("Sure! Here are three excuses:"), ok(valid));
    expect((await write(provider)).ok).toBe(true);
    expect(seeds).toHaveLength(2);
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it("gives up after two wrong shapes", async () => {
    const oneTier = JSON.stringify({
      excuses: [{ tier: "safe", text: "Late, sorry, on my way." }],
    });
    const { provider, seeds } = scripted(ok(oneTier), ok("{}"), ok(valid));
    expect((await write(provider)).ok).toBe(false);
    expect(seeds).toHaveLength(2);
  });

  it("asks once more after a rule violation and keeps only the clean reply", async () => {
    const sick = valid.replace("Running ten minutes behind", "I have the flu");
    const { provider, seeds } = scripted(ok(sick), ok(valid));
    const r = await write(provider);
    expect(r.ok && r.value[0].text).toBe("Running ten minutes behind, starting now.");
    expect(seeds).toHaveLength(2);
  });

  it("gives up after two rule violations", async () => {
    const sick = valid.replace("Running ten minutes behind", "I have the flu");
    const { provider, seeds } = scripted(ok(sick), ok(sick), ok(valid));
    expect(await write(provider)).toMatchObject({ ok: false, failure: "forbidden" });
    expect(seeds).toHaveLength(2);
  });

  it("passes provider failures straight through", async () => {
    const r = await write(scripted(err("rate_limited", "429")).provider);
    expect(r).toMatchObject({ ok: false, error: { kind: "rate_limited" } });
  });

  it("spends one budget unit per call and stops when the budget is gone", async () => {
    const spent = scripted(ok(valid));
    expect(await write(spent.provider, budget(0))).toMatchObject({
      ok: false,
      error: { kind: "rate_limited" },
    });
    expect(spent.seeds).toHaveLength(0);
    const lastUnit = scripted(ok("not json"), ok(valid));
    expect((await write(lastUnit.provider, budget(1))).ok).toBe(false);
    expect(lastUnit.seeds).toHaveLength(1);
  });
});
