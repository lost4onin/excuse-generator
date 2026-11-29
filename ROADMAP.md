# Roadmap

## Done

- [x] S0 baseline: licence, SECURITY.md, `.env.example`, typed config, CI, local git hooks (not committed)
- [x] S1 scaffold: Next.js App Router, TypeScript strict, ESLint, Prettier, Vitest
- [x] S2 domain types: Context, Excuse, Audience, Tier
- [x] S3 form: reason, chips, mode, time, audience, validation
- [x] S4 geolocation with manual city fallback
- [x] S5 weather client (Open-Meteo)
- [x] S6 traffic estimator, "Estimated, not live"
- [x] S7 events provider interface, demo provider, "Demo data"
- [x] S8 Ticketmaster provider (env key)
- [x] S9 template fallback engine
- [x] S10 excuse service with fallback wiring (API route already serves templates)
- [x] S11 design tokens and results UI
- [x] S12 copy and share
- [x] S13 local history and repeat warning
- [x] S14 LLM prompt builder
- [x] S15 output schema and content-rule checker
- [x] S18 rate limit and daily budget (Upstash or in-memory)
- [x] S20 phone polish, states, motion, focus
- [x] S21 docs, Playwright phone smoke, deploy notes
- [x] S16 LLM provider adapter (OpenAI-compatible, one shared deadline, one retry)
- [x] S17 API route: LLM call behind the daily budget, templates on any failure
- [x] S19 live smoke script (`npm run smoke:llm`) and prompt tuning
- [x] SZ security review (one fresh reviewer, 3 must-fix and 10 nits)
- [x] S22 reviewer pass fixes

## Next up

Nothing: the project is done. One-off: set `LLM_REASONING_EFFORT=low` in Vercel.
