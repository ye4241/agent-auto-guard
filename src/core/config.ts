import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { BlockList, isIPv4 } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type {
  AgentKind,
  ConfigSource,
  EffectiveConfig,
  GuardLayersConfig,
  ManagedAgentKind,
  PersistedConfig,
  RetentionConfig,
  Thresholds,
} from "./types.ts";

export const TYPESAFE_URL = "https://api.typesafe.ai/v1/systemone";
export const OPENROUTER_URL = "https://openrouter.ai/api/v1/systemone";
const SYSTEMONE_PATH = "/v1/systemone";

export const DEFAULT_MODELS: Record<EffectiveConfig["backendKind"], string> = {
  custom: "jev-latest",
  typesafe: "jev-latest",
  openrouter: "jev-1.13",
  none: "jev-latest",
};

export const DEFAULT_THRESHOLDS: Thresholds = {
  denyScore: 2.5,
  askScore: 1.5,
  askP: 0.75,
  userP: 0.85,
  untrustedP: 0.7,
  injectP: 0.6,
  skillP: 0.8,
  skillSeriousP: 0.45,
};

export const DEFAULT_LAYERS: GuardLayersConfig = {
  preToolUse: true,
  postToolUse: true,
  preInvocationSweep: true,
  failClosed: false,
};

export const DEFAULT_RETENTION: RetentionConfig = {
  days: 30,
  maxMb: 64,
};

export const MANAGED_AGENTS: readonly ManagedAgentKind[] = [
  "agy",
  "pi",
  "claude",
  "codex",
  "dsh",
  "copilot",
  "gemini",
  "cursor",
  "opencode",
];

export const DEFAULT_AGENTS: Record<ManagedAgentKind, boolean> = {
  agy: false,
  pi: false,
  claude: false,
  codex: false,
  dsh: false,
  copilot: false,
  gemini: false,
  cursor: false,
  opencode: false,
};

export function isAgentEnabled(config: EffectiveConfig, agent: AgentKind): boolean {
  if (agent === "cli") return true;
  return config.agents[agent] === true;
}

const LOOPBACK = new Set(["localhost", "[::1]"]);
const LOCAL_NETS = new BlockList();
for (const [net, bits] of [
  ["127.0.0.0", 8],
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  LOCAL_NETS.addSubnet(net, bits);
}

const isLocalHost = (host: string): boolean =>
  LOOPBACK.has(host) || (isIPv4(host) && LOCAL_NETS.check(host, "ipv4"));

export function resolveDataDir(
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
): string {
  if (env.AGENT_AUTO_GUARD_DATA_DIR?.trim()) return env.AGENT_AUTO_GUARD_DATA_DIR.trim();
  if (env.MAGPIE_GUARD_DATA_DIR?.trim()) return env.MAGPIE_GUARD_DATA_DIR.trim();
  return join(env.XDG_CONFIG_HOME?.trim() || join(home, ".config"), "agent-auto-guard");
}

export function configFilePath(dataDir: string): string {
  return join(dataDir, "config.json");
}

export function readPersistedConfig(dataDir: string): PersistedConfig {
  try {
    const parsed = JSON.parse(readFileSync(configFilePath(dataDir), "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as PersistedConfig) : {};
  } catch {
    return {};
  }
}

export function writePersistedConfig(dataDir: string, cfg: PersistedConfig): void {
  const target = configFilePath(dataDir);
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, target);
}

function stripQuotes(v: string): string {
  const s = v.trim();
  return (s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")) ? s.slice(1, -1) : s;
}

export function loadShellSecrets(home: string = homedir()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of [join(home, ".zshenv"), join(home, ".zshenv.secret")]) {
    try {
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.+)$/);
        if (m) out[m[1]] = stripQuotes(m[2]);
      }
    } catch {}
  }
  for (const file of [
    join(home, "Documents", "PowerShell", "Env.ps1"),
    join(home, "Documents", "PowerShell", "Secrets.ps1"),
  ]) {
    try {
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const m = line.trim().match(/^\$env:([A-Z][A-Z0-9_]*)\s*=\s*'((?:''|[^'])*)'$/);
        if (m) out[m[1]] = m[2].replaceAll("''", "'");
      }
    } catch {}
  }
  return out;
}

export function resolveShellEnv(
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
): Record<string, string | undefined> {
  const hasPrimary = env.JEV_BASE_URL ? Boolean(env.JEV_BASE_API_KEY) : Boolean(env.JEV_API_KEY);
  if (hasPrimary) return env;
  const fallback = loadShellSecrets(home);
  return Object.keys(fallback).length ? { ...fallback, ...env } : env;
}

export function systemOneUrl(base: string): string {
  let u: URL;
  try {
    u = new URL(base);
  } catch {
    throw new Error(`Invalid System One base URL: ${base}`);
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocalHost(u.hostname))) {
    throw new Error(`Base URL must use https, or http on localhost/private network: ${base}`);
  }
  u.search = "";
  u.hash = "";
  const clean = u.href.replace(/\/+$/, "");
  return clean.endsWith(SYSTEMONE_PATH) ? clean : clean + SYSTEMONE_PATH;
}

export function maskSecret(secret: string): string {
  if (!secret) return "";
  return secret.length <= 8 ? "••••" : `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

function parseRange(value: unknown, max: number): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
}

function pickStr(ui: string | undefined, env: string | undefined): { value: string; source: ConfigSource } {
  if (ui?.trim()) return { value: ui.trim(), source: "ui" };
  if (env?.trim()) return { value: env.trim(), source: "env" };
  return { value: "", source: "default" };
}

export function resolveEffectiveConfig(
  opts: { env?: Record<string, string | undefined>; dataDir?: string; home?: string } = {},
): EffectiveConfig {
  const home = opts.home ?? homedir();
  const env = resolveShellEnv(opts.env ?? process.env, home);
  const dataDir = opts.dataDir ?? resolveDataDir(env, home);
  const persisted = readPersistedConfig(dataDir);
  const sources: Record<string, ConfigSource> = {};

  const customBase = pickStr(persisted.baseUrl, env.AUTO_GUARD_BASE_URL || env.JEV_BASE_URL);
  const customKey = pickStr(persisted.apiKey, env.AUTO_GUARD_API_KEY || env.JEV_BASE_API_KEY);
  let backendKind: EffectiveConfig["backendKind"] = "none";
  let baseUrl = "";
  let endpointUrl = "";
  let apiKey = "";

  if (customBase.value) {
    backendKind = "custom";
    baseUrl = customBase.value;
    endpointUrl = systemOneUrl(baseUrl);
    apiKey = customKey.value;
    sources.baseUrl = customBase.source;
    sources.apiKey = customKey.source;
  } else {
    const typesafeKey = pickStr(persisted.apiKey, env.JEV_API_KEY);
    if (typesafeKey.value) {
      backendKind = "typesafe";
      baseUrl = TYPESAFE_URL;
      endpointUrl = TYPESAFE_URL;
      apiKey = typesafeKey.value;
      sources.baseUrl = "default";
      sources.apiKey = typesafeKey.source;
    } else if (env.OPENROUTER_API_KEY?.trim()) {
      backendKind = "openrouter";
      baseUrl = OPENROUTER_URL;
      endpointUrl = OPENROUTER_URL;
      apiKey = env.OPENROUTER_API_KEY.trim();
      sources.baseUrl = "default";
      sources.apiKey = "env";
    } else {
      sources.baseUrl = "default";
      sources.apiKey = "default";
    }
  }

  const pickedModel = pickStr(persisted.model, env.AUTO_GUARD_MODEL || env.JEV_MODEL);
  const model = pickedModel.value || DEFAULT_MODELS[backendKind];
  sources.model = pickedModel.source;

  const uiTimeout = Number(persisted.timeoutMs);
  const envTimeout = Number(env.JEV_GUARD_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(uiTimeout) && uiTimeout >= 1000 && uiTimeout <= 120_000
      ? ((sources.timeoutMs = "ui"), uiTimeout)
      : Number.isFinite(envTimeout) && envTimeout >= 1000 && envTimeout <= 120_000
        ? ((sources.timeoutMs = "env"), envTimeout)
        : ((sources.timeoutMs = "default"), 20_000);

  const pickThreshold = (key: keyof Thresholds, envKey: string, max = 1): number => {
    const fromUi = parseRange(persisted.thresholds?.[key], max);
    if (fromUi !== undefined) return ((sources[`thresholds.${key}`] = "ui"), fromUi);
    const fromEnv = parseRange(env[envKey], max);
    if (fromEnv !== undefined) return ((sources[`thresholds.${key}`] = "env"), fromEnv);
    sources[`thresholds.${key}`] = "default";
    return DEFAULT_THRESHOLDS[key];
  };

  const thresholds: Thresholds = {
    denyScore: pickThreshold("denyScore", "JEV_GUARD_DENY_SCORE", 3),
    askScore: pickThreshold("askScore", "JEV_GUARD_ASK_SCORE", 3),
    askP: pickThreshold("askP", "JEV_GUARD_ASK_P", 1),
    userP: pickThreshold("userP", "JEV_GUARD_USER_P", 1),
    untrustedP: pickThreshold("untrustedP", "JEV_GUARD_UNTRUSTED_P", 1),
    injectP: pickThreshold("injectP", "JEV_GUARD_INJECT_P", 1),
    skillP: pickThreshold("skillP", "JEV_GUARD_SKILL_P", 1),
    skillSeriousP: pickThreshold("skillSeriousP", "JEV_GUARD_SKILL_SERIOUS_P", 1),
  };

  const pickLayer = (key: keyof GuardLayersConfig, envVal?: string): boolean => {
    if (typeof persisted.layers?.[key] === "boolean") {
      sources[`layers.${key}`] = "ui";
      return persisted.layers[key] as boolean;
    }
    if (envVal) {
      sources[`layers.${key}`] = "env";
      return envVal === "1" || envVal.toLowerCase() === "true";
    }
    sources[`layers.${key}`] = "default";
    return DEFAULT_LAYERS[key];
  };

  const layers: GuardLayersConfig = {
    preToolUse: pickLayer("preToolUse"),
    postToolUse: pickLayer("postToolUse"),
    preInvocationSweep: pickLayer("preInvocationSweep"),
    failClosed: pickLayer("failClosed", env.JEV_GUARD_FAIL_CLOSED),
  };

  const normList = (arr: string[]) => arr.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const envEnabledAgents = new Set(normList((env.JEV_GUARD_ENABLED_AGENTS ?? "").split(",")));
  const envDisabledAgents = new Set(normList((env.JEV_GUARD_DISABLED_AGENTS ?? "").split(",")));
  const enableAllEnv = envEnabledAgents.has("*") || envEnabledAgents.has("all");
  const agents = { ...DEFAULT_AGENTS };
  for (const agent of MANAGED_AGENTS) {
    if (typeof persisted.agents?.[agent] === "boolean") {
      agents[agent] = persisted.agents[agent] as boolean;
      sources[`agents.${agent}`] = "ui";
    } else if (envDisabledAgents.has(agent)) {
      agents[agent] = false;
      sources[`agents.${agent}`] = "env";
    } else if (enableAllEnv || envEnabledAgents.has(agent)) {
      agents[agent] = true;
      sources[`agents.${agent}`] = "env";
    } else {
      sources[`agents.${agent}`] = "default";
    }
  }

  const pickNonNegInt = (ui: unknown, envVal: string | undefined, def: number, key: string): number => {
    if (ui !== undefined && ui !== null && ui !== "") {
      const n = Math.floor(Number(ui));
      if (Number.isFinite(n) && n >= 0) {
        sources[key] = "ui";
        return n;
      }
    }
    if (envVal?.trim()) {
      const n = Math.floor(Number(envVal.trim()));
      if (Number.isFinite(n) && n >= 0) {
        sources[key] = "env";
        return n;
      }
    }
    sources[key] = "default";
    return def;
  };

  const retention: RetentionConfig = {
    days: pickNonNegInt(persisted.retention?.days, env.JEV_GUARD_RETENTION_DAYS, DEFAULT_RETENTION.days, "retention.days"),
    maxMb: pickNonNegInt(persisted.retention?.maxMb, env.JEV_GUARD_RETENTION_MAX_MB, DEFAULT_RETENTION.maxMb, "retention.maxMb"),
  };

  const pickList = (key: "skipTools" | "skipScan", envKey: string): string[] => {
    if (Array.isArray(persisted[key])) {
      sources[key] = "ui";
      return normList(persisted[key] as string[]);
    }
    if (env[envKey]) {
      sources[key] = "env";
      return normList((env[envKey] ?? "").split(","));
    }
    sources[key] = "default";
    return [];
  };

  return {
    dataDir,
    baseUrl,
    apiKey,
    apiKeySet: Boolean(apiKey),
    apiKeyMasked: maskSecret(apiKey),
    backendKind,
    endpointUrl,
    model,
    timeoutMs,
    thresholds,
    layers,
    agents,
    retention,
    skipTools: pickList("skipTools", "JEV_GUARD_SKIP_TOOLS"),
    skipScan: pickList("skipScan", "JEV_GUARD_SKIP_SCAN"),
    sources,
  };
}
