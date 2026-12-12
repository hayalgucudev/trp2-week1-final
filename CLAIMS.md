# Claims

Each claim gives a confidence (my judgment, 0 to 1) and the file that supports it. "not measured (runs did not complete)" means no run file exists.

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 1 | Once the agent has made any tool call, the plugin refuses a step-up to a model on another provider and records `step_up_blocked_cross_provider` with the turn. | 0.95 | `plugin/copperline-router.ts`, `policy/policy.json` (`block_step_up_after_tool_call`), `test/mock.test.mjs`; passing output in `docs/evidence/mock-test-output.txt`. |
| 2 | When the sensitive-path floor needs the strong model and the switch is refused, the plugin records `floor_unsatisfiable` with the turn instead of rewriting the request. | 0.95 | `plugin/copperline-router.ts`; `test/mock.test.mjs`; `docs/evidence/mock-test-output.txt`. |
| 3 | `/route off` pins the strong model. | 0.95 | `plugin/copperline-router.ts`; `test/mock.test.mjs` prints `off -> google` in `docs/evidence/mock-test-output.txt`. |
| 4 | A mid-session switch from the cheap provider to Gemini is refused with HTTP 400 about a missing `thought_signature` in `functionCall` parts. | 0.99 | `docs/evidence/step4-trace.jsonl` (19 lines, `switch_refused` at `2026-12-12T13:51:54.293Z`). |
| 5 | After a refused switch the plugin asks Pi to resume once on the reverted model (`agent_before_settle`). | 0.5 | `plugin/copperline-router.ts` only. No test or live trace exercised a refusal followed by a resume, so this is not verified. |
| 6 | Harbor 0.28.0 imports the adapter and resolves a single held-out reference with `-t swe-rebench/<name>`. | 0.9 | Terminal dry runs during the final pass; no log file was kept. The adapter path is `harbor/routed_pi.py`, the package fix is `harbor/__init__.py`. |
| 7 | The oracle trial failed because environment provisioning timed out, not because the task reference failed to resolve. | 1.0 | `runs/oracle-failed/2026-12-12__20-00-31/sigma67__ytmusicapi-909_interfac__HL9miPt/exception.txt`; `result.json` shows one errored trial and no reward. |
| 8 | No held-out trial completed, so pass rate, cost, token use, latency and switch counts are unknown. | 1.0 | `runs/A`, `runs/B`, `runs/Best` do not exist; `runs/oracle-failed/` is the only run folder; `RESULTS.md`. |
| 9 | The held-out ids are exactly the five names in `heldout_ids.txt`, referenced as `swe-rebench/<name>`. | 1.0 | `HELDOUT.md`, `heldout_ids.txt`. |
| 10 | No paid API calls were made in the held-out runs. | 1.0 | No A, B or Best trial exists to call a model; `runs/oracle-failed/` stopped before the agent started. |
| 11 | The router logic is unit-tested offline, but not against real Pi in this final pass. | 0.9 | `test/mock.test.mjs` and `docs/evidence/mock-test-output.txt`; the only real-Pi trace is the earlier `docs/evidence/step4-trace.jsonl`. |

## Notes on the uncertain claims

- Claim 5 is deliberately below 0.6: the code path exists, but the live 19-line trace was recorded before the resume hook was added, and the offline test does not simulate a refused provider switch followed by `agent_before_settle`.
- Claim 6 rests on two dry runs in the final pass. The exact command and output were not written to a file, so treat it as observed but not reproducible from the repo alone.
