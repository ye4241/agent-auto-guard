import { fileURLToPath } from "node:url";
import { collectText, isAgentEnabled, resolveEffectiveConfig, type AgentKind } from "../core/index.ts";
import {
  parseAgentFlag,
  parseEventFlag,
  readStdin,
  runPostToolGuard,
  runPreInvocationSweep,
  runPreToolGuard,
} from "./runner.ts";

interface UniversalHookInput {
  session_id?: string;
  conversation_id?: string;
  cwd?: string;
  transcript_path?: string;
  hook_event_name?: string;
  prompt?: string;
  user_prompt?: string;
  tool_name?: string;
  tool_input?: unknown;
  tool_response?: unknown;
  tool_result?: unknown;
  tool_output?: unknown;
  command?: string;
  mcp_server_name?: string;
  agent_message?: string;
  turn_id?: string;
  model?: string;
  timestamp?: string;
}

const CURSOR_PERMISSION_EVENTS = new Set(["beforeShellExecution", "beforeMCPExecution", "preToolUse"]);
const PROMPT_EVENTS = new Set(["UserPromptSubmit", "userPromptSubmitted", "BeforeAgent", "beforeSubmitPrompt"]);

function detectAgent(
  input: UniversalHookInput,
  event?: string,
  explicit?: AgentKind,
  env: Record<string, string | undefined> = process.env,
): AgentKind {
  if (explicit) return explicit;
  if (event === "BeforeTool" || event === "AfterTool" || event === "BeforeAgent") return "gemini";
  if (event && /^[a-z]/.test(event)) return "cursor";
  if (typeof input.timestamp === "string" && typeof input.turn_id !== "string") return "copilot";
  if (typeof input.turn_id === "string" && typeof input.model === "string") return "codex";
  if (env.DSH_HOME || env.DSH_SESSION_ID) return "dsh";
  return "claude";
}

function parseMaybe(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

export async function handleClaudeHook(
  input: UniversalHookInput,
  opts: {
    event?: string;
    agent?: AgentKind;
    env?: Record<string, string | undefined>;
    dataDir?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<Record<string, unknown> | null> {
  const config = resolveEffectiveConfig({ env: opts.env, dataDir: opts.dataDir });
  const event = opts.event ?? input.hook_event_name;
  const agent = detectAgent(input, event, opts.agent, opts.env);
  if (!isAgentEnabled(config, agent)) return null;
  const sessionId = input.session_id ?? input.conversation_id ?? `${agent}-default`;
  const cwd = input.cwd ?? process.cwd();

  if (event && PROMPT_EVENTS.has(event)) {
    const prompt = input.prompt ?? input.user_prompt;
    const { note } = await runPreInvocationSweep(
      { agent, sessionId, cwd, lastUserInput: prompt },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (event === "beforeSubmitPrompt") return { continue: true };
    if (!note) return null;
    return {
      systemMessage: note,
      hookSpecificOutput: { hookEventName: event, additionalContext: note },
    };
  }

  // Gemini CLI
  if (event === "BeforeTool") {
    const { assessment } = await runPreToolGuard(
      {
        agent: "gemini",
        sessionId,
        cwd,
        tool: input.tool_name ?? "unknown",
        toolInput: input.tool_input,
        transcriptPath: input.transcript_path,
      },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (assessment.level === "allow") return null;
    if (assessment.level === "deny") return { decision: "deny", reason: assessment.message };
    return { systemMessage: assessment.message };
  }
  if (event === "AfterTool") {
    const text = collectText(input.tool_response);
    if (!text) return null;
    const res = await runPostToolGuard(
      { agent: "gemini", sessionId, cwd, tool: input.tool_name ?? "unknown", toolInput: input.tool_input, text },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (!res?.flagged) return null;
    return { systemMessage: res.message, hookSpecificOutput: { hookEventName: event, additionalContext: res.message } };
  }

  // Cursor
  if (event && CURSOR_PERMISSION_EVENTS.has(event)) {
    const tool =
      event === "beforeShellExecution"
        ? "Shell"
        : event === "beforeMCPExecution"
          ? `mcp__${input.mcp_server_name ?? "mcp"}__${input.tool_name ?? "tool"}`
          : (input.tool_name ?? "unknown");
    const toolInput =
      event === "beforeShellExecution" ? { command: input.command, cwd } : parseMaybe(input.tool_input);
    const { assessment } = await runPreToolGuard(
      { agent: "cursor", sessionId, cwd, tool, toolInput, intent: input.agent_message },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (assessment.level === "allow") return { permission: "allow" };
    if (assessment.level === "ask" && event === "preToolUse") return { permission: "allow" };
    return { permission: assessment.level, user_message: assessment.message, agent_message: assessment.message };
  }
  if (event === "postToolUse") {
    const text = collectText(parseMaybe(input.tool_output));
    if (!text) return {};
    const res = await runPostToolGuard(
      { agent: "cursor", sessionId, cwd, tool: input.tool_name ?? "unknown", toolInput: input.tool_input, text },
      { config, fetchImpl: opts.fetchImpl },
    );
    return res?.flagged ? { additional_context: res.message } : {};
  }

  // Claude Code / Codex / Copilot CLI
  if (event === "PreToolUse" || event === "PermissionRequest") {
    const { assessment } = await runPreToolGuard(
      {
        agent,
        sessionId,
        cwd,
        tool: input.tool_name ?? "unknown",
        toolInput: input.tool_input,
        transcriptPath: input.transcript_path,
      },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (assessment.level === "allow") return null;
    if (event === "PermissionRequest") {
      return assessment.level === "deny"
        ? { hookSpecificOutput: { hookEventName: event, decision: { behavior: "deny", message: assessment.message } } }
        : null;
    }
    if (agent === "copilot") {
      return {
        permissionDecision: assessment.level,
        permissionDecisionReason: assessment.message,
        hookSpecificOutput: {
          hookEventName: event,
          permissionDecision: assessment.level,
          permissionDecisionReason: assessment.message,
        },
      };
    }
    if (agent === "codex" && assessment.level === "ask") {
      return {
        systemMessage: assessment.message,
        hookSpecificOutput: {
          hookEventName: event,
          additionalContext: `${assessment.message} Confirm with the user before running this.`,
        },
      };
    }
    return {
      hookSpecificOutput: {
        hookEventName: event,
        permissionDecision: assessment.level,
        permissionDecisionReason: assessment.message,
      },
    };
  }

  if (event === "PostToolUse") {
    const text = collectText(input.tool_response ?? input.tool_result);
    if (!text) return null;
    const res = await runPostToolGuard(
      {
        agent,
        sessionId,
        cwd,
        tool: input.tool_name ?? "unknown",
        toolInput: input.tool_input,
        text,
      },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (!res?.flagged) return null;
    if (agent === "copilot") {
      return { additionalContext: res.message, hookSpecificOutput: { hookEventName: event, additionalContext: res.message } };
    }
    return { decision: "block", reason: res.message, systemMessage: res.message };
  }

  return null;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const event = parseEventFlag(argv);
  const agent = parseAgentFlag(argv);
  try {
    const raw = await readStdin();
    const input = raw.trim() ? (JSON.parse(raw) as UniversalHookInput) : {};
    const out = await handleClaudeHook(input, { event, agent });
    if (out) process.stdout.write(JSON.stringify(out));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`agent-auto-guard(hook): ${msg}\n`);
    const config = resolveEffectiveConfig();
    if (event && CURSOR_PERMISSION_EVENTS.has(event)) {
      process.stdout.write(
        JSON.stringify(
          config.layers.failClosed
            ? { permission: "deny", user_message: msg, agent_message: msg }
            : { permission: "allow" },
        ),
      );
    } else if (config.layers.failClosed && event === "PreToolUse") {
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: `agent-auto-guard unavailable (${msg})`,
          },
        }),
      );
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
