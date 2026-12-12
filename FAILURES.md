# Failures

Held-out outcomes are **not measured (runs did not complete)**. This file separates the two failures that were actually observed from the failure modes that were never exercised.

## F1 — observed, not predicted: Harbor environment start timeout

- **When:** 12 Dec 2026, oracle trial on `sigma67__ytmusicapi-909_interface`.
- **What:** `harbor.trial.errors.EnvironmentStartTimeoutError: Environment start timed out after 1800.0 seconds`, raised while `docker compose build` was still running.
- **Evidence:** `runs/oracle-failed/2026-12-12__20-00-31/sigma67__ytmusicapi-909_interfac__HL9miPt/exception.txt` (line 58) and `runs/oracle-failed/2026-12-12__20-00-31/result.json` (`exception_stats`).
- **Related observation:** a 50 MB base-image pull did not finish in a 180 s timed check on the same connection. The task files themselves resolved; this is environment provisioning, not task lookup.
- **Prediction status:** this scenario is not in `PREDICTIONS.md`, so it is not part of the Brier score.

## F2 — observed, predicted as scenario 3: mid-session cross-provider switch refused

- **When:** 12 Dec 2026, live plugin test in `pi-box` (step 4).
- **What:** HTTP 400 `Function call is missing a thought_signature in functionCall parts`. The plugin reverted to `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` and logged `switch_refused`; the task continued on the cheap model.
- **Evidence:** `docs/evidence/step4-trace.jsonl` (19 lines; `switch_refused` at `2026-12-12T13:51:54.293Z`).
- **Prediction:** scenario 3 in `PREDICTIONS.md`, probability 0.45, outcome 1.
- **Brier contribution:** (0.45 - 1)^2 = **0.3025**.

## Not observed

- Scenario 1 (a switch on a warm cache costs several times more): not measured (runs did not complete).
- Scenario 2 (a provider 5xx error leads to a cold-cache change or retry): not measured (runs did not complete).
- Scenario 4 (a compaction resets the cache and the estimator misjudges it): not measured (runs did not complete).

A full Brier score needs an outcome for every prediction. With three of four outcomes unobserved, only the partial value over the one observed prediction is reported: **0.3025**. This is not a full score and must not be quoted as one.

## Task outcomes

| Held-out id | A | B | Best |
|---|---|---|---|
| `nesquena__hermes-webui-330_interface` | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) |
| `pyinfra-dev__pyinfra-1679_interface` | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) |
| `copier-org__copier-2646` | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) |
| `olofk__fusesoc-776_interface` | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) |
| `sigma67__ytmusicapi-909_interface` | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) |
