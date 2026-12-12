# One real harness request per key, before committing to a model. Run from the repo root (needs the pi-box image and a sandbox folder).
param([Parameter(Mandatory=$true)][string]$Model)   # e.g. google/gemini-4-hydrogen or openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
New-Item -ItemType Directory -Force sandbox | Out-Null
$name = ($Model -replace '[^A-Za-z0-9]', '_')
"def add(a, b):`n    return a + b`n" | Set-Content -Encoding ascii sandbox/smoke_target.py
$prompt = "Use the bash tool to run: python3 -c 'print(21*2)'  Then reply with only the number."
docker run --rm -e GEMINI_API_KEY=$env:GEMINI_API_KEY -e OPENROUTER_API_KEY=$env:OPENROUTER_API_KEY -v "${PWD}/sandbox:/work" -w /work pi-box pi -p --mode json --no-session --model $Model $prompt | Set-Content -Encoding utf8 "sandbox/smoke_$name.jsonl"
python scripts/smoke_summary.py "sandbox/smoke_$name.jsonl" $Model
