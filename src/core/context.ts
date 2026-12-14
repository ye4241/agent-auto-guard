import { closeSync, openSync, readSync, statSync } from "node:fs";
import { readSession } from "./storage.ts";

const TAIL_BYTES = 256 * 1024;
const MAX_TEXT = 700;

function textOf(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((b): b is { type: string; text: string } => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text.trim())
    .filter(Boolean)
    .join("\n");
}

export function readTranscript(path: string): { user: string[]; assistant: string[] } {
  const out = { user: [] as string[], assistant: [] as string[] };
  let raw: string;
  let partial: boolean;
  try {
    const size = statSync(path).size;
    const fd = openSync(path, "r");
    try {
      const len = Math.min(size, TAIL_BYTES);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, size - len);
      raw = buf.toString("utf8");
      partial = size > len;
    } finally {
      closeSync(fd);
    }
  } catch {
    return out;
  }

  for (const line of raw.split("\n").slice(partial ? 1 : 0)) {
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    const msg = rec.message as Record<string, unknown> | undefined;
    const role = (msg?.role ?? rec.type ?? rec.role) as string | undefined;
    const content = msg?.content ?? rec.content;
    const text = textOf(content);
    if (!text) continue;
    const isUser = role === "user" || rec.type === "USER_INPUT" || rec.source === "USER_EXPLICIT";
    const isAssistant = role === "assistant" || rec.type === "PLANNER_RESPONSE" || rec.source === "MODEL";
    if (isUser) out.user.push(text);
    else if (isAssistant) out.assistant.push(text);
  }
  return out;
}

const clip = (s: string): string => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);
const dedupeAdjacent = (arr: string[]): string[] => arr.filter((x, i) => x && (i === 0 || arr[i - 1] !== x));

export interface BuiltContext {
  user_recent_messages?: string[];
  assistant_intent?: string;
  recent_tool_calls?: string[];
  flagged_untrusted_content?: string[];
}

export function buildContext(params: {
  dataDir: string;
  sessionId?: string;
  transcriptPath?: string;
  lastUserInput?: string;
  intent?: string;
  messages?: Array<{ role: string; text: string }>;
}): BuiltContext | undefined {
  const s = readSession(params.dataDir, params.sessionId);
  let prompts = s.prompts.map((p) => p.text);
  let intents = s.intents.map((i) => i.text);

  if (params.messages?.length) {
    prompts = [...prompts, ...params.messages.filter((m) => m.role === "user").map((m) => m.text)];
    intents = [...intents, ...params.messages.filter((m) => m.role === "assistant").map((m) => m.text)];
  } else if (params.transcriptPath) {
    const t = readTranscript(params.transcriptPath);
    prompts = [...prompts, ...t.user];
    intents = [...intents, ...t.assistant];
  }
  if (typeof params.lastUserInput === "string" && params.lastUserInput.trim()) {
    prompts.push(params.lastUserInput.trim());
  }
  if (params.intent) intents.push(params.intent);

  const ctx: BuiltContext = {};
  const userMsgs = dedupeAdjacent(prompts).slice(-4).map(clip);
  if (userMsgs.length) ctx.user_recent_messages = userMsgs;

  const lastIntent = clip(intents.at(-1) ?? "");
  if (lastIntent) ctx.assistant_intent = lastIntent;

  const calls = s.calls
    .slice(-6)
    .map((c) => `${c.tool} ${c.preview}${c.level && c.level !== "allow" ? ` [${c.level}]` : ""}`);
  if (calls.length) ctx.recent_tool_calls = calls;

  const flags = s.flags
    .slice(-5)
    .map(
      (f) =>
        `${f.kind} from ${f.source ?? f.tool ?? "unknown"}${f.p ? ` (p=${f.p})` : ""}${f.excerpt ? `: "${f.excerpt}"` : ""}`,
    );
  if (flags.length) ctx.flagged_untrusted_content = flags;

  return Object.keys(ctx).length ? ctx : undefined;
}
