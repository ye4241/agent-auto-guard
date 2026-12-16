import { collectText, isAgentEnabled, resolveEffectiveConfig } from "../core/index.ts";
import { runPostToolGuard, runPreToolGuard } from "./runner.ts";

interface PiContext {
  cwd?: string;
  sessionId?: string;
  hasUI?: boolean;
  ui?: {
    confirm?: (title: string, message: string) => Promise<boolean>;
    notify?: (message: string, level?: string) => void;
  };
  sessionManager?: {
    getEntries?: () => Array<Record<string, unknown>>;
    getSessionId?: () => string;
  };
}

interface PiExtensionApi {
  on: (event: string, handler: (event: Record<string, unknown>, ctx: PiContext) => Promise<unknown> | unknown) => void;
}

function messageText(content: unknown, allowThinking = false): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  const texts = content
    .filter((b): b is { type: string; text: string } => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text.trim())
    .filter(Boolean);
  if (texts.length) return texts.join("\n");
  if (!allowThinking) return "";
  return content
    .filter((b): b is { type: string; thinking: string } => b?.type === "thinking" && typeof b.thinking === "string")
    .map((b) => b.thinking.trim())
    .filter(Boolean)
    .join("\n");
}

export function messagesFromEntries(entries: Array<Record<string, unknown>> | undefined) {
  const users: Array<{ role: string; text: string }> = [];
  const assistants: Array<{ role: string; text: string }> = [];
  for (const e of entries ?? []) {
    const m = (e.message as Record<string, unknown> | undefined) ?? e;
    const role = m.role as string | undefined;
    if (role !== "user" && role !== "assistant") continue;
    const text = messageText(m.content, role === "assistant");
    if (!text) continue;
    if (role === "user") users.push({ role, text });
    else assistants.push({ role, text });
  }
  return [...users.slice(-8), ...assistants.slice(-4)];
}

export default function magpieGuardPiExtension(pi: PiExtensionApi): void {
  pi.on("tool_call", async (event, ctx) => {
    const config = resolveEffectiveConfig();
    if (!isAgentEnabled(config, "pi")) return undefined;
    const sessionId = ctx.sessionManager?.getSessionId?.() ?? ctx.sessionId ?? "pi-session";
    const cwd = ctx.cwd ?? process.cwd();
    const tool = String(event.toolName ?? event.tool ?? "unknown");
    const toolInput = event.input ?? event.args;
    const messages = messagesFromEntries(ctx.sessionManager?.getEntries?.());

    try {
      const { assessment } = await runPreToolGuard(
        { agent: "pi", sessionId, cwd, tool, toolInput, messages },
        { config },
      );
      if (assessment.level === "deny") {
        return { block: true, reason: assessment.message };
      }
      if (assessment.level === "ask") {
        if (ctx.hasUI && ctx.ui?.confirm) {
          const ok = await ctx.ui.confirm("agent-auto-guard approval", assessment.message);
          if (!ok) return { block: true, reason: "User rejected via agent-auto-guard confirmation." };
          return undefined;
        }
        return { block: true, reason: `${assessment.message} (no interactive UI to confirm)` };
      }
      return undefined;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (config.layers.failClosed) {
        return { block: true, reason: `agent-auto-guard unavailable (${msg}) and failClosed is enabled` };
      }
      if (ctx.hasUI && ctx.ui?.confirm) {
        const ok = await ctx.ui.confirm("agent-auto-guard unavailable", `${msg}\nAllow ${tool}?`);
        if (!ok) return { block: true, reason: "User rejected after agent-auto-guard error." };
      }
      return undefined;
    }
  });

  pi.on("tool_result", async (event, ctx) => {
    const config = resolveEffectiveConfig();
    if (!isAgentEnabled(config, "pi")) return undefined;
    const sessionId = ctx.sessionManager?.getSessionId?.() ?? ctx.sessionId ?? "pi-session";
    const cwd = ctx.cwd ?? process.cwd();
    const tool = String(event.toolName ?? event.tool ?? "unknown");
    const text = collectText(event.content ?? event.result);
    if (!text) return undefined;
    try {
      const res = await runPostToolGuard(
        { agent: "pi", sessionId, cwd, tool, toolInput: event.input, text },
        { config },
      );
      if (res?.flagged) {
        ctx.ui?.notify?.(res.message, "warning");
      }
    } catch {}
    return undefined;
  });
}
