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
 * write. When the checker rejects a reply (bad JSON or a broken rule) it asks
 * once more with a new seed; a second rejection is a failure, so the caller
 * falls back to templates. Nothing unchecked ever leaves here.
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
        if (checked.ok) return checked;
        last = checked;
      }
      return last;
    },
  };
}
