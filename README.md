# Copperline router: a model-routing plugin for Pi

Built for the 10 Academy TRP2 Week 1 challenge "The Routed Harness". Pi **@earendil-works/pi-coding-agent 1.8.0**, **Harbor 0.28.0**, agent adapter `harbor.routed_pi:RoutedPi` (a subclass of Harbor's built-in `pi` agent, in `harbor/routed_pi.py`).

## Install the plugin into the pinned Pi
```
npm install -g @earendil-works/pi-coding-agent@1.8.0
pi -e ./plugin/copperline-router.ts --model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
```
(For auto-discovery copy the file to `~/.pi/agent/extensions/`. Run Pi in a container: it has no permission prompts.)

## Run a configuration through Harbor on a list of ids
```
pip install harbor==0.28.0
powershell -File scripts/run_config.ps1 -Config Best      # or A, or B; reads ids from heldout_ids.txt
python scripts/summarize.py
```
Keys are read from your own environment (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`), passed with `--ae`; nothing is stored in this repo (`.gitignore` blocks `.env`, `auth.json`, `sandbox/`).

## Files
POLICY.md and `policy/policy.json` (rules) · DESIGN.md · HELDOUT.md · `runs/` · `traces/` · RESULTS.md · FAILURES.md · CLAIMS.md · KNOWN_GAPS.md · MEMO.md · `docs/` (model recommendation, architecture).

## Credit
No third-party router code was forked. I read the Pi docs and the `jev-router.ts` and `subagent` examples shipped with Pi 1.8.0 for API usage. Everything in `plugin/`, `policy/`, `harbor/` and `scripts/` is mine (written with an AI assistant and reviewed by me). Harbor's `Pi` class is subclassed, not copied.

## Offline test
`node test/mock.test.mjs` drives the plugin with a fake Pi (logic only; it is not a real Pi run).
