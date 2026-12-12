# Runbook for the final (do in order; each step says what to send back to me)

Deadline Sat 12 Dec 20:00 UTC = 23:00 Addis. Never paste a key into chat.

## 0. Put the files in your repo (2 min)
Unzip `trp2-final-repo.zip` into your `trp2-week1` folder (merge). Keep your old `interim/` folder. Then:
`git status` must not list `.env`, `auth.json` or `sandbox/`.

## 1. Get the held-out ids (2 min)
Copy the ids the program team shared on Friday into `HELDOUT.md`, one per line, unchanged. Send me the number of ids and the dataset name Harbor should use.

## 2. Smoke-test both keys (10 min)
```
$env:GEMINI_API_KEY="..."      # typed in your own terminal only
$env:OPENROUTER_API_KEY="..."
powershell -File scripts/smoke_key.ps1 -Model google/gemini-4-hydrogen
powershell -File scripts/smoke_key.ps1 -Model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
```
Send me the printed lines (they contain no keys). If a model's id is not found, run `docker run --rm pi-box pi --list-models nemotron` and `... hydrogen` and send me the lines; I will fix `policy/policy.json` and `scripts/run_config.ps1`.

## 3. Check the real daily limits (5 min)
OpenRouter limits page: free models allow 50 requests per day. One Pi task makes dozens of calls, so B and Best will stop after about one to two tasks. A free tier stays $0 spend, but adding $10 of credit raises the free-model limit to 1000 per day on OpenRouter (credit is not consumed by `:free` calls; confirm on the limits page before paying). That is your decision; tell me what you chose. Gemini limits are per project: look at AI Studio's rate-limit page and send me the numbers.

## 4. Install and try the plugin once in Pi (15 min)
`docker run -it --rm -e GEMINI_API_KEY -e OPENROUTER_API_KEY -v "${PWD}:/work" -w /work pi-box pi -e ./plugin/copperline-router.ts --model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`
Ask it to do something small, run `/route`, then `/route off`. Send me what `/route` printed, and the first 20 lines of `.router/router-trace.jsonl`. If the plugin fails to load, send me the error: this is the first real contact with Pi and I expect small API fixes.

## 5. Harbor runs (the long part)
`pip install harbor==0.28.0`, then `powershell -File scripts/run_config.ps1 -Config A` and the same for B and Best. Run A first, then Best, then B. A task takes 10 to 30 minutes, so with N ids the three configs take about N x 3 x 20 minutes. Tell me N now, so we can decide if all three fit before 20:00 UTC.

## 6. Finish (I do this once you send results)
`python scripts/summarize.py HELDOUT.md` → send me the output; I write RESULTS.md, FAILURES.md (with the Brier score against PREDICTIONS.md), CLAIMS.md, MEMO.md from it. Copy Harbor outputs into `runs/` and the Best `router-trace.jsonl` files into `traces/`. Then:
```
# Run the secret-prefix scan from the task brief (Google and OpenRouter key prefixes). It must print nothing.
git add -A; git commit -m "Final submission"; git push
```
Submit the repo link and the commit hash (`git rev-parse HEAD`).
