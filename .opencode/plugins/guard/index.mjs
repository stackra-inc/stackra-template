/**
 * Stackra file contract:
 * Purpose: the OpenCode guard plugin. Every shell and edit call is put to .agents/hooks/guard.mjs, the script the
 *          Claude Code hook runs, so both assistants answer to one set of rules. OpenCode runs unattended (`--auto`
 *          approves any ask), so the guard is asked as unattended: an ask is a deny, and running registry code
 *          (`npx` and the like) is refused. A shell command is decided again with its real working folder just
 *          before it runs. The plugin fails closed: the guard runs in a child process with a hard time bound, and
 *          a guard that does not start, fails, answers past the bound or answers in a form it cannot read denies.
 * Boundary: changes only a call's effect and message, or a shell command (into one that prints the reason and exits
 *           126); runs `node .agents/hooks/guard.mjs --unattended` with the call on stdin and reads nothing else.
 *           Read, glob and grep calls are left to the permissions in opencode.jsonc.
 * Runtime: OpenCode v2 plugin (default export `{ id, setup }`, https://opencode.ai/v2/docs/build/plugins); node
 * Governing contract: Stackra ADR 0293 (the agent permission tiers); ADR 0066 (unattended OpenCode runs).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** The guard, beside the Claude Code settings that run it. */
export const GUARD = new URL("../../../.agents/hooks/guard.mjs", import.meta.url);

/** How long one decision may take before the call is denied. */
export const TIMEOUT_MS = 3000;

/** OpenCode's action to the guard's tool and the input key its resource goes in. */
const TOOLS = {
  shell: ["Bash", "command"],
  edit: ["Write", "file_path"],
};

/**
 * Runs the guard on one payload in a child process, killed at `timeoutMs`.
 * @param {unknown} payload
 * @param {{ guard?: string, timeoutMs?: number }} [options]
 * @returns {{ decision: string, reason?: string }}
 */
export function runGuard(payload, { guard = fileURLToPath(GUARD), timeoutMs = TIMEOUT_MS } = {}) {
  const r = spawnSync("node", [guard, "--unattended"], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: timeoutMs,
    killSignal: "SIGKILL",
  });
  const denied = (/** @type {string} */ why) => ({
    decision: "deny",
    reason: `Agent guard: ${why}, so the call is denied.`,
  });
  if (r.error?.code === "ETIMEDOUT" || r.signal)
    return denied(`the guard gave no answer within ${timeoutMs} ms`);
  if (r.error) return denied(`the guard did not start (${r.error.message})`);
  if (r.status !== 0)
    return denied(`the guard failed (exit ${r.status}: ${r.stderr.trim().slice(0, 200)})`);
  if (r.stdout.trim() === "") return { decision: "allow" };
  try {
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    if (typeof out?.permissionDecision !== "string") throw new Error("no decision");
    return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
  } catch {
    return denied("the guard's answer could not be read");
  }
}

/**
 * The guard's decision function: each call runs the guard, bounded.
 * @returns {Promise<(payload: unknown, options?: { unattended?: boolean }) => { decision: string, reason?: string }>}
 */
export async function loadDecide() {
  return (payload) => runGuard(payload);
}

/**
 * Why the guard refuses `action` on `resource` in `cwd`, or undefined when it allows it (or does not judge it).
 * @param {(payload: unknown, options?: { unattended?: boolean }) => { decision: string, reason?: string }} decide
 * @param {string} action OpenCode's action (`shell`, `edit`, …)
 * @param {string} resource the command or the file
 * @param {string} cwd
 * @returns {string | undefined}
 */
export function refusal(decide, action, resource, cwd) {
  const tool = TOOLS[/** @type {keyof typeof TOOLS} */ (action)];
  if (!tool) return undefined;
  try {
    const d = decide(
      { tool_name: tool[0], tool_input: { [tool[1]]: resource }, cwd },
      { unattended: true },
    );
    return d.decision === "allow" ? undefined : d.reason || "Agent guard: refused.";
  } catch (error) {
    return `Agent guard: the guard failed (${/** @type {Error} */ (error)?.message}), so the call is denied.`;
  }
}

export default {
  id: "stackra.guard",
  /** @param {any} ctx */
  async setup(ctx) {
    const root = ctx.location.directory;
    const decide = await loadDecide();
    // Before a prompt or an auto-approve can let a call through.
    await ctx.permission.hook("evaluate", (/** @type {any} */ e) => {
      for (const resource of e.resources) {
        const reason = refusal(decide, e.action, resource, root);
        if (reason) {
          e.effect = "deny";
          e.message = reason;
          return;
        }
      }
    });
    // Again with the command's real working folder.
    await ctx.shell.hook("create.before", (/** @type {any} */ e) => {
      const reason = refusal(decide, "shell", e.command, e.cwd || root);
      // Single quotes: the reason quotes the refused command, which must not run inside it.
      if (reason) e.command = `printf '%s\\n' '${reason.replaceAll("'", "'\\''")}' >&2; exit 126`;
    });
  },
};
