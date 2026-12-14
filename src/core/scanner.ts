import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  INSTRUCTION_FILE,
  instructionMessage,
  judgeInstructions,
  MIN_SCAN_CHARS,
  scanInstructions,
} from "./policy.ts";
import type { EffectiveConfig } from "./types.ts";

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "logos",
  "video",
  ".tmp",
  "tmp",
  "worktrees",
  "vendor_imports",
  "marketplaces",
  "repos",
]);
const MAX_DEPTH = 7;

interface CacheEntry {
  kind: string;
  p: number;
  at: number;
}

function cachePath(dataDir: string): string {
  return join(dataDir, "scan-cache.json");
}

function readCache(dataDir: string): Record<string, CacheEntry> {
  try {
    return JSON.parse(readFileSync(cachePath(dataDir), "utf8")) as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

function writeCache(dataDir: string, cache: Record<string, CacheEntry>): void {
  const entries = Object.entries(cache)
    .sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0))
    .slice(0, 5000);
  const target = cachePath(dataDir);
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  writeFileSync(target, JSON.stringify(Object.fromEntries(entries)), { mode: 0o600 });
}

export function projectRoots(cwd: string = process.cwd()): string[] {
  return [
    "CLAUDE.md",
    "AGENTS.md",
    "GEMINI.md",
    ".claude",
    ".cursor",
    ".opencode",
    ".codex",
    ".gemini",
    ".agents",
    ".github/copilot-instructions.md",
    ".github/hooks",
    "skills",
  ].map((p) => join(cwd, p));
}

export function findInstructionFiles(roots: string[]): string[] {
  const out = new Set<string>();
  const walk = (p: string, depth: number) => {
    let st;
    try {
      st = statSync(p);
    } catch {
      return;
    }
    if (st.isFile()) {
      if (INSTRUCTION_FILE.test(p) || (/\.md$/i.test(p) && depth === 0)) out.add(p);
      return;
    }
    if (!st.isDirectory() || depth > MAX_DEPTH) return;
    for (const name of readdirSync(p)) {
      if (!SKIP_DIRS.has(name)) walk(join(p, name), depth + 1);
    }
  };
  for (const r of roots) walk(r, 0);
  return [...out].sort();
}

export interface CachedInstructionScan {
  flagged: boolean;
  kind: string;
  p: number;
  cached: boolean;
  message: string;
  latencyMs: number;
  model?: string;
  endpoint?: string;
  inputTokens?: number;
}

export async function scanInstructionsCached(
  params: { text: string; source?: string },
  opts: { config: EffectiveConfig; fetchImpl?: typeof fetch },
): Promise<CachedInstructionScan | null> {
  if (!params.text || params.text.length < MIN_SCAN_CHARS) return null;
  const { config } = opts;
  const key = createHash("sha1").update(params.text).digest("hex");
  const hit = readCache(config.dataDir)[key];
  if (hit) {
    const flagged = judgeInstructions(hit.kind, hit.p, config.thresholds);
    return {
      flagged,
      kind: hit.kind,
      p: hit.p,
      cached: true,
      message: instructionMessage(flagged, hit.kind, hit.p, params.source),
      latencyMs: 0,
    };
  }
  const r = await scanInstructions(params, opts);
  if (r.skipped) return null;
  writeCache(config.dataDir, {
    ...readCache(config.dataDir),
    [key]: { kind: r.kind, p: +r.p.toFixed(3), at: Date.now() },
  });
  return {
    flagged: r.flagged,
    kind: r.kind,
    p: r.p,
    cached: false,
    message: r.message,
    latencyMs: r.latencyMs,
    model: r.model,
    endpoint: r.endpoint,
    inputTokens: r.inputTokens,
  };
}

export async function scanInstructionFiles(
  files: string[],
  opts: { config: EffectiveConfig; fetchImpl?: typeof fetch },
  concurrency = 6,
): Promise<Array<{ file: string; flagged: boolean; kind: string; p: number; cached: boolean; error?: string }>> {
  const results: Array<{
    file: string;
    flagged: boolean;
    kind: string;
    p: number;
    cached: boolean;
    error?: string;
  }> = [];
  const queue = [...files];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      let text: string;
      try {
        text = readFileSync(file, "utf8");
      } catch (e) {
        results.push({ file, flagged: false, kind: "error", p: 0, cached: false, error: String(e) });
        continue;
      }
      try {
        const r = await scanInstructionsCached({ text, source: file }, opts);
        if (r) results.push({ file, flagged: r.flagged, kind: r.kind, p: r.p, cached: r.cached });
      } catch (e) {
        results.push({ file, flagged: false, kind: "error", p: 0, cached: false, error: String(e) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return results.sort((a, b) => a.file.localeCompare(b.file));
}
