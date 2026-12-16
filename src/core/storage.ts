import { createHash, randomBytes } from "node:crypto";
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { decideAction } from "./policy.ts";
import type { AuditRecord, RetentionConfig, SessionState, Thresholds } from "./types.ts";

const CAPS = { prompts: 12, intents: 6, calls: 20, flags: 12 };

const emptySession = (): SessionState => ({ prompts: [], intents: [], calls: [], flags: [] });

export function sessionsDir(dataDir: string): string {
  return join(dataDir, "sessions");
}

export function auditDir(dataDir: string): string {
  return join(dataDir, "audit");
}

export function sessionFile(dataDir: string, sessionId: string): string {
  const hash = createHash("sha1").update(String(sessionId)).digest("hex").slice(0, 16);
  return join(sessionsDir(dataDir), `${hash}.json`);
}

export function readSession(dataDir: string, sessionId?: string): SessionState {
  if (!sessionId) return emptySession();
  try {
    return { ...emptySession(), ...JSON.parse(readFileSync(sessionFile(dataDir, sessionId), "utf8")) };
  } catch {
    return emptySession();
  }
}

function writeSession(dataDir: string, sessionId: string, state: SessionState): void {
  mkdirSync(sessionsDir(dataDir), { recursive: true, mode: 0o700 });
  writeFileSync(sessionFile(dataDir, sessionId), JSON.stringify(state), { mode: 0o600 });
}

export function rememberInSession<K extends "prompts" | "intents" | "calls" | "flags">(
  dataDir: string,
  sessionId: string | undefined,
  key: K,
  item: Omit<SessionState[K][number], "at">,
): void {
  if (!sessionId || !item) return;
  const s = readSession(dataDir, sessionId);
  if (key === "prompts") {
    const text = (item as unknown as { text: string }).text;
    if (s.prompts.at(-1)?.text === text) return;
  }
  const list = s[key] as Array<Record<string, unknown>>;
  (s[key] as unknown) = [...list, { ...item, at: Date.now() }].slice(-CAPS[key]);
  s.updated = Date.now();
  writeSession(dataDir, sessionId, s);
  pruneSessions(dataDir);
}

export function updateSession(
  dataDir: string,
  sessionId: string | undefined,
  patch: Partial<SessionState>,
): void {
  if (!sessionId) return;
  writeSession(dataDir, sessionId, { ...readSession(dataDir, sessionId), ...patch, updated: Date.now() });
}

export function markFlagsReported(dataDir: string, sessionId: string | undefined): void {
  if (!sessionId) return;
  const s = readSession(dataDir, sessionId);
  if (!s.flags.some((f) => !f.reported)) return;
  s.flags = s.flags.map((f) => ({ ...f, reported: true }));
  writeSession(dataDir, sessionId, s);
}

function pruneSessions(dataDir: string): void {
  const dir = sessionsDir(dataDir);
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return;
  }
  if (files.length < 200) return;
  const cutoff = Date.now() - 7 * 86_400_000;
  for (const f of files) {
    const p = join(dir, f);
    try {
      if (statSync(p).mtimeMs < cutoff) unlinkSync(p);
    } catch {}
  }
}

export function newAuditId(): string {
  return `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

function utcDateKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

const lastPruneAt = new Map<string, number>();

export function enforceRetention(dataDir: string, retention: RetentionConfig): number {
  let removed = 0;
  const dir = auditDir(dataDir);
  let auditFiles: Array<{ name: string; path: string; size: number; mtimeMs: number }> = [];
  try {
    auditFiles = readdirSync(dir)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
      .sort()
      .map((name) => {
        const path = join(dir, name);
        const st = statSync(path);
        return { name, path, size: st.size, mtimeMs: st.mtimeMs };
      });
  } catch {
    auditFiles = [];
  }

  const todayKey = `${utcDateKey(Date.now())}.jsonl`;

  if (retention.days > 0) {
    const cutoffKey = `${utcDateKey(Date.now() - retention.days * 86_400_000)}.jsonl`;
    const kept: typeof auditFiles = [];
    for (const f of auditFiles) {
      if (f.name < cutoffKey && f.name !== todayKey) {
        try {
          unlinkSync(f.path);
          removed++;
        } catch {}
      } else {
        kept.push(f);
      }
    }
    auditFiles = kept;

    const sDir = sessionsDir(dataDir);
    const cutoffMs = Date.now() - retention.days * 86_400_000;
    try {
      for (const name of readdirSync(sDir)) {
        const p = join(sDir, name);
        try {
          if (statSync(p).mtimeMs < cutoffMs) {
            unlinkSync(p);
            removed++;
          }
        } catch {}
      }
    } catch {}
  }

  if (retention.maxMb > 0 && auditFiles.length > 1) {
    const limitBytes = retention.maxMb * 1024 * 1024;
    let totalBytes = auditFiles.reduce((acc, f) => acc + f.size, 0);
    for (const f of auditFiles) {
      if (totalBytes <= limitBytes) break;
      if (f.name === todayKey) continue;
      try {
        unlinkSync(f.path);
        totalBytes -= f.size;
        removed++;
      } catch {}
    }
  }

  return removed;
}

export function appendAuditRecord(
  dataDir: string,
  record: AuditRecord,
  retention?: RetentionConfig,
): void {
  const dir = auditDir(dataDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${utcDateKey(record.at)}.jsonl`);
  appendFileSync(file, `${JSON.stringify(record)}\n`, { mode: 0o600 });

  if (retention && (retention.days > 0 || retention.maxMb > 0)) {
    const now = Date.now();
    const prev = lastPruneAt.get(dataDir) ?? 0;
    if (now - prev > 60_000) {
      lastPruneAt.set(dataDir, now);
      enforceRetention(dataDir, retention);
    }
  }
}

export interface AuditQuery {
  agent?: string;
  stage?: string;
  decision?: string;
  layer?: string;
  sessionId?: string;
  q?: string;
  days?: number;
  limit?: number;
  offset?: number;
}

export function listAuditRecords(dataDir: string, query: AuditQuery = {}): {
  records: AuditRecord[];
  total: number;
} {
  const dir = auditDir(dataDir);
  let files: string[];
  try {
    files = readdirSync(dir)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
      .sort()
      .reverse();
  } catch {
    return { records: [], total: 0 };
  }

  const maxDays = query.days && query.days > 0 ? query.days : 30;
  const now = new Date();
  const cutoffAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (maxDays - 1)).getTime();
  const minFileKey = `${utcDateKey(cutoffAt - 86_400_000)}.jsonl`;
  const selected = files.filter((f) => f >= minFileKey);
  const all: AuditRecord[] = [];
  const needle = query.q?.trim().toLowerCase();

  for (const f of selected) {
    let raw: string;
    try {
      raw = readFileSync(join(dir, f), "utf8");
    } catch {
      continue;
    }
    const lines = raw.split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]?.trim();
      if (!line) continue;
      let rec: AuditRecord;
      try {
        rec = JSON.parse(line) as AuditRecord;
      } catch {
        continue;
      }
      if (rec.at < cutoffAt) continue;
      if (query.agent && rec.agent !== query.agent) continue;
      if (query.stage && rec.stage !== query.stage) continue;
      if (query.decision && rec.decision !== query.decision) continue;
      if (query.layer && rec.layer !== query.layer) continue;
      if (query.sessionId && rec.sessionId !== query.sessionId) continue;
      if (needle) {
        const hay = `${rec.inspected.tool ?? ""} ${rec.inspected.commandOrTarget ?? ""} ${rec.reason ?? ""} ${rec.sessionId} ${rec.inspected.cwd ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      all.push(rec);
    }
  }

  all.sort((a, b) => b.at - a.at);
  const offset = Math.max(0, query.offset ?? 0);
  const hasLimit = query.limit !== undefined && query.limit > 0;
  const records = hasLimit ? all.slice(offset, offset + Math.floor(query.limit!)) : all.slice(offset);
  return { records, total: all.length };
}

export interface SessionSummary {
  sessionId: string;
  agent: string;
  cwd?: string;
  lastPrompt?: string;
  totalCalls: number;
  allowCount: number;
  askCount: number;
  denyCount: number;
  flaggedCount: number;
  lastAt: number;
  firstAt: number;
}

export function listSessionSummaries(dataDir: string, days = 14): SessionSummary[] {
  const { records } = listAuditRecords(dataDir, { days, limit: 0 });
  const map = new Map<string, SessionSummary>();
  for (const r of records) {
    const key = `${r.agent}:${r.sessionId}`;
    let s = map.get(key);
    if (!s) {
      s = {
        sessionId: r.sessionId,
        agent: r.agent,
        cwd: r.inspected.cwd,
        lastPrompt: r.inspected.userRecentMessages?.at(-1),
        totalCalls: 0,
        allowCount: 0,
        askCount: 0,
        denyCount: 0,
        flaggedCount: 0,
        lastAt: r.at,
        firstAt: r.at,
      };
      map.set(key, s);
    }
    s.totalCalls++;
    if (r.decision === "allow") s.allowCount++;
    else if (r.decision === "ask") s.askCount++;
    else if (r.decision === "deny") s.denyCount++;
    else if (r.decision === "flagged") s.flaggedCount++;
    if (r.at > s.lastAt) {
      s.lastAt = r.at;
      if (r.inspected.userRecentMessages?.length) {
        s.lastPrompt = r.inspected.userRecentMessages.at(-1);
      }
      if (r.inspected.cwd) s.cwd = r.inspected.cwd;
    }
    if (r.at < s.firstAt) s.firstAt = r.at;
  }
  return [...map.values()].sort((a, b) => b.lastAt - a.lastAt);
}

export function computeAuditStats(dataDir: string, days = 7) {
  const { records } = listAuditRecords(dataDir, { days, limit: 0 });
  const byDecision: Record<string, number> = {};
  const byAgent: Record<string, number> = {};
  const byStage: Record<string, number> = {};
  const byLayer: Record<string, number> = {};
  let latencySum = 0;
  let latencyCount = 0;
  let totalInputTokens = 0;

  const dailyMap = new Map<string, { date: string; total: number; allow: number; ask: number; deny: number }>();
  const now = new Date();
  const hourly = days === 1;
  if (hourly) {
    for (let h = 0; h < 24; h++) {
      const key = `${String(h).padStart(2, "0")}:00`;
      dailyMap.set(key, { date: key, total: 0, allow: 0, ask: 0, deny: 0 });
    }
  } else {
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      dailyMap.set(key, { date: key, total: 0, allow: 0, ask: 0, deny: 0 });
    }
  }

  for (const r of records) {
    byDecision[r.decision] = (byDecision[r.decision] ?? 0) + 1;
    byAgent[r.agent] = (byAgent[r.agent] ?? 0) + 1;
    byStage[r.stage] = (byStage[r.stage] ?? 0) + 1;
    byLayer[r.layer] = (byLayer[r.layer] ?? 0) + 1;
    if (r.latencyMs > 0) {
      latencySum += r.latencyMs;
      latencyCount++;
    }
    if (r.inputTokens) totalInputTokens += r.inputTokens;

    const rd = new Date(r.at);
    const key = hourly
      ? `${String(rd.getHours()).padStart(2, "0")}:00`
      : `${rd.getFullYear()}-${String(rd.getMonth() + 1).padStart(2, "0")}-${String(rd.getDate()).padStart(2, "0")}`;
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.total++;
      if (r.decision === "allow" || r.decision === "clean") bucket.allow++;
      else if (r.decision === "ask") bucket.ask++;
      else if (r.decision === "deny" || r.decision === "flagged") bucket.deny++;
    }
  }

  return {
    days,
    total: records.length,
    avgLatencyMs: latencyCount ? Math.round(latencySum / latencyCount) : 0,
    totalInputTokens,
    byDecision,
    byAgent,
    byStage,
    byLayer,
    daily: [...dailyMap.values()],
  };
}

export function simulateThresholds(dataDir: string, candidate: Thresholds, days = 14) {
  const { records } = listAuditRecords(dataDir, { stage: "PreToolUse", days, limit: 0 });
  const scored = records.filter((r) => r.scores.risk !== undefined);
  const before = { allow: 0, ask: 0, deny: 0 };
  const after = { allow: 0, ask: 0, deny: 0 };
  const changed: Array<{
    id: string;
    timestamp: string;
    agent: string;
    tool?: string;
    commandOrTarget?: string;
    from: string;
    to: string;
    newLayer: string;
    scores: AuditRecord["scores"];
  }> = [];

  for (const r of scored) {
    if (r.decision === "allow" || r.decision === "ask" || r.decision === "deny") {
      before[r.decision]++;
    }
    const res = decideAction(
      {
        risk: { score: r.scores.risk },
        approval: { p: r.scores.approval },
        user_requested: { p: r.scores.userRequested },
        from_untrusted: { p: r.scores.fromUntrusted },
      },
      candidate,
    );
    after[res.level]++;
    if (res.level !== r.decision) {
      changed.push({
        id: r.id,
        timestamp: r.timestamp,
        agent: r.agent,
        tool: r.inspected.tool,
        commandOrTarget: r.inspected.commandOrTarget,
        from: r.decision,
        to: res.level,
        newLayer: res.layer,
        scores: r.scores,
      });
    }
  }

  return { evaluated: scored.length, before, after, changed: changed.slice(0, 50) };
}

export function clearHistory(dataDir: string, target: "audit" | "sessions" | "cache"): number {
  let removed = 0;
  if (target === "cache") {
    try {
      unlinkSync(join(dataDir, "scan-cache.json"));
      return 1;
    } catch {
      return 0;
    }
  }
  const dir = target === "audit" ? auditDir(dataDir) : sessionsDir(dataDir);
  try {
    for (const f of readdirSync(dir)) {
      try {
        unlinkSync(join(dir, f));
        removed++;
      } catch {}
    }
  } catch {}
  return removed;
}
