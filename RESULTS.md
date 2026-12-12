# Results

**Status: not measured (runs did not complete).** No held-out trial finished on this machine before the deadline, so no reward, token, cache, latency, switch or cost figure in this file is a measurement.

| Config | Held-out tasks passed | Reference cost per passed task | Median wall-clock per task | Switches | Actual spend |
|---|---|---|---|---|---|
| A (strong pinned) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | no paid API calls were made |
| B (cheap pinned) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | no paid API calls were made |
| Best (policy on) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | not measured (runs did not complete) | no paid API calls were made |

## Held-out set (fixed)

1. `nesquena__hermes-webui-330_interface`
2. `pyinfra-dev__pyinfra-1679_interface`
3. `copier-org__copier-2646`
4. `olofk__fusesoc-776_interface`
5. `sigma67__ytmusicapi-909_interface`

Each reference is `swe-rebench/<name>`; the names are listed one per line in `heldout_ids.txt` and were pasted from the tutors' message in `HELDOUT.md`.

## What actually ran

- `harbor run -t swe-rebench/nesquena__hermes-webui-330_interface -a nop --dry-run` resolved one trial and validated the configuration; nothing was executed.
- `harbor run -t swe-rebench/nesquena__hermes-webui-330_interface -a harbor.routed_pi:RoutedPi --dry-run` also resolved one trial, so the adapter import path works under Harbor.
- The oracle was started on `sigma67__ytmusicapi-909_interface` and stopped with `EnvironmentStartTimeoutError: Environment start timed out after 1800.0 seconds` while running `docker compose build`. Evidence: `runs/oracle-failed/2026-12-12__20-00-31/sigma67__ytmusicapi-909_interfac__HL9miPt/exception.txt` and the same job's `result.json`.
- A 50 MB base-image pull did not finish within a 180 s timed check on the same connection. No trial folder exists under `runs/A`, `runs/B` or `runs/Best`.

## Why the table has no numbers

`scripts/summarize.py` reads finished `result.json` and `router-trace.jsonl` files. There are none for A, B or Best, so it has nothing to measure. Its output over empty folders is an artifact of missing runs, not a pass rate, and is not quoted here as a result.

## What is ready for a working connection

- `scripts/run_config.ps1` reads `heldout_ids.txt`, runs one `-t swe-rebench/<id>` at a time, writes into `runs/<Config>/` immediately, passes `--ak max_turns=60`, and stops a config on a nonzero exit.
- `harbor/__init__.py` merges this repo's package with the installed Harbor package, so `harbor.routed_pi:RoutedPi` imports while `harbor.agents` still resolves.
- `policy/policy.json` keeps `block_step_up_after_tool_call` on and the whole-task ban after a refused switch.
- The offline router test passes (`test/mock.test.mjs`), including the cross-provider block, the `floor_unsatisfiable` record and `/route off` pinning the strong model.

## Evidence

- `runs/oracle-failed/` — the failed oracle job, kept as a result.
- `docs/evidence/step4-trace.jsonl` — the live refusal trace (19 lines).
- `docs/evidence/mock-test-output.txt` — the passing offline test output.
- `KNOWN_GAPS.md`, `FAILURES.md`, `CLAIMS.md`, `MEMO.md`, `docs/MODEL_RECOMMENDATION.md` — the honest account of what is and is not measured.
