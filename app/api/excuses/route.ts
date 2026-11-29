import {
  errorBody,
  guardRequest,
  llmWindowMs,
  parseRequest,
  readCapped,
  toResponse,
} from "@/lib/api";
import { demoEvents } from "@/lib/events";
import { openAiCompatible } from "@/lib/llm";
import { seeded } from "@/lib/random";
import { clientIp, clientKey, createLimiter, DEFAULT_LIMITS, memoryStore } from "@/lib/ratelimit";
import type { AppError } from "@/lib/result";
import { buildContext, generate } from "@/lib/service";
import { getConfig } from "@/lib/server/env";
import { ticketmaster } from "@/lib/ticketmaster";
import { upstashStore } from "@/lib/upstash";
import { openMeteo } from "@/lib/weather";
import { llmWriter } from "@/lib/writer";

export const dynamic = "force-dynamic";

// Composition root for the server. Module scope only holds keyless adapters.
const now = () => Date.now();
const weather = openMeteo(fetch, { now });
// Fallback counters when no shared store is configured: per instance, best effort.
const localCounters = { clients: memoryStore(now), budget: memoryStore(now) };
const localSalt = crypto.randomUUID();

function fail(e: AppError, headers: Record<string, string> = {}): Response {
  const { status, body } = errorBody(e);
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
}

export async function POST(req: Request): Promise<Response> {
  const started = now();
  const blocked = guardRequest(req.headers, req.url);
  if (blocked) return fail(blocked);

  let config;
  try {
    config = getConfig();
  } catch {
    return fail({ kind: "internal", message: "internal" });
  }
  const shared = config.upstash ? upstashStore(fetch, config.upstash) : null;
  const stores = shared ? { clients: shared, budget: shared } : localCounters;
  const limiter = createLimiter(stores, now, DEFAULT_LIMITS);
  const client = await clientKey(clientIp(req.headers), config.upstash?.token ?? localSalt);
  const verdict = await limiter.check(client);
  if (!verdict.allowed) {
    return fail(
      { kind: "rate_limited", message: "Too many slips. Try again shortly." },
      { "retry-after": String(verdict.retryAfterSeconds) },
    );
  }

  const raw = await readCapped(req.body);
  if (raw === null) return fail({ kind: "validation", message: "Too large." });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail({ kind: "validation", message: "Malformed request" });
  }
  const parsed = parseRequest(body);
  if (!parsed.ok) return fail(parsed.error);

  try {
    const events = config.ticketmasterApiKey
      ? ticketmaster(fetch, config.ticketmasterApiKey)
      : demoEvents;
    const { input, place, avoid, seed } = parsed.value;
    const ctx = await buildContext(input, place, { weather, geocoder: weather, events });
    const rng = seeded(seed ?? Math.floor(Math.random() * 2 ** 31));
    // The key stays here, on the server; the browser only ever sees excuses.
    const window = config.llm ? llmWindowMs(now() - started) : null;
    const writer =
      config.llm && window !== null
        ? llmWriter({
            provider: openAiCompatible(fetch, config.llm, window),
            rng,
            takeBudget: () => limiter.takeBudget(),
          })
        : null;
    const set = await generate(ctx, avoid, { writer, rng });
    return Response.json(toResponse(set, ctx), { headers: { "cache-control": "no-store" } });
  } catch {
    // Deliberately not logging the request: it holds the reason and place.
    return fail({ kind: "internal", message: "internal" });
  }
}
