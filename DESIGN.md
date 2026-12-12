# Design (Pi 1.8.0, Harbor 0.28.0)

**Files.** `plugin/copperline-router.ts` (one file), `policy/policy.json` (rules as data), `harbor/routed_pi.py` (loads the plugin into Harbor's Pi agent).

## Engines and the shared interface
`interface Engine { name; advise(features, ctx) -> {tier: "cheap"|"strong", confidence 0-1, reason} }`. Two engines: `rules` (no LLM: counts failing commands, repeated edits to one file, turns with no edit, clean turns) and `llm` (asks the cheap model for JSON; it sees only the numeric features, never the task text, so injected text cannot steer it; if it fails, the rules answer is used). Select with `ROUTER_ENGINE`. The policy function `decide()` never mentions an engine name, so swapping needs no policy change. The engine's answer is advice: `decide()` applies the confidence gate, step-up/step-down, cost ceiling, then the **floor in code** (`TIER[target] < TIER[floor]` is checked after the engine answer), then the no-switch rules. Best is configured with the `rules` engine.

## Levels of routing
1. **Between LLM calls.** At each `turn_end` the plugin builds features, asks the engine, applies the policy, prices the switch, and calls `pi.setModel`. The next call receives Pi's normal context unchanged (the plugin never rewrites the request).
2. **Sub-task.** Tool `route_subtask` sends a *fresh* context to a model: only the parent's written spec plus up to 5 named files (40,000 characters each). The parent's history is not sent. Same floor applies (a spec or file naming `payments/` goes to the strong model). Its cost is the child's tokens only, logged as a `subtask` record.

## Switch-cost model
For the next call, with prefix P tokens: `stay = P x (cache_read price if the cache is warm else input price)`; `switch = P x (new model's cache_write price)`. Warm = idle seconds since the last call < the model's cache lifetime and no compaction since. Prices come from `policy.json` (published rates, checked 12 Dec 2026). The estimate is logged before the switch; the reported cached/uncached tokens of the following call are logged in the same record (`reported_usage`) so estimate and reality can be compared. Known weakness: Gemini implicit-cache lifetime is not documented; 300 s is my observation from Experiment 1 (between 3 and 9 minutes), and Nemotron on OpenRouter free is treated as having no cache.

## What a switch loses
- The new model cannot read the old model's cache: the whole prefix is billed at the new model's uncached/cache-write price on the next call (measured 8 Dec: 27,389 cached tokens read on a stay, 0 on a switch).
- Another model's thinking blocks are dropped by Pi after a switch.
- A provider may refuse the history: a Gemini model returned 400 "missing thought_signature" when the history held a tool call made by another model (Experiment 2; live test 12 Dec 2026, evidence `docs/evidence/step4-trace.jsonl`). **Best therefore stays on the cheap model for the whole task**: once the agent has made any tool call, `block_step_up_after_tool_call` refuses any step-up to a model on a different provider and logs `step_up_blocked_cross_provider` with the turn (plus `floor_unsatisfiable` if the sensitive-path floor needed strong). The only strong-model use is `route_subtask`, which sends a fresh context. The plugin never rewrites the provider request and never patches thought signatures. As a safety net, if a switch is somehow refused, the plugin reverts, logs `switch_refused` with `banned_for_rest_of_task: true`, and resumes once (`resume_after_refusal`).

## Compaction
Compaction rewrites the history, so the next request shares no prefix with the cached one. On `session_before_compact` the plugin marks the cache cold and logs a `compaction` record; the next switch is then priced with `stay = input price`, i.e. cheap to switch.

## Does a model change take effect at the next LLM call?
Tested 8 Dec 2026 (Experiment 2, `TRP2 Week 1 Notes.md` section 13): after `pi.setModel()` at the end of turn 2 the next request's payload already named the new model (about 12 ms later). Pi's own retry after an error also used the newly set model. Not yet re-tested with the Nemotron/Gemini pair: see KNOWN_GAPS.md.
