import { z } from "zod";
import type { Fetcher } from "@/lib/http";
import type { ChatMessage } from "@/lib/prompt";
import { err, ok, type Result } from "@/lib/result";

/** Port: one chat completion, returned as the raw reply text. */
export interface LlmProvider {
  complete(messages: readonly ChatMessage[], seed: number): Promise<Result<string>>;
}

/** How long reasoning models may think; omitted for models that do not take it. */
export const REASONING_EFFORTS = ["low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export interface LlmSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
  reasoningEffort?: ReasoningEffort;
}

/**
 * Warm enough for a good lie, cool enough to stay on topic. The token cap leaves
 * room for reasoning models, whose thinking counts against it before the JSON.
 */
export const SAMPLING = { temperature: 0.9, max_tokens: 1500 } as const;

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().max(8000) }) })).min(1),
});

/**
 * Adapter for any OpenAI-compatible chat completions endpoint (Groq by
 * default). One deadline, set when the adapter is made, covers every call
 * through it (retries and the writer's second ask included); network errors
 * and 5xx get one retry, 429 does not. Errors never carry the key, the URL or the reply body.
 */
export function openAiCompatible(
  fetcher: Fetcher,
  { baseUrl, model, apiKey, reasoningEffort }: LlmSettings,
  timeoutMs = 8000,
): LlmProvider {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const signal = AbortSignal.timeout(timeoutMs);
  return {
    async complete(messages, seed) {
      let lastStatus = "network error";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetcher(endpoint, {
            method: "POST",
            headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
            body: JSON.stringify({
              model,
              messages,
              seed,
              response_format: { type: "json_object" },
              ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
              ...SAMPLING,
            }),
            signal,
            cache: "no-store",
          });
          if (res.status === 429) return err("rate_limited", "LLM provider is rate limiting");
          if (res.ok) {
            const parsed = replySchema.safeParse(await res.json());
            const first = parsed.success ? parsed.data.choices[0] : undefined;
            return first
              ? ok(first.message.content)
              : err("upstream", "LLM reply had an unexpected shape");
          }
          lastStatus = `HTTP ${String(res.status)}`;
          if (res.status < 500) break;
        } catch (e) {
          if (e instanceof Error && e.name === "TimeoutError") {
            return err("upstream", "LLM request failed (timeout)");
          }
          lastStatus = "network error";
        }
      }
      return err("upstream", `LLM request failed (${lastStatus})`);
    },
  };
}
