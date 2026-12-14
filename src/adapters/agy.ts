import { fileURLToPath } from "node:url";
import { collectText, isAgentEnabled, previewInput, resolveEffectiveConfig } from "../core/index.ts";
import {
  parseEventFlag,
  readStdin,
  recordAudit,
  runPostToolGuard,
  runPreInvocationSweep,
  runPreToolGuard,
} from "./runner.ts";

interface AgyHookInput {
  conversationId?: string;
  sessionId?: string;
  cwd?: string;
  workspacePaths?: string[];
  transcriptPath?: string;
  lastUserInput?: string;
  hookEventName?: string;
  invocationNum?: number;
  initialNumSteps?: number;
  stepIdx?: number;
  toolCall?: { name?: string; args?: unknown };
  toolResponse?: unknown;
  toolResult?: unknown;
  error?: unknown;
}

function resolveEvent(explicitEvent: string | undefined, input: AgyHookInput): string | undefined {
  return (
    explicitEvent ??
    input.hookEventName ??
    (input.toolCall
      ? "PreToolUse"
      : input.invocationNum !== undefined || input.initialNumSteps !== undefined
        ? "PreInvocation"
        : input.stepIdx !== undefined
          ? "PostToolUse"
          : undefined)
  );
}

export async function handleAgyHook(
  input: AgyHookInput,
  opts: {
    event?: string;
    env?: Record<string, string | undefined>;
    dataDir?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<Record<string, unknown>> {
  const config = resolveEffectiveConfig({ env: opts.env, dataDir: opts.dataDir });
  if (!isAgentEnabled(config, "agy")) return {};
  const event = resolveEvent(opts.event, input);
  const sessionId = input.conversationId ?? input.sessionId ?? "agy-default";
  const cwd = input.cwd ?? input.workspacePaths?.[0] ?? process.cwd();

  if (event === "PreToolUse") {
    const toolName = input.toolCall?.name ?? "unknown";
    const { assessment } = await runPreToolGuard(
      {
        agent: "agy",
        sessionId,
        cwd,
        tool: toolName,
        toolInput: input.toolCall?.args,
        transcriptPath: input.transcriptPath,
        lastUserInput: input.lastUserInput,
      },
      { config, fetchImpl: opts.fetchImpl },
    );
    if (assessment.level === "allow") {
      // Grant temporary per-call permissionOverride so agy never needs static settings.json permissions.allow
      const overrides: string[] = [];
      if (toolName === "run_command") overrides.push("command(*)");
      else if (toolName === "call_mcp_tool" || /^mcp_/i.test(toolName)) overrides.push("mcp(*)");
      return overrides.length ? { decision: "allow", permissionOverrides: overrides } : { decision: "allow" };
    }
    if (assessment.level === "ask") return { decision: "force_ask", reason: assessment.message };
    return { decision: "deny", reason: assessment.message };
  }

  if (event === "PostToolUse") {
    const text = collectText(input.toolResponse ?? input.toolResult ?? input.error);
    if (text) {
      await runPostToolGuard(
        { agent: "agy", sessionId, cwd, tool: input.toolCall?.name ?? "unknown", toolInput: input.toolCall?.args, text },
        { config, fetchImpl: opts.fetchImpl },
      );
    }
    return {};
  }

  if (event === "PreInvocation") {
    const { note } = await runPreInvocationSweep(
      { agent: "agy", sessionId, cwd, lastUserInput: input.lastUserInput },
      { config, fetchImpl: opts.fetchImpl },
    );
    return note ? { injectSteps: [{ systemMessage: { systemMessage: note } }] } : {};
  }

  return {};
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const event = parseEventFlag(argv);
  let input: AgyHookInput = {};
  let out: Record<string, unknown> = {};
  try {
    const raw = await readStdin();
    input = raw.trim() ? (JSON.parse(raw) as AgyHookInput) : {};
    out = await handleAgyHook(input, { event });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`agent-auto-guard(agy): ${msg}\n`);
    const config = resolveEffectiveConfig();
    const resolved = resolveEvent(event, input);
    recordAudit(config.dataDir, {
      agent: "agy",
      sessionId: input.conversationId ?? input.sessionId ?? "agy-error",
      stage: resolved === "PostToolUse" ? "PostToolUse" : resolved === "PreInvocation" ? "PreInvocation" : "PreToolUse",
      layer: "error_fallback",
      decision: "error",
      effectiveAction: resolved === "PreToolUse" ? (config.layers.failClosed ? "deny" : "force_ask") : "noop",
      reason: `agent-auto-guard error: ${msg}`,
      latencyMs: 0,
      scores: {},
      inspected: {
        tool: input.toolCall?.name,
        commandOrTarget: previewInput(input.toolCall?.args, 160),
        cwd: input.cwd ?? input.workspacePaths?.[0],
      },
    });
    if (resolved === "PreToolUse") {
      out = config.layers.failClosed
        ? { decision: "deny", reason: `agent-auto-guard unavailable (${msg}) and failClosed is enabled` }
        : { decision: "force_ask", reason: `agent-auto-guard unavailable (${msg}); falling back to manual approval` };
    }
  }
  process.stdout.write(JSON.stringify(out));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
