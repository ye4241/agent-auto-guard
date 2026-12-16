import { closeSync, openSync, readSync, statSync } from "node:fs";
import { readSession } from "./storage.ts";

const TAIL_BYTES = 1024 * 1024;
const MAX_TEXT = 1000;

function textOf(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((b): b is { type: string; text: string } => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text.trim())
    .filter(Boolean)
    .join("\n");
}

export function cleanUserText(text: string): string {
  const reqMatch = text.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  if (reqMatch) return reqMatch[1].trim();
  return text
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, "")
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/g, "")
    .trim();
}

function parseSubagentSystemMessage(text: string): { parentSessionId?: string; task?: string } | undefined {
  if (!text.includes("<SYSTEM_MESSAGE>")) return undefined;
  const senderMatch = text.match(/\bsender=([^\s]+)/i);
  const rawSender = senderMatch?.[1];
  // Background task / timer notifications use sender="<convId>/task-<n>" — never treat them as subagent tasks.
  if (!rawSender || rawSender.includes("/") || !/^[0-9a-f-]{8,}$/i.test(rawSender)) return undefined;
  const contentIdx = text.indexOf("content=");
  const task =
    contentIdx >= 0
      ? text
          .slice(contentIdx + "content=".length)
          .replace(/<\/SYSTEM_MESSAGE>[\s\S]*$/, "")
          .trim()
      : undefined;
  if (!task || /^Task id "/.test(task) || /^\[Notice\]\s/.test(task)) return undefined;
  return {
    parentSessionId: rawSender,
    task,
  };
}

export function readTranscript(path: string): { user: string[]; assistant: string[]; parentSessionId?: string } {
  const out: { user: string[]; assistant: string[]; parentSessionId?: string } = { user: [], assistant: [] };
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

    if (rec.type === "SYSTEM_MESSAGE" && rec.source === "SYSTEM") {
      if (!out.user.length && !out.parentSessionId) {
        const parsed = parseSubagentSystemMessage(textOf(content));
        if (parsed?.parentSessionId) out.parentSessionId = parsed.parentSessionId;
        if (parsed?.task) out.assistant.push(parsed.task);
      }
      continue;
    }

    const isUser = role === "user" || rec.type === "USER_INPUT" || rec.source === "USER_EXPLICIT";
    const isAssistant = role === "assistant" || rec.type === "PLANNER_RESPONSE";
    if (!isUser && !isAssistant) continue;

    let text = textOf(content);
    if (!text && rec.type === "PLANNER_RESPONSE" && typeof rec.thinking === "string") {
      text = rec.thinking.trim();
    }
    if (!text) continue;
    if (isUser) {
      const cleaned = cleanUserText(text);
      if (cleaned) out.user.push(cleaned);
    } else if (isAssistant) {
      if (!/^\[Notice\]\s/.test(text)) out.assistant.push(text);
    }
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
    const msgUsers = params.messages.filter((m) => m.role === "user").map((m) => m.text);
    const msgAssistants = params.messages.filter((m) => m.role === "assistant").map((m) => m.text);
    if (msgUsers.length) prompts = msgUsers;
    if (msgAssistants.length) intents = msgAssistants;
  } else if (params.transcriptPath) {
    const t = readTranscript(params.transcriptPath);
    if (t.user.length) {
      prompts = t.user;
    } else if (!prompts.length && t.parentSessionId && t.parentSessionId !== params.sessionId) {
      const parent = readSession(params.dataDir, t.parentSessionId);
      prompts = [...parent.prompts.map((p) => p.text)];
    }
    if (t.assistant.length) intents = t.assistant;
  }
  if (typeof params.lastUserInput === "string" && params.lastUserInput.trim()) {
    prompts = [...prompts, params.lastUserInput.trim()];
  }
  if (params.intent) intents = [...intents, params.intent];

  const ctx: BuiltContext = {};
  const userMsgs = dedupeAdjacent(prompts.map(cleanUserText).filter(Boolean)).slice(-8).map(clip);
  if (userMsgs.length) ctx.user_recent_messages = userMsgs;

  const recentIntents = dedupeAdjacent(intents.map((i) => i.trim()).filter(Boolean)).slice(-2);
  const lastIntent = clip(recentIntents.join("\n\n"));
  if (lastIntent) ctx.assistant_intent = lastIntent;

  const calls = s.calls
    .slice(-10)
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
