# Memo

**Recommendation.** Ship Best (the policy router) with `block_step_up_after_tool_call` on. It starts on the cheap model and, after the first tool call, never steps up to the strong provider; the strong model is used only by `route_subtask`, which starts a fresh context. That is the one switch path the live test left open, and it avoids the HTTP 400 refusal we reproduced.

**What is measured.** Nothing on the held-out set: not measured (runs did not complete). The oracle stopped at environment build after 1800 s, and no A, B or Best trial folder exists. `RESULTS.md` therefore contains no pass rate, cost, token, latency or switch number.

**Where Best did worse than A.** not measured (runs did not complete). Nothing in this repo supports a comparison in either direction.

**Why keep Best anyway.** The published price gap is 6.0x input and 3.75x output (Gemini 4 Hydrogen vs Nemotron 3 Ultra; see `docs/MODEL_RECOMMENDATION.md`), and the live trace shows the cheap model doing the tool work with 6 calls and no strong-model tokens before the refused switch (`docs/evidence/step4-trace.jsonl`). That is a cost argument, not a pass-rate argument.

**Known cost of the guard.** A sensitive-path floor that needs the strong model cannot be enforced mid-run; the plugin records `floor_unsatisfiable` and stays cheap. This is gap 11 in `KNOWN_GAPS.md`.

**How to turn it off.**

- In a Pi session: `/route off` pins the strong model. The offline test prints `off -> google` (`docs/evidence/mock-test-output.txt`).
- Pinned strong run: set `ROUTER_OFF=1` and pass `-m google/gemini-4-hydrogen`; `scripts/run_config.ps1 -Config A` does this.
- Pinned cheap run: `scripts/run_config.ps1 -Config B`.
- Without the extension at all: do not pass `-e ./plugin/copperline-router.ts`; Pi then uses the single `-m` model.

**Trust level.** The router logic is covered by the offline test. The refusal path is only partly verified: the refusal itself is in the 19-line live trace, but the resume hook is code-only (`CLAIMS.md` claim 5).

**Failure that blocked the evaluation.** `runs/oracle-failed/2026-12-12__20-00-31/sigma67__ytmusicapi-909_interfac__HL9miPt/exception.txt` records `EnvironmentStartTimeoutError` after 1800 s during `docker compose build`. The five ids remain in `heldout_ids.txt`; `scripts/run_config.ps1` is ready to run them on a connection that can build the images.
