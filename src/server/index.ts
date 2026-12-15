import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { runPreToolGuard } from "../adapters/runner.ts";
import {
  ACTION_QUESTIONS,
  askSystemOne,
  auditDir,
  clearHistory,
  computeAuditStats,
  DEFAULT_THRESHOLDS,
  enforceRetention,
  getAllAgentIntegrationStatuses,
  listAuditRecords,
  listSessionSummaries,
  MANAGED_AGENTS,
  readPersistedConfig,
  resolveDataDir,
  resolveEffectiveConfig,
  simulateThresholds,
  syncAgentIntegration,
  systemOneUrl,
  writePersistedConfig,
  type PersistedConfig,
  type Thresholds,
} from "../core/index.ts";

export const DEFAULT_PORT = 4729;
const PROTOCOL_VERSION = "agent-auto-guard/v1";

export interface ServerOptions {
  port?: number;
  dataDir?: string;
  uiDir?: string;
  home?: string;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

function getOrCreateInstallKey(dataDir: string): string {
  const keyPath = join(dataDir, ".install-key");
  try {
    const existing = readFileSync(keyPath, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {}
  const key = randomBytes(32).toString("hex");
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileSync(keyPath, `${key}\n`, { mode: 0o600 });
  return key;
}

function healthDigest(dataDir: string, port: number): string {
  return createHmac("sha256", getOrCreateInstallKey(dataDir))
    .update(`${PROTOCOL_VERSION}:${dataDir}:${port}`)
    .digest("hex")
    .slice(0, 24);
}

function deriveApiToken(dataDir: string): string {
  return createHmac("sha256", getOrCreateInstallKey(dataDir))
    .update(`${PROTOCOL_VERSION}:api-token`)
    .digest("hex");
}

function uiBuildHash(uiDir: string): string {
  try {
    return createHash("sha256").update(readFileSync(join(uiDir, "index.html"), "utf8")).digest("hex").slice(0, 12);
  } catch {
    return "dev";
  }
}

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isAllowedOrigin(origin: string | null, host: string): boolean {
  if (!origin || origin === "null") return true;
  try {
    const u = new URL(origin);
    if (u.host === host) return true;
    const h = u.hostname.replace(/^\[|\]$/g, "");
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h.endsWith(".localhost");
  } catch {
    return false;
  }
}

function jsonResponse(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function sanitizeConfigForClient(dataDir: string, home?: string) {
  const effective = resolveEffectiveConfig({ dataDir, home });
  const persisted = readPersistedConfig(dataDir);
  return {
    effective: { ...effective, apiKey: undefined },
    persisted: { ...persisted, apiKey: undefined, apiKeySet: Boolean(persisted.apiKey) },
    defaults: { thresholds: DEFAULT_THRESHOLDS },
    agentStatus: getAllAgentIntegrationStatuses({ home, dataDir }),
  };
}

async function handleApi(
  req: Request,
  url: URL,
  dataDir: string,
  corsHeaders: Record<string, string>,
  subscribers: Set<() => void>,
  home?: string,
): Promise<Response> {
  if (url.pathname === "/api/config" && req.method === "GET") {
    return jsonResponse(sanitizeConfigForClient(dataDir, home), 200, corsHeaders);
  }

  if (url.pathname === "/api/config" && req.method === "PUT") {
    const body = (await req.json()) as PersistedConfig & { clearApiKey?: boolean };
    const current = readPersistedConfig(dataDir);
    const next: PersistedConfig = { ...current };

    if ("baseUrl" in body) {
      const cleaned = body.baseUrl?.trim() || undefined;
      if (cleaned) systemOneUrl(cleaned); // Validate before persisting
      next.baseUrl = cleaned;
    }
    if ("model" in body) next.model = body.model?.trim() || undefined;
    if ("timeoutMs" in body) next.timeoutMs = body.timeoutMs ? Number(body.timeoutMs) : undefined;
    if (body.clearApiKey) delete next.apiKey;
    else if (typeof body.apiKey === "string" && body.apiKey.trim()) next.apiKey = body.apiKey.trim();

    if (body.thresholds !== undefined) {
      const cleaned: Partial<Thresholds> = {};
      for (const [k, v] of Object.entries(body.thresholds)) {
        if (v !== undefined && v !== null && Number.isFinite(Number(v))) {
          cleaned[k as keyof Thresholds] = Number(v);
        }
      }
      next.thresholds = Object.keys(cleaned).length ? cleaned : undefined;
    }
    if (body.layers !== undefined) next.layers = { ...current.layers, ...body.layers };
    const toggledAgents: Array<[ (typeof MANAGED_AGENTS)[number], boolean ]> = [];
    if (body.agents !== undefined) {
      const merged = { ...(current.agents ?? {}) };
      for (const agent of MANAGED_AGENTS) {
        if (typeof body.agents[agent] === "boolean") {
          merged[agent] = body.agents[agent];
          toggledAgents.push([agent, body.agents[agent]]);
        }
      }
      next.agents = merged;
    }
    if (body.retention !== undefined) {
      const merged = { ...(current.retention ?? {}) };
      if (body.retention.days !== undefined) {
        const d = Math.floor(Number(body.retention.days));
        if (Number.isFinite(d) && d >= 0) merged.days = d;
      }
      if (body.retention.maxMb !== undefined) {
        const m = Math.floor(Number(body.retention.maxMb));
        if (Number.isFinite(m) && m >= 0) merged.maxMb = m;
      }
      next.retention = merged;
    }
    if (body.skipTools !== undefined) {
      next.skipTools = Array.isArray(body.skipTools)
        ? body.skipTools.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
        : undefined;
    }

    writePersistedConfig(dataDir, next);
    for (const [agent, enabled] of toggledAgents) {
      syncAgentIntegration(agent, enabled, { home, dataDir });
    }
    if (body.retention !== undefined) {
      enforceRetention(dataDir, resolveEffectiveConfig({ dataDir, home }).retention);
    }
    return jsonResponse(sanitizeConfigForClient(dataDir, home), 200, corsHeaders);
  }

  if (url.pathname === "/api/config/test" && req.method === "POST") {
    const config = resolveEffectiveConfig({ dataDir });
    const res = await askSystemOne(
      { agent: "cli", tool: "run_command", input: { CommandLine: "git status" }, cwd: process.cwd() },
      { risk: ACTION_QUESTIONS.risk },
      { config },
    );
    return jsonResponse(
      { ok: true, model: res.model, endpoint: res.endpoint, latencyMs: res.latencyMs, sampleRisk: res.answers.risk?.score ?? 0 },
      200,
      corsHeaders,
    );
  }

  if (url.pathname === "/api/stats" && req.method === "GET") {
    return jsonResponse(computeAuditStats(dataDir, Number(url.searchParams.get("days") || 7)), 200, corsHeaders);
  }

  if (url.pathname === "/api/audit" && req.method === "GET") {
    const rawLimit = url.searchParams.get("limit");
    const parsedLimit = rawLimit !== null && rawLimit !== "" ? Number(rawLimit) : 150;
    const limit = Number.isFinite(parsedLimit) && parsedLimit >= 0 ? parsedLimit : 150;
    return jsonResponse(
      listAuditRecords(dataDir, {
        agent: url.searchParams.get("agent") || undefined,
        stage: url.searchParams.get("stage") || undefined,
        decision: url.searchParams.get("decision") || undefined,
        layer: url.searchParams.get("layer") || undefined,
        sessionId: url.searchParams.get("sessionId") || undefined,
        q: url.searchParams.get("q") || undefined,
        days: Number(url.searchParams.get("days") || 30),
        limit,
        offset: Number(url.searchParams.get("offset") || 0),
      }),
      200,
      corsHeaders,
    );
  }

  if (url.pathname === "/api/sessions" && req.method === "GET") {
    return jsonResponse({ sessions: listSessionSummaries(dataDir, Number(url.searchParams.get("days") || 14)) }, 200, corsHeaders);
  }

  if (url.pathname === "/api/simulate" && req.method === "POST") {
    const body = (await req.json()) as { thresholds: Thresholds; days?: number };
    const candidate: Thresholds = { ...resolveEffectiveConfig({ dataDir }).thresholds, ...(body.thresholds ?? {}) };
    return jsonResponse(simulateThresholds(dataDir, candidate, body.days ?? 14), 200, corsHeaders);
  }

  if (url.pathname === "/api/check" && req.method === "POST") {
    const body = (await req.json()) as { tool?: string; command?: string; userMessage?: string; cwd?: string };
    const config = resolveEffectiveConfig({ dataDir });
    const tool = body.tool?.trim() || "run_command";
    const toolInput = tool === "run_command" ? { CommandLine: body.command ?? "" } : { input: body.command ?? "" };
    const { assessment, record } = await runPreToolGuard(
      {
        agent: "cli",
        sessionId: "ui-playground",
        cwd: body.cwd?.trim() || process.cwd(),
        tool,
        toolInput,
        lastUserInput: body.userMessage?.trim() || undefined,
      },
      { config },
    );
    return jsonResponse({ assessment, record }, 200, corsHeaders);
  }

  if (url.pathname === "/api/history" && req.method === "DELETE") {
    const target = url.searchParams.get("target");
    if (target !== "audit" && target !== "sessions" && target !== "cache") {
      return jsonResponse({ error: "Invalid target" }, 400, corsHeaders);
    }
    return jsonResponse({ ok: true, removed: clearHistory(dataDir, target) }, 200, corsHeaders);
  }

  if (url.pathname === "/api/events" && req.method === "GET") {
    const enc = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream({
      start(controller) {
        let closed = false;
        const push = () => {
          if (closed) return;
          try {
            controller.enqueue(enc.encode(`event: update\ndata: {"at":${Date.now()}}\n\n`));
          } catch {
            closed = true;
            cleanup();
          }
        };
        const hb = setInterval(() => {
          if (!closed) {
            try {
              controller.enqueue(enc.encode(": ping\n\n"));
            } catch {
              closed = true;
              cleanup();
            }
          }
        }, 15_000);
        subscribers.add(push);
        cleanup = () => {
          clearInterval(hb);
          subscribers.delete(push);
        };
        req.signal.addEventListener("abort", () => {
          closed = true;
          cleanup();
          try {
            controller.close();
          } catch {}
        });
        push();
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      headers: { ...corsHeaders, "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
    });
  }

  return jsonResponse({ error: "Not found" }, 404, corsHeaders);
}

async function serveUi(url: URL, host: string, uiDir: string, token: string): Promise<Response> {
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const uiOriginParam = url.searchParams.get("uiOrigin");
    let extraOrigin = "";
    if (uiOriginParam) {
      try {
        const parsed = new URL(uiOriginParam);
        if (["http:", "https:"].includes(parsed.protocol) && parsed.origin === uiOriginParam) {
          extraOrigin = parsed.origin;
        }
      } catch {}
    }
    const origins = [...new Set([`http://${host}`, ...(extraOrigin ? [extraOrigin] : [])])].join(" ");
    let html: string;
    try {
      html = readFileSync(join(uiDir, "index.html"), "utf8");
    } catch {
      html = "<!doctype html><title>Build required</title><p>Run <code>bun run build</code> to build the Guard UI.</p>";
    }
    const bootPayload = JSON.stringify({
      token,
      theme: url.searchParams.get("theme") || "",
      lang: url.searchParams.get("lang") || "",
      build: uiBuildHash(uiDir),
    }).replaceAll("<", "\\u003c");
    const nonce = randomBytes(16).toString("base64");
    html = html.replace("</head>", `<script nonce="${nonce}">window.__AGENT_AUTO_GUARD__=${bootPayload}</script></head>`);
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "content-security-policy": `default-src 'self' ${origins}; connect-src 'self' ${origins}; script-src 'self' ${origins} 'nonce-${nonce}'; style-src 'self' ${origins} 'unsafe-inline'; img-src 'self' ${origins} data:; object-src 'none'; base-uri 'none'; form-action 'none'`,
      },
    });
  }

  const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const filePath = resolve(uiDir, relPath);
  const rel = relative(uiDir, filePath);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return new Response("Not found", { status: 404 });
  const file = Bun.file(filePath);
  if (!(await file.exists())) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: {
      "content-type": MIME[extname(filePath)] ?? "application/octet-stream",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function startGuardServer(opts: ServerOptions = {}) {
  const port = opts.port ?? Number(process.env.AGENT_AUTO_GUARD_PORT || process.env.MAGPIE_GUARD_PORT || DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid port: ${port}`);
  const dataDir = opts.dataDir ?? resolveDataDir();
  const defaultUiDir = existsSync(join(import.meta.dir, "ui", "index.html"))
    ? join(import.meta.dir, "ui")
    : join(import.meta.dir, "..", "..", "dist", "ui");
  const uiDir = resolve(opts.uiDir ?? defaultUiDir);
  const token = deriveApiToken(dataDir);
  let digest = "";

  mkdirSync(auditDir(dataDir), { recursive: true, mode: 0o700 });

  const subscribers = new Set<() => void>();
  let watcher: FSWatcher | undefined;
  let notifyTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    watcher = watch(auditDir(dataDir), () => {
      if (notifyTimer) clearTimeout(notifyTimer);
      notifyTimer = setTimeout(() => {
        for (const fn of subscribers) fn();
      }, 150);
    });
  } catch {}

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    idleTimeout: 0,
    async fetch(req: Request, srv: ReturnType<typeof Bun.serve>): Promise<Response> {
      const url = new URL(req.url);
      const host = req.headers.get("host") ?? `127.0.0.1:${srv.port}`;

      if (url.pathname === "/_guard/health" && req.method === "GET") {
        digest ||= healthDigest(dataDir, srv.port ?? port);
        return jsonResponse({
          app: "agent-auto-guard",
          protocol: PROTOCOL_VERSION,
          configuration: digest,
          port: srv.port,
          build: uiBuildHash(uiDir),
        });
      }

      if (url.pathname.startsWith("/api/")) {
        const origin = req.headers.get("origin");
        if (!isAllowedOrigin(origin, host)) return jsonResponse({ error: "Forbidden origin" }, 403);
        const corsHeaders: Record<string, string> = origin
          ? { "access-control-allow-origin": origin, vary: "Origin" }
          : {};
        if (req.method === "OPTIONS") {
          return new Response(null, {
            status: 204,
            headers: {
              ...corsHeaders,
              "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
              "access-control-allow-headers": "Authorization, Content-Type",
            },
          });
        }
        const authHeader = req.headers.get("authorization") ?? "";
        const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : (url.searchParams.get("token") ?? "");
        if (!tokenMatches(bearer, token)) return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
        try {
          return await handleApi(req, url, dataDir, corsHeaders, subscribers, opts.home);
        } catch (err) {
          return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 400, corsHeaders);
        }
      }

      if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
      return serveUi(url, host, uiDir, token);
    },
  });

  return {
    port: server.port,
    token,
    dataDir,
    async close() {
      if (notifyTimer) clearTimeout(notifyTimer);
      watcher?.close();
      server.stop(true);
    },
  };
}

export async function ensureSharedGuardServer(opts: ServerOptions = {}, retryMs = 1000) {
  const port = opts.port ?? Number(process.env.AGENT_AUTO_GUARD_PORT || process.env.MAGPIE_GUARD_PORT || DEFAULT_PORT);
  const dataDir = opts.dataDir ?? resolveDataDir();
  const expectedDigest = healthDigest(dataDir, port);

  let owned: Awaited<ReturnType<typeof startGuardServer>> | undefined;
  let stopped = false;
  let inflight: Promise<void> | undefined;

  const isHealthyOwner = async (): Promise<boolean> => {
    if (!port) return false;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/_guard/health`, {
        signal: AbortSignal.timeout(1000),
        redirect: "error",
      });
      if (!res.ok) return false;
      const body = (await res.json()) as { app?: string; protocol?: string; configuration?: string };
      return body.app === "agent-auto-guard" && body.protocol === PROTOCOL_VERSION && body.configuration === expectedDigest;
    } catch {
      return false;
    }
  };

  const ensure = async (): Promise<void> => {
    if (stopped || owned) return;
    if (await isHealthyOwner()) return;
    try {
      owned = await startGuardServer({ ...opts, port, dataDir });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "EADDRINUSE" && (await isHealthyOwner())) return;
      throw err;
    }
    if (stopped) {
      await owned.close();
      owned = undefined;
    }
  };

  const runEnsure = () => (inflight ??= ensure().finally(() => {
    inflight = undefined;
  }));

  await runEnsure();

  // If we attached to an existing owner (e.g. during a Magpie host reload),
  // periodically check health and take over ownership as soon as the old owner exits.
  const timer = setInterval(() => {
    void runEnsure().catch(() => {});
  }, retryMs);
  timer.unref();

  return {
    get port() {
      return owned?.port ?? port;
    },
    get role() {
      return owned ? ("owner" as const) : ("attached" as const);
    },
    async close() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      await inflight;
      await owned?.close();
      owned = undefined;
    },
  };
}
