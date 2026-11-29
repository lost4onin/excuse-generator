import { describe, expect, it } from "vitest";
import type { Fetcher } from "@/lib/http";
import { openAiCompatible, SAMPLING } from "@/lib/llm";
import type { ChatMessage } from "@/lib/prompt";

const settings = {
  baseUrl: "https://api.example.test/openai/v1/",
  model: "some-model",
  apiKey: "s3cret",
};
const messages: ChatMessage[] = [
  { role: "system", content: "rules" },
  { role: "user", content: "context" },
];

function scripted(...responses: (() => Response)[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher: Fetcher = (url, init) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const next = responses[calls.length - 1];
    return next ? Promise.resolve(next()) : Promise.reject(new TypeError("fetch failed"));
  };
  return { fetcher, calls };
}

const reply = (content: string) => () =>
  Response.json({ choices: [{ message: { role: "assistant", content } }] });

describe("openAiCompatible", () => {
  it("posts the chat request in JSON mode and returns the reply text", async () => {
    const { fetcher, calls } = scripted(reply('{"excuses":[]}'));
    const r = await openAiCompatible(fetcher, settings).complete(messages, 42);
    expect(r).toEqual({ ok: true, value: '{"excuses":[]}' });
    expect(calls[0]?.url).toBe("https://api.example.test/openai/v1/chat/completions");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe("Bearer s3cret");
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({
      model: "some-model",
      messages,
      seed: 42,
      response_format: { type: "json_object" },
      ...SAMPLING,
    });
  });

  it("sends the reasoning effort only when one is set", async () => {
    const { fetcher, calls } = scripted(reply("{}"));
    await openAiCompatible(fetcher, { ...settings, reasoningEffort: "low" }).complete(messages, 1);
    expect(JSON.parse(calls[0]?.init?.body as string)).toMatchObject({ reasoning_effort: "low" });
  });

  it("retries once on a 5xx or network error, then gives up", async () => {
    const flaky = scripted(() => new Response("busy", { status: 503 }), reply("ok"));
    expect(await openAiCompatible(flaky.fetcher, settings).complete(messages, 1)).toEqual({
      ok: true,
      value: "ok",
    });
    const down = scripted();
    const r = await openAiCompatible(down.fetcher, settings).complete(messages, 1);
    expect(down.calls).toHaveLength(2);
    expect(r).toMatchObject({ ok: false, error: { kind: "upstream" } });
  });

  it("does not retry a 429 or a 4xx", async () => {
    const limited = scripted(() => new Response("slow down", { status: 429 }));
    const r = await openAiCompatible(limited.fetcher, settings).complete(messages, 1);
    expect(r).toMatchObject({ ok: false, error: { kind: "rate_limited" } });
    const missing = scripted(() => new Response("no such model", { status: 404 }), reply("x"));
    const r2 = await openAiCompatible(missing.fetcher, settings).complete(messages, 1);
    expect(missing.calls).toHaveLength(1);
    expect(r2).toMatchObject({ ok: false, error: { message: "LLM request failed (HTTP 404)" } });
  });

  it("rejects replies without a message", async () => {
    const { fetcher } = scripted(() => Response.json({ choices: [] }));
    const r = await openAiCompatible(fetcher, settings).complete(messages, 1);
    expect(r).toMatchObject({ ok: false, error: { message: /unexpected shape/ } });
  });

  it("stops at the deadline without retrying", async () => {
    let calls = 0;
    const hanging: Fetcher = (_url, init) => {
      calls++;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason as Error);
        });
      });
    };
    const r = await openAiCompatible(hanging, settings, 20).complete(messages, 1);
    expect(calls).toBe(1);
    expect(r).toMatchObject({ ok: false, error: { message: "LLM request failed (timeout)" } });
  });

  it("shares one deadline across calls, so a second ask cannot restart the clock", async () => {
    const honest: Fetcher = (_url, init) =>
      init?.signal?.aborted
        ? Promise.reject(init.signal.reason as Error)
        : Promise.resolve(reply("{}")());
    const provider = openAiCompatible(honest, settings, 20);
    expect((await provider.complete(messages, 1)).ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(await provider.complete(messages, 2)).toMatchObject({
      ok: false,
      error: { message: "LLM request failed (timeout)" },
    });
  });

  it("never puts the key in an error", async () => {
    const { fetcher } = scripted(() => new Response("s3cret is invalid", { status: 401 }));
    const r = await openAiCompatible(fetcher, settings).complete(messages, 1);
    expect(JSON.stringify(r)).not.toContain("s3cret");
  });
});
