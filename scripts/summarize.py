#!/usr/bin/env python3
"""Build RESULTS.md numbers from committed run files. Prints n/a (never a guess) when a file lacks a field.
Layout expected: runs/<A|B|Best>/<trial dir>/result.json and <trial dir>/agent/router-trace.jsonl
Usage: python scripts/summarize.py   (reads heldout_ids.txt)
"""
import json, re, sys, statistics as st
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
policy = json.loads((ROOT / "policy" / "policy.json").read_text())
heldout = [l.strip() for l in (ROOT / "heldout_ids.txt").read_text().splitlines() if l.strip()]
def price(tier): return policy["models"][tier]["reference_price_per_mtok"]
rows, per_task = [], []
for cfg in ["A", "B", "Best"]:
    base = ROOT / "runs" / cfg
    passed = 0; seen = set(); tot = dict(cin=0, uin=0, out=0); calls = []; wall = []; sw = 0; cost = 0.0; missing = []
    for rj in sorted(base.glob("*/result.json")):
        r = json.loads(rj.read_text()); name = str(r.get("task_name", rj.parent.name)).split("/")[-1]; seen.add(name)
        reward = ((r.get("verifier_result") or {}).get("rewards") or {}).get("reward")
        ok = reward is not None and float(reward) >= 1.0; passed += ok
        if r.get("started_at") and r.get("finished_at"):
            from datetime import datetime
            f = lambda x: datetime.fromisoformat(x.replace("Z", "+00:00")); wall.append((f(r["finished_at"]) - f(r["started_at"])).total_seconds())
        tr = rj.parent / "agent" / "router-trace.jsonl"; tcost = 0.0
        if not tr.exists(): missing.append(name); continue
        for line in tr.read_text().splitlines():
            j = json.loads(line)
            if j.get("kind") == "call":
                p = price(j["tier"]); tot["cin"] += j["cache_read"]; tot["uin"] += j["input_uncached"] + j["cache_write"]; tot["out"] += j["output"]
                tcost += j["reference_cost_usd"]; 
                if j.get("latency_ms") is not None: calls.append(j["latency_ms"] / 1000)
            if j.get("kind") == "decision" and j.get("level") == "call" and j.get("switched"): sw += 1
            if j.get("kind") == "decision" and j.get("level") == "subtask": tcost += j["reported_usage"]["reference_cost_usd"]
        cost += tcost; per_task.append((cfg, name, ok, round(tcost, 4)))
    absent = [t for t in heldout if t not in seen]
    if not any(base.glob("*/result.json")):
        nm = "not measured (runs did not complete)"
        rows.append((cfg, nm, nm, nm, nm, nm, nm, nm, nm, "no paid API calls were made", ",".join(absent) or "none", "none"))
        continue
    denom = tot["cin"] + tot["uin"]
    rows.append((cfg, f"{passed}/{len(heldout)}", f"${cost/passed:.4f}" if passed else "n/a (0 passed)", f"{tot['cin']:,} / {tot['uin']:,} / {tot['out']:,}",
                 f"{tot['cin']/denom:.1%}" if denom else "n/a", f"{st.median(calls):.1f}s" if calls else "n/a", f"{st.median(wall):.0f}s" if wall else "n/a", sw, f"${cost:.4f}", "no paid API calls were made", ",".join(absent) or "none", ",".join(missing) or "none"))
print("| Config | Passed | Ref. cost per passed task | Tokens: cached in / uncached in / out | Cache hit rate | Median call latency | Median wall-clock per task | Switches | Total ref. cost | Actual spend | Missing ids | Missing traces |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|")
for r in rows: print("| " + " | ".join(map(str, r)) + " |")
print("\nPer task (config, id, passed, reference cost USD):")
for t in per_task: print("-", *t)
print("\nReference cost = tokens the provider reported x published prices in policy/policy.json (checked", policy["prices_checked"] + "). Actual spend: no paid API calls were made (free tiers).")
