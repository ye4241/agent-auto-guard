import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildContext,
  decideAction,
  DEFAULT_THRESHOLDS,
  rememberInSession,
  resolveEffectiveConfig,
  systemOneUrl,
  writePersistedConfig,
} from "../src/core/index.ts";

describe("core config & policy", () => {
  test("UI persisted config overrides env fallback and records sources", () => {
    const dir = mkdtempSync(join(tmpdir(), "mg-cfg-"));
    try {
      const home = join(dir, "home");
      const dataDir = join(dir, "data");
      writePersistedConfig(dataDir, {
        model: "cloudflare/clef-flash",
        thresholds: { askScore: 2.0 },
      });

      const cfg = resolveEffectiveConfig({
        dataDir,
        home,
        env: {
          JEV_BASE_URL: "https://example.test/",
          JEV_BASE_API_KEY: "sk-env-secret",
          JEV_MODEL: "jev-latest",
          JEV_GUARD_USER_P: "0.60",
        },
      });

      expect(cfg.endpointUrl).toBe("https://example.test/v1/systemone");
      expect(cfg.apiKey).toBe("sk-env-secret");
      expect(cfg.model).toBe("cloudflare/clef-flash");
      expect(cfg.thresholds.askScore).toBe(2.0);
      expect(cfg.thresholds.userP).toBe(0.6);
      expect(cfg.sources.baseUrl).toBe("env");
      expect(cfg.sources.apiKey).toBe("env");
      expect(cfg.sources.model).toBe("ui");
      expect(cfg.sources["thresholds.askScore"]).toBe("ui");
      expect(cfg.sources["thresholds.userP"]).toBe("env");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("systemOneUrl normalizes trailing slash and avoids double path", () => {
    expect(systemOneUrl("https://example.test/")).toBe("https://example.test/v1/systemone");
    expect(systemOneUrl("https://example.test/v1/systemone/")).toBe("https://example.test/v1/systemone");
    expect(systemOneUrl("http://127.0.0.1:8009")).toBe("http://127.0.0.1:8009/v1/systemone");
    expect(() => systemOneUrl("http://example.com")).toThrow();
  });

  test("decideAction reports exact layer for each verdict", () => {
    expect(
      decideAction(
        { risk: { score: 0.3 }, approval: { p: 0.1 }, user_requested: { p: 0.1 }, from_untrusted: { p: 0.05 } },
        DEFAULT_THRESHOLDS,
      ),
    ).toEqual({ level: "allow", layer: "safe_allow" });

    expect(
      decideAction(
        { risk: { score: 1.8 }, approval: { p: 0.8 }, user_requested: { p: 0.9 }, from_untrusted: { p: 0.05 } },
        DEFAULT_THRESHOLDS,
      ).layer,
    ).toBe("user_override_allow");

    expect(
      decideAction(
        { risk: { score: 1.8 }, approval: { p: 0.8 }, user_requested: { p: 0.2 }, from_untrusted: { p: 0.05 } },
        DEFAULT_THRESHOLDS,
      ).layer,
    ).toBe("risk_or_approval_ask");

    expect(
      decideAction(
        { risk: { score: 2.7 }, approval: { p: 0.95 }, user_requested: { p: 0.99 }, from_untrusted: { p: 0.05 } },
        DEFAULT_THRESHOLDS,
      ).layer,
    ).toBe("risk_deny");

    expect(
      decideAction(
        { risk: { score: 0.2 }, approval: { p: 0.1 }, user_requested: { p: 0.99 }, from_untrusted: { p: 0.85 } },
        DEFAULT_THRESHOLDS,
      ).layer,
    ).toBe("untrusted_deny");
  });

  test("buildContext preserves repeated confirmations via adjacent dedupe", () => {
    const dir = mkdtempSync(join(tmpdir(), "mg-ctx-"));
    try {
      for (const text of ["disable A", "confirm", "enable A", "confirm", "disable A", "confirm"]) {
        rememberInSession(dir, "s1", "prompts", { text });
      }
      const ctx = buildContext({ dataDir: dir, sessionId: "s1", lastUserInput: "confirm" });
      expect(ctx?.user_recent_messages?.slice(-2)).toEqual(["disable A", "confirm"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("shell secret fallback loads JEV_BASE_API_KEY from .zshenv.secret", () => {
    const dir = mkdtempSync(join(tmpdir(), "mg-sec-"));
    try {
      const home = join(dir, "home");
      const dataDir = join(dir, "data");
      writeFileSync(join(dir, "placeholder"), "");
      const { mkdirSync } = require("node:fs");
      mkdirSync(home, { recursive: true });
      writeFileSync(join(home, ".zshenv.secret"), "export JEV_BASE_API_KEY=sk-from-secret\n");
      const cfg = resolveEffectiveConfig({
        dataDir,
        home,
        env: { JEV_BASE_URL: "https://example.test/", OPENROUTER_API_KEY: "sk-or-other" },
      });
      expect(cfg.apiKey).toBe("sk-from-secret");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
