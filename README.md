# Excuse Generator

A phone-first web app: say what you are late or absent for, when, and who you
are telling. It hands back three excuse slips (Safe, Creative, Bold) built from
context: live weather, an estimated traffic level, your city, and nearby events
(live with a Ticketmaster key, otherwise demo events marked "Demo data" and never
used in the excuse text).

Hobby project on Vercel Hobby: no ads, no payments, no accounts.

## Run it

```sh
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run build && npm run test:e2e   # 360px phone smoke test (Playwright)
npm run lint && npm run typecheck
```

Requires Node 22 or newer.

## Environment

All variables are optional; see `.env.example`. Copy it to `.env.local`.

| Variable                                   | Without it                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | template excuses, marked "Offline mode"                                                |
| `LLM_REASONING_EFFORT`                     | the model's default effort (`low` keeps gpt-oss on Groq fast and inside the token cap) |
| `TICKETMASTER_API_KEY`                     | demo events, marked "Demo data"                                                        |
| `UPSTASH_REDIS_REST_URL`, `_TOKEN`         | rate limits kept in memory per instance (best effort, reset on cold start)             |

## Privacy

No accounts, no analytics, no cookies. The server never logs your reason or
place. Coordinates are rounded to about 1 km and never sent to the LLM; history
stays in your browser's localStorage. Traffic is always an estimate from the
clock and the weather, and is labelled as such.

## Limits

`/api/excuses` allows 6 requests a minute and 60 a day per visitor (the IP is
stored only as a salted hash). Past that, the app falls back to template slips
marked "Offline mode". A budget of 800 LLM calls a day is shared by all
visitors (across instances with Upstash, per instance without it); once it is
spent, everyone gets templates until midnight UTC. Each request answers within
13 s: the model gets at most 8 s of that, and templates step in if it runs late.

## Deploy

1. Import the repo in Vercel (Hobby). Every push to `main` deploys.
2. Add Upstash Redis from the Vercel Marketplace (free plan) and connect it to
   the project; it sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Optional: set the LLM variables (any OpenAI-compatible free tier, Groq is
   the suggested one) and `TICKETMASTER_API_KEY` in Project Settings,
   Environment Variables, then redeploy.

`npm run smoke:llm` asks the real model for slips (reads `.env.local`, about a
few minutes, uses about 40 calls of the free quota) and prints a table of the 20
fixtures in `tests/fixtures/smoke-contexts.ts`.
The deployed model is `openai/gpt-oss-120b` on Groq with `LLM_REASONING_EFFORT=low`
and prompt v3 (written to sound like a text message): 19 of the 20 smoke fixtures
passed the checker on 2026-11-29.

The footer credits Open-Meteo (CC BY 4.0, non-commercial), which this hobby
deployment respects: no ads, no payments.

## Licence

MIT, by Akrem Medimagh.
