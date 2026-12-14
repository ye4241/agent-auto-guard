import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureSharedGuardServer, startGuardServer } from "../src/server/index.ts";

describe("guard HTTP server", () => {
  test("enforces bearer auth and serves config/stats/audit endpoints", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "mg-srv-"));
    const homeDir = mkdtempSync(join(tmpdir(), "mg-home-"));
    // Seed existing user configs to ensure non-destructive install/uninstall
    mkdirSync(join(homeDir, ".pi", "agent"), { recursive: true });
    writeFileSync(join(homeDir, ".pi", "agent", "settings.json"), JSON.stringify({ extensions: ["-builtin:mcp"] }));
    mkdirSync(join(homeDir, ".codex"), { recursive: true });
    writeFileSync(
      join(homeDir, ".codex", "hooks.json"),
      JSON.stringify({ hooks: { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo user-hook" }] }] } }),
    );
    const srv = await startGuardServer({ port: 0, dataDir, home: homeDir });
    try {
      const base = `http://127.0.0.1:${srv.port}`;

      const health = await fetch(`${base}/_guard/health`);
      expect(health.status).toBe(200);
      const hJson = (await health.json()) as { app: string };
      expect(hJson.app).toBe("agent-auto-guard");

      const unauth = await fetch(`${base}/api/config`);
      expect(unauth.status).toBe(401);

      const headers = { Authorization: `Bearer ${srv.token}`, "Content-Type": "application/json" };
      const putRes = await fetch(`${base}/api/config`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          baseUrl: "https://example.test/",
          model: "cloudflare/clef-flash",
          thresholds: { askScore: 2.0, denyScore: 2.3 },
          agents: { agy: true, pi: true, codex: true, dsh: true },
          retention: { days: 7, maxMb: 128 },
        }),
      });
      expect(putRes.status).toBe(200);
      const cfg = (await putRes.json()) as {
        effective: {
          model: string;
          thresholds: { askScore: number };
          agents: Record<string, boolean>;
          retention: { days: number; maxMb: number };
        };
        agentStatus: Record<string, { installed: boolean }>;
      };
      expect(cfg.effective.model).toBe("cloudflare/clef-flash");
      expect(cfg.effective.thresholds.askScore).toBe(2.0);
      expect(cfg.effective.agents.agy).toBe(true);
      expect(cfg.effective.agents.pi).toBe(true);
      expect(cfg.effective.agents.dsh).toBe(true);
      expect(cfg.effective.agents.cursor).toBe(false);
      expect(cfg.effective.agents.claude).toBe(false);
      expect(cfg.effective.retention.days).toBe(7);
      expect(cfg.effective.retention.maxMb).toBe(128);
      expect(cfg.agentStatus.agy?.installed).toBe(true);
      expect(cfg.agentStatus.pi?.installed).toBe(true);
      expect(cfg.agentStatus.codex?.installed).toBe(true);
      expect(cfg.agentStatus.dsh?.installed).toBe(true);
      expect(existsSync(join(homeDir, ".gemini", "config", "plugins", "agent-auto-guard", "hooks.json"))).toBe(true);
      expect(existsSync(join(homeDir, ".dsh", "hooks.json"))).toBe(true);
      // Must NOT touch ~/.gemini/antigravity-cli/settings.json (uses PreToolUse permissionOverrides instead)
      expect(existsSync(join(homeDir, ".gemini", "antigravity-cli", "settings.json"))).toBe(false);

      // Turning agents back off removes only agent-auto-guard entries and preserves user config
      const offRes = await fetch(`${base}/api/config`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ agents: { agy: false, pi: false, codex: false, dsh: false } }),
      });
      expect(offRes.status).toBe(200);
      const offCfg = (await offRes.json()) as { agentStatus: Record<string, { installed: boolean }> };
      expect(offCfg.agentStatus.agy?.installed).toBe(false);
      expect(offCfg.agentStatus.pi?.installed).toBe(false);
      expect(offCfg.agentStatus.codex?.installed).toBe(false);
      expect(offCfg.agentStatus.dsh?.installed).toBe(false);
      const piSettings = JSON.parse(readFileSync(join(homeDir, ".pi", "agent", "settings.json"), "utf8")) as {
        extensions: string[];
      };
      expect(piSettings.extensions).toEqual(["-builtin:mcp"]);
      const codexHooks = JSON.parse(readFileSync(join(homeDir, ".codex", "hooks.json"), "utf8")) as {
        hooks: { PreToolUse: unknown[] };
      };
      expect(codexHooks.hooks.PreToolUse.length).toBe(1);

      const statsRes = await fetch(`${base}/api/stats?days=7`, { headers });
      expect(statsRes.status).toBe(200);

      // Invalid baseUrl must be rejected before persisting
      const badRes = await fetch(`${base}/api/config`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ baseUrl: "http://untrusted.example.com" }),
      });
      expect(badRes.status).toBe(400);
      const afterBad = (await (await fetch(`${base}/api/config`, { headers })).json()) as {
        effective: { baseUrl: string };
      };
      expect(afterBad.effective.baseUrl).toBe("https://example.test/");
    } finally {
      await srv.close();
      rmSync(dataDir, { recursive: true, force: true });
      rmSync(homeDir, { recursive: true, force: true });
    }
  });

  test("ensureSharedGuardServer takes over ownership when previous owner exits", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "mg-takeover-"));
    const first = await startGuardServer({ port: 0, dataDir });
    const port = first.port!;
    const second = await ensureSharedGuardServer({ port, dataDir }, 50);
    try {
      expect(second.role).toBe("attached");
      await first.close();

      // Wait for takeover loop to bind the port
      let tookOver = false;
      for (let i = 0; i < 30; i++) {
        if (second.role === "owner") {
          tookOver = true;
          break;
        }
        await Bun.sleep(40);
      }
      expect(tookOver).toBe(true);

      const health = await fetch(`http://127.0.0.1:${port}/_guard/health`);
      expect(health.status).toBe(200);
    } finally {
      await second.close();
      await first.close().catch(() => {});
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
