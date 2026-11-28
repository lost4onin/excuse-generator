import { checkOutput } from "@/lib/checker";
import type { Excuse } from "@/lib/domain";
import type { LlmProvider } from "@/lib/llm";
import { buildPrompt } from "@/lib/prompt";
import type { Rng } from "@/lib/random";
import { err, type Result } from "@/lib/result";
import type { ExcuseWriter } from "@/lib/service";

export interface LlmWriterDeps {
  provider: LlmProvider;
  rng: Rng;
  /** Takes one unit of the shared daily budget; false once it is spent. */
  takeBudget: () => Promise<boolean>;
}

/**
 * The LLM as an excuse writer. Spends budget only when actually asked to
 * write, asks again once (new seed) when the reply is not the agreed JSON, and
 * treats any rule violation as a failure so the caller falls back to templates.
 */
export function llmWriter({ provider, rng, takeBudget }: LlmWriterDeps): ExcuseWriter {
  return {
    async write(ctx, avoid) {
      const messages = buildPrompt(ctx, avoid);
      let last: Result<[Excuse, Excuse, Excuse]> = err("upstream", "LLM was not asked");
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!(await takeBudget())) return err("rate_limited", "Daily LLM budget is spent");
        const reply = await provider.complete(messages, Math.floor(rng() * 2 ** 31));
        if (!reply.ok) return reply;
        const checked = checkOutput(reply.value, ctx);
        if (checked.failure !== "invalid_json" && checked.failure !== "schema") return checked;
        last = checked;
      }
      return last;
    },
  };
}
