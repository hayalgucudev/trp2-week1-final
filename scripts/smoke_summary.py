#!/usr/bin/env python3
"""Read a Pi --mode json smoke run and print the facts the tutors ask for (no keys are printed)."""
import json, sys
path, model = sys.argv[1], sys.argv[2]
usages, tools, errors = [], 0, []
for line in open(path, encoding="utf-8", errors="ignore"):
    try: j = json.loads(line)
    except Exception: continue
    m = j.get("message") or {}
    if j.get("type") == "message_end" and m.get("role") == "assistant":
        u = m.get("usage") or {}
        if m.get("stopReason") == "error": errors.append(str(m.get("errorMessage"))[:200])
        else: usages.append(u)
    if j.get("type") == "tool_execution_end": tools += 1
first = usages[0] if usages else {}
fp = (first.get("input", 0) + first.get("cacheRead", 0) + first.get("cacheWrite", 0))
print(f"Model {model}: {len(usages)} successful call(s), {tools} tool call(s) finished, errors: {errors or 'none'}")
print(f"First request size reported by provider: {fp} tokens (input {first.get('input')}, cacheRead {first.get('cacheRead')}, output {first.get('output')})")
print("Usage reported:", "yes" if first else "NO")
print("PASS" if usages and tools >= 1 and not errors and fp >= 20000 else "NOT A CLEAN PASS: read the lines above before choosing this model")
