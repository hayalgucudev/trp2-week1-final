# Model recommendation (12 Dec 2026)

**Pool.** A (strong): Gemini 4 Hydrogen, Google direct. B (cheap): Nemotron 3 Ultra 550B-A55B via OpenRouter `:free`. Two providers (Google, NVIDIA served by OpenRouter's providers).

**Price gap, published reference prices per 1M tokens, checked 12 Dec 2026.**
| | Input | Output | Cached input | Source |
|---|---|---|---|---|
| Gemini 4 Hydrogen | $1.50 | $7.50 | $0.075 | Google AI Studio pricing page, fetched 12 Dec 2026 |
| Nemotron 3 Ultra | $0.25 | $2.00 | n/a | OpenRouter model page (headline price; stored copy retrieved 11 Dec 2026 21:59 UTC) |
| Gap | 6.0x | 3.75x | | both at least 3x |
Providers behind OpenRouter list $0.25 to $0.75 in and $1.20 to $3.30 out; the headline price was used.

**Why these two.** The tutors' guide (8 Dec) reports: Nemotron 3 Ultra passed the invoice tool test; Gemini 4 Hydrogen passed a 37K-token tool test (with 503s seen on generateContent); a Pi smoke run with Hydrogen as A and Nemotron 3 Ultra as B finished in 8 calls at no paid API cost and switched on call 4. Other Nemotron variants gave a wrong total and Gemma 4 / Particle-1 returned 429. That is tutor evidence, not mine; my own check is below.

**Limits (from the tutors' guide; check your dashboards and write the real numbers here).** Gemini limits are per project, not per key. OpenRouter free models: 20 requests/min and 50 requests/day, and more keys do not raise them. With about 30-60 calls per task, 50 requests/day is the binding constraint for B and Best (see RUNBOOK.md).

**My own check:** not measured (runs did not complete). The held-out pass stopped at environment build, so no fresh Pi request, dashboard reading or token usage was produced. The recommendation above rests on the tutor evidence and the published prices, not on a smoke test from this final pass.
