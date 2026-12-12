// Copperline router: a Pi plugin. Single file on purpose (the Harbor adapter inlines it).
// Written for @earendil-works/pi-coding-agent 1.8.0. Every API name below comes from docs/extensions.md of that version.
import * as fs from "node:fs";
import * as path from "node:path";
import { Type } from "@sinclair/typebox";

const INLINE_POLICY: any = /*__POLICY_JSON__*/ null;
const LOG_DIR = process.env.ROUTER_LOG_DIR || (fs.existsSync("/logs/agent") ? "/logs/agent" : path.join(process.cwd(), ".router"));
const TRACE = path.join(LOG_DIR, "router-trace.jsonl");
function loadPolicy(): any {
  if (INLINE_POLICY) return INLINE_POLICY;
  const p = process.env.ROUTER_POLICY_PATH || path.join(process.cwd(), "policy", "policy.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}
const POLICY = loadPolicy();
const TIER = { cheap: 0, strong: 1 } as const;
type Tier = keyof typeof TIER;
const other = (t: Tier): Tier => (t === "cheap" ? "strong" : "cheap");

// ---------- engines: one interface, swappable, no policy inside ----------
interface Features { turn: number; consecutiveToolErrors: number; maxSameFileEdits: number; noProgressTurns: number; cleanTurns: number; prefixTokens: number; idleSec: number; currentTier: Tier; sensitiveTouched: boolean; }
interface Advice { tier: Tier; confidence: number; reason: string; }
interface Engine { name: string; advise(f: Features, ctx: any): Promise<Advice>; }

const R = POLICY.rules;
const rulesEngine: Engine = { // no LLM
  name: "rules",
  async advise(f) {
    const up = (f.consecutiveToolErrors >= R.step_up.consecutive_tool_errors ? 1 : 0) + (f.maxSameFileEdits >= R.step_up.same_file_edits ? 1 : 0) + (f.noProgressTurns >= R.step_up.no_progress_turns ? 1 : 0);
    if (up >= R.step_up.min_signals) return { tier: "strong", confidence: Math.min(1, 0.5 + 0.25 * up), reason: `${up} stuck signal(s)` };
    if (f.currentTier === "strong" && f.cleanTurns >= R.step_down.clean_turns) return { tier: "cheap", confidence: 0.7, reason: `${f.cleanTurns} clean turns` };
    return { tier: f.currentTier, confidence: 0.6, reason: "no signal" };
  },
};
const llmEngine: Engine = { // small hosted model, sees ONLY numeric session features, never the task text (injection defence)
  name: "llm",
  async advise(f, ctx) {
    const m = pickModel(ctx, POLICY.engine_llm_model_tier);
    const fallback = await rulesEngine.advise(f, ctx);
    if (!m) return { ...fallback, reason: "llm engine: model unavailable, rules answer" };
    try {
      const prompt = `Session features as JSON: ${JSON.stringify(f)}\nAnswer ONLY JSON {"tier":"cheap"|"strong","confidence":0-1,"reason":"..."}. Choose strong only if the agent looks stuck.`;
      const res = await ctx.modelRegistry.complete(m, { systemPrompt: "You advise a model router.", messages: [{ role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }] }, {});
      const txt = (res.content || []).map((c: any) => c.text || "").join("");
      const j = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
      if (j.tier !== "cheap" && j.tier !== "strong") throw new Error("bad tier");
      return { tier: j.tier, confidence: Math.max(0, Math.min(1, Number(j.confidence) || 0)), reason: String(j.reason || "").slice(0, 120) };
    } catch (e: any) { return { ...fallback, reason: "llm engine failed: " + String(e?.message || e).slice(0, 80) + "; rules answer" }; }
  },
};
const ENGINES: Record<string, Engine> = { rules: rulesEngine, llm: llmEngine };

// ---------- state ----------
const S: any = { on: process.env.ROUTER_OFF !== "1", turn: 0, tier: null as Tier | null, lastCallEnd: 0, lastPrefix: 0, cold: true, consecErr: 0, cleanTurns: 0, noProgress: 0, edits: {} as Record<string, number>, sensitive: false, switches: 0, lastSwitchTurn: -99, banUntil: -1, switchBanned: false, pendingResume: false, lastSwitchForFloor: false, anyToolCall: false, consec503: 0, pending: null as any, recent: [] as any[], totals: {} as any, subtask: { calls: 0, cost: 0 }, prevModelBeforeSwitch: null as any, t0: Date.now() };
const engine = () => ENGINES[process.env.ROUTER_ENGINE || POLICY.engine] || rulesEngine;

function log(rec: any) { try { fs.mkdirSync(LOG_DIR, { recursive: true }); fs.appendFileSync(TRACE, JSON.stringify({ ts: new Date().toISOString(), policy_version: POLICY.version, ...rec }) + "\n"); } catch {} }
function modelOf(t: Tier) { return POLICY.models[t]; }
function pickModel(ctx: any, t: Tier) { const m = modelOf(t); return ctx.modelRegistry.find(m.provider, m.id); }
function tierOfModel(model: any): Tier | null { for (const t of ["cheap", "strong"] as Tier[]) { const m = modelOf(t); if (model && model.provider === m.provider && model.id === m.id) return t; } return null; }
function refCost(t: Tier, u: any) { const p = modelOf(t).reference_price_per_mtok; return ((u.input || 0) * p.input + (u.output || 0) * p.output + (u.cacheRead || 0) * p.cache_read + (u.cacheWrite || 0) * p.cache_write) / 1e6; }
function totalRef() { return Object.entries(S.totals).reduce((a: number, [t, u]: any) => a + refCost(t as Tier, u), 0); }

// ---------- switch pricing: next call if we stay vs if we switch ----------
function estimate(from: Tier, to: Tier, prefix: number, idleSec: number) {
  const pf = modelOf(from).reference_price_per_mtok, pt = modelOf(to).reference_price_per_mtok;
  const lifetime = modelOf(from).cache_lifetime_sec;
  const warm = !S.cold && lifetime > 0 && idleSec < lifetime;
  const stay = prefix * (warm ? pf.cache_read : pf.input) / 1e6;
  const sw = prefix * pt.cache_write / 1e6; // new model has no cache of ours: prefix is written at the cache-write price
  return { prefix_tokens: prefix, cache_warm: warm, idle_sec: Math.round(idleSec), stay_usd: stay, switch_usd: sw, ratio: stay > 0 ? sw / stay : null };
}

// ---------- policy: the only place that decides ----------
function decide(advice: Advice, f: Features) {
  const cur = f.currentTier; let target: Tier = cur; let rule = "stay_default"; let floor = false;
  if (!S.on) return { target: cur, rule: "router_off", floor };
  if (advice.confidence >= R.step_up.min_confidence) {
    if (advice.tier === "strong" && cur === "cheap") { target = "strong"; rule = "step_up"; }
    else if (advice.tier === "cheap" && cur === "strong" && R.step_down.clean_turns <= f.cleanTurns && !(R.step_down.applies_when_no_sensitive_files && f.sensitiveTouched)) { target = "cheap"; rule = "step_down"; }
  }
  if (POLICY.cost_ceiling_usd_per_task > 0 && totalRef() >= POLICY.cost_ceiling_usd_per_task && target === "strong") { target = "cheap"; rule = "cost_ceiling"; }
  // FLOOR: applied after the engine's answer, in code. Nothing the engine says can go below it.
  if (f.sensitiveTouched && TIER[target] < TIER[POLICY.sensitive_min_tier as Tier]) { target = POLICY.sensitive_min_tier; rule = "floor_sensitive_path"; floor = true; }
  return { target, rule, floor };
}

async function switchTo(pi: any, ctx: any, t: Tier) { const m = pickModel(ctx, t); if (!m) return false; try { return (await pi.setModel(m)) !== false; } catch { return false; } }

export default function (pi: any) {
  pi.on("session_start", async (_e: any, ctx: any) => { S.tier = tierOfModel(ctx.model) || S.tier; S.cold = true; log({ kind: "session_start", model: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null, engine: engine().name, router_on: S.on }); });

  pi.on("tool_result", async (e: any) => {
    S.anyToolCall = true; // Gemini requires a thought_signature on every functionCall; a switch into it after another provider's tool call returns 400
    const text = (e.content || []).map((c: any) => c.text || "").join("");
    const failed = !!e.isError || (e.toolName === "bash" && /(\bFAILED\b|Traceback \(most recent|\bAssertionError\b|exit code [1-9]|\d+ failed)/.test(text));
    if (failed) { S.consecErr++; S.cleanTurns = 0; } else { S.consecErr = 0; }
    const p = e.input?.path || e.input?.file_path;
    if ((e.toolName === "edit" || e.toolName === "write") && p) { S.edits[p] = (S.edits[p] || 0) + 1; S.madeProgress = true; }
    const touched = [p, e.input?.command].filter(Boolean).join(" ");
    if (touched && POLICY.sensitive_paths.some((s: string) => touched.includes(s)) && (e.toolName === "edit" || e.toolName === "write" || e.toolName === "read")) S.sensitive = true;
  });

  pi.on("session_before_compact", async () => { S.cold = true; log({ kind: "compaction", note: "treated as cache reset" }); });
  pi.on("after_provider_response", async (e: any) => {
    if (e.status === 503) S.consec503++; else if (e.status < 400) S.consec503 = 0;
    if (e.status >= 400) log({ kind: "provider_error", status: e.status, model_tier: S.tier });
  });

  // usage of the call that FOLLOWED a decision is attached to that decision's record
  pi.on("message_start", async (e: any) => { if (e.message?.role === "assistant") S.callStart = Date.now(); });
  pi.on("message_end", async (e: any, ctx: any) => {
    const m = e.message; if (!m || m.role !== "assistant") return;
    const latencyMs = S.callStart ? Date.now() - S.callStart : null;
    const t = tierOfModel({ provider: m.provider, id: m.model }) || S.tier || "cheap";
    const u = m.usage || {};
    const bucket = (S.totals[t] ||= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 });
    if (m.stopReason !== "error") { bucket.input += u.input || 0; bucket.output += u.output || 0; bucket.cacheRead += u.cacheRead || 0; bucket.cacheWrite += u.cacheWrite || 0; bucket.calls++; S.lastCallEnd = Date.now(); S.cold = false; S.lastPrefix = (u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0); }
    log({ kind: "call", turn: S.turn, model: `${m.provider}/${m.model}`, tier: t, latency_ms: latencyMs, stop_reason: m.stopReason, input_uncached: u.input || 0, cache_read: u.cacheRead || 0, cache_write: u.cacheWrite || 0, output: u.output || 0, reference_cost_usd: refCost(t, u), actual_cost_usd: 0 });
    if (S.pending) { S.pending.reported_usage = { model: `${m.provider}/${m.model}`, input_uncached: u.input, cache_read: u.cacheRead, cache_write: u.cacheWrite, output: u.output, stop_reason: m.stopReason, reference_cost_usd: refCost(t, u), actual_cost_usd: 0 }; log(S.pending); S.pending = null; }
    if (m.stopReason === "error" && S.lastSwitchTurn === S.turn && S.prevModelBeforeSwitch) { // the provider refused the switch (e.g. Gemini 400 missing thought_signature)
      const back = S.prevModelBeforeSwitch; S.prevModelBeforeSwitch = null; S.tier = tierOfModel(back) || S.tier;
      S.banUntil = S.turn + R.no_switch.ban_turns_after_refused_switch; S.switchBanned = true; S.pendingResume = true;
      try { await pi.setModel(back); } catch {}
      log({ kind: "switch_refused", error: String(m.errorMessage || "").slice(0, 300), reverted_to: `${back.provider}/${back.id}`, banned_for_rest_of_task: true });
      if (S.lastSwitchForFloor) log({ kind: "floor_unsatisfiable", turn: S.turn, reason: "floor_switch_refused" });
      S.lastSwitchForFloor = false;
    }
  });

  pi.on("turn_end", async (e: any, ctx: any) => {
    if (e.outcome && e.outcome !== "completed") return; // never count a failed turn (Experiment 2, run A)
    S.turn++; if (S.consecErr === 0) S.cleanTurns++; S.noProgress = S.madeProgress ? 0 : S.noProgress + 1; S.madeProgress = false;
    const cur: Tier = tierOfModel(ctx.model) || S.tier || "cheap"; S.tier = cur;
    const idleSec = S.lastCallEnd ? (Date.now() - S.lastCallEnd) / 1000 : 1e9;
    const prefix = S.lastPrefix || ctx.getContextUsage?.()?.tokens || 0;
    const f: Features = { turn: S.turn, consecutiveToolErrors: S.consecErr, maxSameFileEdits: Math.max(0, ...Object.values(S.edits) as number[]), noProgressTurns: S.noProgress, cleanTurns: S.cleanTurns, prefixTokens: prefix, idleSec: Math.round(idleSec), currentTier: cur, sensitiveTouched: S.sensitive };
    const advice = await engine().advise(f, ctx);
    let d = decide(advice, f); let est = estimate(cur, d.target, prefix, idleSec); let executed = false; let rule = d.rule; let target = d.target;
    if (target !== cur) {
      const forced = d.floor || (rule === "step_up" && f.consecutiveToolErrors >= 2 * R.step_up.consecutive_tool_errors);
      if (S.switchBanned) { if (d.floor) log({ kind: "floor_unsatisfiable", turn: S.turn, reason: "switch_banned_after_refusal" }); target = cur; rule = "no_switch_banned_after_refusal"; }
      else if (R.no_switch.block_step_up_after_tool_call && target === "strong" && S.anyToolCall && modelOf(target).provider !== modelOf(cur).provider) { log({ kind: "step_up_blocked_cross_provider", turn: S.turn, from: `${modelOf(cur).provider}/${modelOf(cur).id}`, to: `${modelOf(target).provider}/${modelOf(target).id}`, reason: "tool_call_in_history" }); if (d.floor) log({ kind: "floor_unsatisfiable", turn: S.turn, reason: "no_step_up_after_tool_call" }); target = cur; rule = "no_switch_after_tool_call"; }
      else if (S.turn < S.banUntil) { target = cur; rule = "no_switch_ban_after_refusal"; }
      else if (S.switches >= R.no_switch.max_switches_per_task) { target = cur; rule = "no_switch_max_switches"; }
      else if (S.turn - S.lastSwitchTurn < R.no_switch.min_turns_between_switches && !d.floor) { target = cur; rule = "no_switch_too_soon"; }
      else if (est.ratio !== null && est.ratio > R.no_switch.max_switch_penalty_ratio && (est.switch_usd - est.stay_usd) > R.no_switch.min_extra_usd_to_block && !(forced && R.no_switch.forced_overrides_penalty)) { target = cur; rule = "no_switch_cache_penalty"; }
    }
    S.lastSwitchForFloor = false;
    if (target !== cur) { S.prevModelBeforeSwitch = ctx.model; S.lastSwitchForFloor = d.floor; executed = await switchTo(pi, ctx, target); if (executed) { S.switches++; S.lastSwitchTurn = S.turn + 0; S.tier = target; S.cold = true; } else { rule += "+setModel_failed"; target = cur; S.lastSwitchForFloor = false; } }
    const rec = { kind: "decision", level: "call", turn: S.turn, engine: engine().name, engine_input: f, engine_output: advice, policy_rule: rule, floor_applied: d.floor, from: `${modelOf(cur).provider}/${modelOf(cur).id}`, to: `${modelOf(target).provider}/${modelOf(target).id}`, switched: executed, estimate: est, reported_usage: null, outcome: null };
    S.recent.push(rec); if (S.recent.length > 20) S.recent.shift();
    S.pending = rec;
  });

  pi.on("agent_before_settle", async (e: any) => {
    if (!S.pendingResume) return;
    S.pendingResume = false; // resume at most once per refusal; the whole-task switch ban stops a second refusal
    log({ kind: "resume_after_refusal", turn: S.turn, resumed_on: S.tier });
    return { entries: [...(e.entries || []), { type: "custom_message", customType: "copperline_resume", content: "The switch to the strong model was refused by the provider. Continue the same task from exactly where you stopped, using the current model. Do not restart the task and do not ask the user anything.", display: false }], continue: true };
  });

  pi.on("agent_end", async () => {
    const lines = Object.entries(S.totals).map(([t, u]: any) => `${t}: ${u.calls} calls, uncached in ${u.input}, cache read ${u.cacheRead}, out ${u.output}, ref $${refCost(t as Tier, u).toFixed(4)}`);
    const tr = (S.totals.strong ? 1 : 0);
    const staysA = Object.values(S.totals).reduce((a: number, u: any) => a + refCost("strong", { input: u.input + u.cacheWrite, output: u.output, cacheRead: u.cacheRead, cacheWrite: 0 }), 0);
    const receipt = { kind: "receipt", wall_sec: Math.round((Date.now() - S.t0) / 1000), switches: S.switches, per_model: S.totals, reference_cost_usd: totalRef(), actual_spend_usd: 0, ESTIMATE_cost_if_pinned_to_A_usd: staysA, estimate_note: "ESTIMATE: same tokens priced at A's rates, assuming A's cache would behave like the tokens reported here", subtask: S.subtask };
    if (S.pending) { log(S.pending); S.pending = null; }
    log(receipt); void lines; void tr;
  });

  // ----- level 2: sub-task in a FRESH context with a written spec (the only place this plugin assembles context) -----
  pi.registerTool({
    name: "route_subtask", label: "Route sub-task",
    description: "Hand a self-contained sub-task (summarise files, explain a failure, draft a small patch as text) to a cheaper model with a fresh context. You must write a complete spec; the child sees nothing else.",
    parameters: Type.Object({ title: Type.String(), spec: Type.String({ description: "Goal, constraints, what the parent already knows, expected output format" }), files: Type.Optional(Type.Array(Type.String())) }),
    async execute(_id: string, params: any, _sig: any, _upd: any, ctx: any) {
      const files = (params.files || []).slice(0, 5);
      const sensitive = [params.spec, ...files].join(" ");
      const tier: Tier = POLICY.sensitive_paths.some((s: string) => sensitive.includes(s)) ? POLICY.sensitive_min_tier : "cheap"; // same floor as level 1
      let body = `TASK: ${params.title}\n\nSPEC:\n${params.spec}\n`;
      for (const fp of files) { try { body += `\n--- FILE ${fp} ---\n${fs.readFileSync(path.resolve(ctx.cwd, fp), "utf8").slice(0, 40000)}\n`; } catch { body += `\n--- FILE ${fp} (unreadable) ---\n`; } }
      const m = pickModel(ctx, tier); if (!m) return { content: [{ type: "text", text: "sub-task model unavailable" }], details: {} };
      try {
        const res = await ctx.modelRegistry.complete(m, { systemPrompt: "You are a focused sub-agent. Use only the spec and files given. Answer concisely.", messages: [{ role: "user", content: [{ type: "text", text: body }], timestamp: Date.now() }] }, {});
        const u = res.usage || {}; const c = refCost(tier, u); S.subtask.calls++; S.subtask.cost += c;
        log({ kind: "decision", level: "subtask", title: params.title, policy_rule: tier === "cheap" ? "subtask_default_cheap" : "floor_sensitive_path", to: `${m.provider}/${m.id}`, context_sent_chars: body.length, context_note: "fresh context: spec + named files only; parent history NOT sent", reported_usage: { input_uncached: u.input, cache_read: u.cacheRead, cache_write: u.cacheWrite, output: u.output, reference_cost_usd: c, actual_cost_usd: 0 }, outcome: null });
        return { content: [{ type: "text", text: (res.content || []).map((x: any) => x.text || "").join("") }], details: { tier, usage: u } };
      } catch (e: any) { log({ kind: "subtask_error", error: String(e?.message || e).slice(0, 200) }); return { content: [{ type: "text", text: "sub-task failed: " + String(e?.message || e) }], details: {} }; }
    },
  });

  // ----- engineer controls -----
  pi.registerCommand("route", {
    description: "Explain the latest routing decisions. '/route off' pins Pi to one model; '/route on' re-enables.",
    handler: async (args: string, ctx: any) => {
      const a = (args || "").trim();
      if (a === "off") { S.on = false; const ok = await switchTo(pi, ctx, POLICY.pinned_model_for_off_switch); S.tier = POLICY.pinned_model_for_off_switch; log({ kind: "router_off", pinned: modelOf(S.tier).id, ok }); ctx.ui.notify(`Routing OFF. Pinned to ${modelOf(S.tier).provider}/${modelOf(S.tier).id}.`, "info"); return; }
      if (a === "on") { S.on = true; log({ kind: "router_on" }); ctx.ui.notify("Routing ON.", "info"); return; }
      const last = S.recent.slice(-5); if (!last.length) { ctx.ui.notify(`Routing is ${S.on ? "on" : "off"}. No decisions yet.`, "info"); return; }
      const say = last.map((r: any) => `Turn ${r.turn}: ${r.switched ? "SWITCHED to" : "stayed on"} ${r.to} because of rule "${r.policy_rule}" (engine ${r.engine} said ${r.engine_output.tier}, ${r.engine_output.reason}). Next call if we stay: $${r.estimate.stay_usd.toFixed(5)}; if we switch: $${r.estimate.switch_usd.toFixed(5)}; cache ${r.estimate.cache_warm ? "warm" : "cold"}.`);
      ctx.ui.notify(`Routing is ${S.on ? "on" : "off"}. Policy v${POLICY.version}.\n` + say.join("\n"), "info");
    },
  });
}
