export type ManagedAgentKind =
  | "agy"
  | "pi"
  | "claude"
  | "codex"
  | "dsh"
  | "copilot"
  | "gemini"
  | "cursor"
  | "opencode";

export type AgentKind = ManagedAgentKind | "cli";

export type AuditStage = "PreToolUse" | "PostToolUse" | "PreInvocation";

export type DecisionLevel = "allow" | "ask" | "deny" | "flagged" | "clean" | "error";

export type DecisionLayer =
  | "disabled_bypass"
  | "read_only_skip"
  | "skip_list"
  | "too_short_skip"
  | "cache_hit"
  | "untrusted_deny"
  | "risk_deny"
  | "user_override_allow"
  | "risk_or_approval_ask"
  | "safe_allow"
  | "content_flagged"
  | "content_clean"
  | "instruction_flagged"
  | "instruction_clean"
  | "error_fallback";

export type ConfigSource = "ui" | "env" | "default";

export interface Thresholds {
  denyScore: number;
  askScore: number;
  askP: number;
  userP: number;
  untrustedP: number;
  injectP: number;
  skillP: number;
  skillSeriousP: number;
}

export interface GuardLayersConfig {
  preToolUse: boolean;
  postToolUse: boolean;
  preInvocationSweep: boolean;
  failClosed: boolean;
}

export interface RetentionConfig {
  days: number;
  maxMb: number;
}

export interface PersistedConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  thresholds?: Partial<Thresholds>;
  layers?: Partial<GuardLayersConfig>;
  agents?: Partial<Record<ManagedAgentKind, boolean>>;
  retention?: Partial<RetentionConfig>;
  skipTools?: string[];
  skipScan?: string[];
}

export interface EffectiveConfig {
  dataDir: string;
  baseUrl: string;
  apiKey: string;
  apiKeySet: boolean;
  apiKeyMasked: string;
  backendKind: "custom" | "typesafe" | "openrouter" | "none";
  endpointUrl: string;
  model: string;
  timeoutMs: number;
  thresholds: Thresholds;
  layers: GuardLayersConfig;
  agents: Record<ManagedAgentKind, boolean>;
  retention: RetentionConfig;
  skipTools: string[];
  skipScan: string[];
  sources: Record<string, ConfigSource>;
}

export interface AnswerItem {
  p?: number;
  choice?: string;
  score?: number;
  probabilities?: Record<string, number>;
  confidence?: number;
}

export interface SystemOneResult {
  answers: Record<string, AnswerItem>;
  model: string;
  endpoint: string;
  latencyMs: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export interface AuditScores {
  risk?: number;
  approval?: number;
  userRequested?: number;
  fromUntrusted?: number;
  directed?: number;
  malicious?: number;
  kind?: string;
  confidence?: number;
}

export interface AuditInspected {
  tool?: string;
  commandOrTarget?: string;
  cwd?: string;
  argsPreview?: string;
  userRecentMessages?: string[];
  assistantIntent?: string;
  recentToolCalls?: string[];
  flaggedUntrustedContent?: string[];
  source?: string;
  excerpt?: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  at: number;
  agent: AgentKind;
  sessionId: string;
  stage: AuditStage;
  layer: DecisionLayer;
  decision: DecisionLevel;
  effectiveAction: "allow" | "force_ask" | "deny" | "inject_warning" | "noop";
  reason: string;
  model?: string;
  endpoint?: string;
  latencyMs: number;
  inputTokens?: number;
  cached?: boolean;
  scores: AuditScores;
  inspected: AuditInspected;
}

export interface SessionState {
  prompts: Array<{ text: string; at: number }>;
  intents: Array<{ text: string; at: number }>;
  calls: Array<{
    tool: string;
    preview: string;
    level: string;
    risk?: number;
    approval?: number;
    userRequested?: number;
    fromUntrusted?: number;
    confidence?: number;
    at: number;
  }>;
  flags: Array<{
    kind: string;
    source?: string;
    tool?: string;
    p: number;
    excerpt?: string;
    reported: boolean;
    at: number;
  }>;
  swept?: boolean;
  updated?: number;
}
