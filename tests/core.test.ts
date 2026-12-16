import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendAuditRecord,
  buildContext,
  computeAuditStats,
  decideAction,
  DEFAULT_THRESHOLDS,
  listAuditRecords,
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

    expect(
      decideAction(
        { risk: { score: 0.02 }, approval: { p: 0.85 }, user_requested: { p: 0.2 }, from_untrusted: { p: 0.1 } },
        DEFAULT_THRESHOLDS,
      ),
    ).toEqual({ level: "allow", layer: "safe_allow" });

    expect(
      decideAction(
        { risk: { score: 1.0 }, approval: { p: 0.83 }, user_requested: { p: 0.4 }, from_untrusted: { p: 0.1 } },
        DEFAULT_THRESHOLDS,
      ),
    ).toEqual({ level: "allow", layer: "safe_allow" });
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

  test("readTranscript/buildContext ignores agy GENERIC tool output, cleans USER_REQUEST, and inherits parent prompts for subagents", () => {
    const dir = mkdtempSync(join(tmpdir(), "mg-agy-ctx-"));
    try {
      const parentId = "1377d445-e7b5-4e72-928f-982c6ca95123";
      rememberInSession(dir, parentId, "prompts", { text: "帮我停用卸载 paseo" });
      rememberInSession(dir, parentId, "prompts", { text: "确认，多 agent 并行" });

      const mainTranscript = join(dir, "main.jsonl");
      writeFileSync(
        mainTranscript,
        [
          JSON.stringify({
            type: "USER_INPUT",
            source: "USER_EXPLICIT",
            content:
              "<USER_REQUEST>\n优化一下，用 main 分支\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-12-14\n</ADDITIONAL_METADATA>",
          }),
          JSON.stringify({
            type: "PLANNER_RESPONSE",
            source: "MODEL",
            thinking: "Switch to main and remove obsolete patch file",
            tool_calls: [{ name: "run_command" }],
          }),
          JSON.stringify({
            type: "GENERIC",
            source: "MODEL",
            content: "Created At: 2026-12-14\nCommand exited with code 0\nOK",
          }),
          JSON.stringify({
            type: "SYSTEM_MESSAGE",
            source: "SYSTEM",
            content:
              "The following is a <SYSTEM_MESSAGE>\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-15T08:51:10Z sender=" +
              parentId +
              '/task-645 priority=MESSAGE_PRIORITY_HIGH content=Task id "' +
              parentId +
              '/task-645" finished with result:\nCommand exited with code 0\n</SYSTEM_MESSAGE>',
          }),
        ].join("\n") + "\n",
      );

      const mainCtx = buildContext({
        dataDir: dir,
        sessionId: "main-s1",
        transcriptPath: mainTranscript,
        lastUserInput: "优化一下，用 main 分支",
      });
      expect(mainCtx?.user_recent_messages).toEqual(["优化一下，用 main 分支"]);
      expect(mainCtx?.assistant_intent).toBe("Switch to main and remove obsolete patch file");

      // Session prompts overlapping with transcript should not produce [A, B, A, B] duplicates
      rememberInSession(dir, "dup-s1", "prompts", { text: "msg A" });
      rememberInSession(dir, "dup-s1", "prompts", { text: "msg B" });
      const dupTranscript = join(dir, "dup.jsonl");
      writeFileSync(
        dupTranscript,
        [
          JSON.stringify({ type: "USER_INPUT", source: "USER_EXPLICIT", content: "msg A" }),
          JSON.stringify({ type: "PLANNER_RESPONSE", source: "MODEL", thinking: "Plan step 1" }),
          JSON.stringify({ type: "USER_INPUT", source: "USER_EXPLICIT", content: "msg B" }),
          JSON.stringify({ type: "PLANNER_RESPONSE", source: "MODEL", thinking: "Plan step 2" }),
        ].join("\n") + "\n",
      );
      const dupCtx = buildContext({
        dataDir: dir,
        sessionId: "dup-s1",
        transcriptPath: dupTranscript,
        lastUserInput: "msg B",
      });
      expect(dupCtx?.user_recent_messages).toEqual(["msg A", "msg B"]);
      expect(dupCtx?.assistant_intent).toBe("Plan step 1\n\nPlan step 2");

      const subTranscript = join(dir, "sub.jsonl");
      writeFileSync(
        subTranscript,
        [
          JSON.stringify({
            type: "SYSTEM_MESSAGE",
            source: "SYSTEM",
            content:
              "The following is a <SYSTEM_MESSAGE>\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-14T00:48:26Z sender=" +
              parentId +
              " priority=MESSAGE_PRIORITY_HIGH content=清理远端 paseo 转发入口\n</SYSTEM_MESSAGE>",
          }),
          JSON.stringify({
            type: "GENERIC",
            source: "MODEL",
            content: "Command exited with code 0",
          }),
        ].join("\n") + "\n",
      );

      const subCtx = buildContext({
        dataDir: dir,
        sessionId: "sub-s1",
        transcriptPath: subTranscript,
      });
      expect(subCtx?.user_recent_messages).toEqual(["帮我停用卸载 paseo", "确认，多 agent 并行"]);
      expect(subCtx?.assistant_intent).toBe("清理远端 paseo 转发入口");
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

  test("audit listing and stats do not truncate at 500 records and support 1-day hourly buckets", () => {
    const dir = mkdtempSync(join(tmpdir(), "mg-500-"));
    try {
      const now = Date.now();
      for (let i = 0; i < 520; i++) {
        appendAuditRecord(dir, {
          id: `r-${i}`,
          timestamp: new Date(now - i * 1000).toISOString(),
          at: now - i * 1000,
          agent: "agy",
          sessionId: "s-bulk",
          stage: "PreToolUse",
          layer: "safe_allow",
          decision: "allow",
          effectiveAction: "allow",
          reason: "ok",
          latencyMs: 10,
          scores: { risk: 0.1, approval: 0.1 },
          inspected: { tool: "run_command", commandOrTarget: `echo ${i}` },
        });
      }

      const all = listAuditRecords(dir, { days: 1, limit: 0 });
      expect(all.total).toBe(520);
      expect(all.records.length).toBe(520);

      const page = listAuditRecords(dir, { days: 1, limit: 150 });
      expect(page.total).toBe(520);
      expect(page.records.length).toBe(150);

      const stats1d = computeAuditStats(dir, 1);
      expect(stats1d.total).toBe(520);
      expect(stats1d.daily.length).toBe(24);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
