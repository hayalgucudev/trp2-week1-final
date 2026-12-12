# Copperline routing policy, version 1.0.0

This is the rule book. The code reads `policy/policy.json`; every rule below has code behind it in `plugin/copperline-router.ts` (function `decide`, the `turn_end` handler and `estimate`). An engine only gives advice. This file decides.

**Models allowed (two, from two providers).**
- Cheap: NVIDIA Nemotron 3 Ultra through OpenRouter (`:free`). Reference price $0.25 in / $2.00 out per 1M tokens, checked 12 Dec 2026.
- Strong: Google Gemini 4 Hydrogen, direct. Reference price $1.50 in / $7.50 out per 1M tokens, $0.075 cached input, checked 12 Dec 2026.
- Price gap: 6.0x on input and 3.75x on output. Both are 3x or more.
- Actual spend is $0 (free tiers). Cost in every report is reference cost: tokens the provider reported times these published prices.

**Start.** Every task starts on the cheap model.

**Minimum tier for sensitive work (the floor).** If the agent reads, edits or writes a path containing `payments/`, `auth/`, `billing/` or `secrets`, the strong model is the minimum for the rest of the task. The floor is applied in code after the engine answers. Nothing in the task text and no engine answer can go below it. It also applies to sub-tasks.

**Step up (cheap to strong).** When the engine advises strong with confidence 0.5 or more. The rules engine advises strong when at least one stuck signal is present: two failing commands in a row, the same file edited three times, or six turns with no edit. In this setup the cross-provider guard below blocks any step-up after the first tool call, so Best stays on the cheap model in practice.

**Step down (strong to cheap).** After four clean turns in a row (no failing command), unless a sensitive path was touched.

**Do not switch.**
- If switching would cost more than 3x staying for the next call AND the extra cost is above $0.05, unless the floor requires it or the agent has failed four times in a row. Cost uses the prefix size, whether the cache is still warm, and the cache-write price.
- Fewer than 3 turns since the last switch (floor excepted).
- More than 6 switches in one task.
- For the rest of the task after a provider refused a switch. On the first refused switch the plugin reverts to the previous model, logs `switch_refused` with `banned_for_rest_of_task: true`, resumes the task once on the reverted model (logged as `resume_after_refusal`), and never tries to switch again in that task. `policy/policy.json` stores this as `ban_turns_after_refused_switch: 100000`, i.e. permanent in practice. This is a safety net; with the cross-provider guard below it should not trigger.
- Into a model on a different provider once the agent has made any tool call in the session (`block_step_up_after_tool_call`, on by default). In this setup that means **Best stays on the cheap model for the whole task**; the only strong-model use is `route_subtask`, which sends a fresh context. The plugin logs `step_up_blocked_cross_provider` with the turn, and `floor_unsatisfiable` if the sensitive-path floor needed strong.

**Floor in this setup (known gap).** The floor is enforced by switching to the strong model. That target is on a different provider, so once the agent has made a tool call the floor cannot be enforced mid-task; the plugin logs `floor_unsatisfiable` with the turn number and stays on the cheap model. `route_subtask` still enforces the floor because it sends a fresh context. The plugin never rewrites the provider request and never patches thought signatures. The live test on 12 Dec 2026 sent a mid-task switch to Google and Google refused it with HTTP 400 (`Function call is missing a thought_signature in functionCall parts`); the 19-line trace is `docs/evidence/step4-trace.jsonl`.

**Cost ceiling.** $2.00 reference cost per task. Above it the router stops stepping up (the floor still wins).

**Latency target.** 60 seconds per call. The router logs the latency of every call; it does not yet act on it (see KNOWN_GAPS.md).

**Compaction.** Pi compaction is treated as a cache reset: the cache is marked cold, so a switch right after a compaction is priced as cheap.

**Provider errors.** A 429 is logged and Pi's own retry handles it. Two 503s in a row or one 413 is logged (the provider fallback is documented in DESIGN.md).

**Off switch.** `/route off` pins Pi to the strong model and stops all switching. `/route on` re-enables. Setting `ROUTER_OFF=1` starts a session with routing off.
