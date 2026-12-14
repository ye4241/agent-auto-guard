import type {
  AgentIntegrationStatus,
  EffectiveConfig,
  ManagedAgentKind,
  PersistedConfig,
  Thresholds,
} from "../../src/core/index.ts";

export const AGENT_ITEMS: ReadonlyArray<{
  id: ManagedAgentKind;
  label: string;
  badge: string;
  mechanism: string;
  primary?: boolean;
}> = [
  { id: "agy", label: "Antigravity", badge: "AG", mechanism: "hooks.json · PreToolUse / PostToolUse", primary: true },
  { id: "pi", label: "Pi", badge: "Pi", mechanism: "extension · tool_call / tool_result", primary: true },
  { id: "claude", label: "Claude Code", badge: "CC", mechanism: "hooks · PreToolUse / PostToolUse", primary: true },
  { id: "codex", label: "Codex", badge: "CX", mechanism: "hooks · PreToolUse / UserPromptSubmit", primary: true },
  { id: "dsh", label: "DeepSeek Harness", badge: "DS", mechanism: "hooks.json · PreToolUse / PostToolUse" },
  { id: "copilot", label: "Copilot CLI", badge: "CP", mechanism: "hooks · PreToolUse / PostToolUse" },
  { id: "gemini", label: "Gemini CLI", badge: "GM", mechanism: "hooks · BeforeTool / AfterTool" },
  { id: "cursor", label: "Cursor", badge: "CR", mechanism: "hooks · beforeShellExecution / preToolUse" },
  { id: "opencode", label: "OpenCode", badge: "OC", mechanism: "plugin · tool.execute.before / after" },
];

const AGENT_LABEL_MAP: Record<string, string> = Object.fromEntries(AGENT_ITEMS.map((item) => [item.id, item.label]));

export function agentLabel(id: string): string {
  return AGENT_LABEL_MAP[id] ?? (id === "cli" ? "CLI" : id);
}

export interface ConfigResponse {
  effective: Omit<EffectiveConfig, "apiKey">;
  persisted: Omit<PersistedConfig, "apiKey"> & { apiKeySet: boolean };
  defaults: { thresholds: Thresholds };
  agentStatus?: Record<ManagedAgentKind, AgentIntegrationStatus>;
}

export interface DailyStat {
  date: string;
  total: number;
  allow: number;
  ask: number;
  deny: number;
}

export interface StatsResponse {
  days: number;
  total: number;
  avgLatencyMs: number;
  totalInputTokens: number;
  byDecision: Record<string, number>;
  byAgent: Record<string, number>;
  byStage: Record<string, number>;
  byLayer: Record<string, number>;
  daily?: DailyStat[];
}

export interface SimulateResponse {
  evaluated: number;
  before: { allow: number; ask: number; deny: number };
  after: { allow: number; ask: number; deny: number };
  changed: Array<{ id: string }>;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatDayGroup(ts: number, locale: string, labels: { today: string; yesterday: string }): string {
  const d = new Date(ts);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);
  if (diffDays === 0) return labels.today;
  if (diffDays === 1) return labels.yesterday;
  return d.toLocaleDateString(locale, { month: "short", day: "numeric", weekday: "short" });
}
