"""Harbor agent adapter: Harbor's built-in Pi agent + the Copperline router plugin.
Harbor's Pi adapter only loads an extension through its max-turns hook, so this subclass
returns the router plugin (policy inlined) from that hook. Pi 1.8.0, harbor 0.28.0.
Use:  harbor run ... --agent harbor.routed_pi:RoutedPi --ak max_turns=60
Env:  ROUTER_POLICY_FILE (default policy/policy.json), ROUTER_OFF=1 for pinned A/B runs (logging only),
      ROUTER_ENGINE=rules|llm.  Pass env to the container with --ae KEY=VALUE.
"""
import json, os
from pathlib import Path
from harbor.agents.installed.pi import Pi

ROOT = Path(__file__).resolve().parent.parent

class RoutedPi(Pi):
    @staticmethod
    def _build_max_turns_extension(max_turns: int) -> str:
        policy = json.loads(Path(os.environ.get("ROUTER_POLICY_FILE", ROOT / "policy" / "policy.json")).read_text())
        src = (ROOT / "plugin" / "copperline-router.ts").read_text()
        src = src.replace("/*__POLICY_JSON__*/ null", json.dumps(policy))
        src = src.replace("export default function (pi: any) {", "function routerMain(pi: any) {", 1)
        return src + f"""
export default function (pi: any) {{
  routerMain(pi);
  const maxTurns = {max_turns}; let completed = 0;
  pi.on("before_agent_start", (event: any) => ({{ systemPrompt: `${{event.systemPrompt}}\\n\\nYou have a hard budget of ${{maxTurns}} model turns. Complete the task and provide your final answer within that budget.` }}));
  pi.on("turn_end", (_e: any, ctx: any) => {{ completed += 1; if (completed >= maxTurns) ctx.abort(); }});
}}
"""
