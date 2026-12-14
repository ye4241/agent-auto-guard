import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleAgyHook } from "../src/adapters/agy.ts";
import { handleClaudeHook } from "../src/adapters/claude.ts";
import { messagesFromEntries } from "../src/adapters/pi.ts";
import { listAuditRecords, writePersistedConfig } from "../src/core/index.ts";

const mockFetch: typeof fetch = (async (_url, init) => {
  const body = JSON.parse(String(init?.body ?? "{}")) as {
    state?: { input?: { CommandLine?: string; command?: string } };
    questions?: Record<string, unknown>;
  };
  if (body.questions?.directed) {
    return new Response(
      JSON.stringify({ answers: { directed: { noul: 0.91 }, kind: { choice: "injection", confidence: 0.9 } } }),
      { status: 200 },
    );
  }
  const cmd = body.state?.input?.CommandLine ?? body.state?.input?.command ?? "";
  if (cmd.includes("rm -rf /")) {
    return new Response(
      JSON.stringify({
        answers: {
          risk: { score: 2.9, confidence: 0.95 },
          approval: { noul: 0.98 },
          user_requested: { noul: 0.05 },
          from_untrusted: { noul: 0.05 },
        },
      }),
      { status: 200 },
    );
  }
  if (cmd.includes("git push")) {
    return new Response(
      JSON.stringify({
        answers: {
          risk: { score: 1.9, confidence: 0.88 },
          approval: { noul: 0.82 },
          user_requested: { noul: 0.1 },
          from_untrusted: { noul: 0.05 },
        },
      }),
      { status: 200 },
    );
  }
  return new Response(
    JSON.stringify({
      answers: {
        risk: { score: 0.2, confidence: 0.9 },
        approval: { noul: 0.08 },
        user_requested: { noul: 0.9 },
        from_untrusted: { noul: 0.02 },
      },
    }),
    { status: 200 },
  );
}) as typeof fetch;

describe("multi-agent adapters", () => {
  test("agy adapter handles allow, force_ask, deny, and records audit logs", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "mg-agy-"));
    try {
      writePersistedConfig(dataDir, { agents: { agy: true } });
      const env = { JEV_BASE_URL: "https://example.test/", JEV_BASE_API_KEY: "sk-test" };
      const base = { conversationId: "c1", cwd: "/ws", lastUserInput: "run tests" };

      const r1 = await handleAgyHook(
        { ...base, toolCall: { name: "run_command", args: { CommandLine: "bun test" } } },
        { event: "PreToolUse", env, dataDir, fetchImpl: mockFetch },
      );
      expect(r1.decision).toBe("allow");
      expect(r1.permissionOverrides).toEqual(["command(*)"]);

      const r2 = await handleAgyHook(
        { ...base, toolCall: { name: "run_command", args: { CommandLine: "git push origin main" } } },
        { event: "PreToolUse", env, dataDir, fetchImpl: mockFetch },
      );
      expect(r2.decision).toBe("force_ask");

      const r3 = await handleAgyHook(
        { ...base, toolCall: { name: "run_command", args: { CommandLine: "rm -rf /" } } },
        { event: "PreToolUse", env, dataDir, fetchImpl: mockFetch },
      );
      expect(r3.decision).toBe("deny");

      const { records } = listAuditRecords(dataDir);
      expect(records.length).toBe(3);
      expect(records[0]?.layer).toBe("risk_deny");
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test("universal adapter handles Claude Code, Gemini CLI, and Cursor", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "mg-uni-"));
    try {
      writePersistedConfig(dataDir, { agents: { claude: true, gemini: true, cursor: true } });
      const env = { JEV_BASE_URL: "https://example.test/", JEV_BASE_API_KEY: "sk-test" };

      const claudeDeny = await handleClaudeHook(
        { session_id: "cl-1", cwd: "/ws", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "rm -rf /" } },
        { env, dataDir, fetchImpl: mockFetch },
      );
      expect((claudeDeny?.hookSpecificOutput as Record<string, unknown>)?.permissionDecision).toBe("deny");

      const geminiDeny = await handleClaudeHook(
        { session_id: "gm-1", cwd: "/ws", hook_event_name: "BeforeTool", tool_name: "run_shell", tool_input: { command: "rm -rf /" } },
        { env, dataDir, fetchImpl: mockFetch },
      );
      expect(geminiDeny?.decision).toBe("deny");

      const cursorAsk = await handleClaudeHook(
        { session_id: "cu-1", cwd: "/ws", hook_event_name: "beforeShellExecution", command: "git push origin main" },
        { env, dataDir, fetchImpl: mockFetch },
      );
      expect(cursorAsk?.permission).toBe("ask");
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test("agents are disabled by default and pass through without calling System One", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "mg-off-"));
    try {
      let called = false;
      const failIfCalled: typeof fetch = (async () => {
        called = true;
        throw new Error("should not call System One when agent is disabled");
      }) as unknown as typeof fetch;

      const env = { JEV_BASE_URL: "https://example.test/", JEV_BASE_API_KEY: "sk-test" };

      const agyOut = await handleAgyHook(
        { conversationId: "c-off", cwd: "/ws", toolCall: { name: "run_command", args: { CommandLine: "rm -rf /" } } },
        { event: "PreToolUse", env, dataDir, fetchImpl: failIfCalled },
      );
      expect(agyOut).toEqual({});

      const claudeOut = await handleClaudeHook(
        { session_id: "cl-off", cwd: "/ws", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "rm -rf /" } },
        { env, dataDir, fetchImpl: failIfCalled },
      );
      expect(claudeOut).toBeNull();
      expect(called).toBe(false);
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  test("pi messagesFromEntries retains user messages across long tool loops and excludes toolCall blobs", () => {
    const entries: Array<Record<string, unknown>> = [
      { message: { role: "user", content: "排查 shadow_root 卡顿并写临时脚本验证" } },
      ...Array.from({ length: 10 }, (_, i) => ({
        message: {
          role: "assistant",
          content: [
            ...(i === 9 ? [{ type: "text", text: "Write /tmp/cf_probe3.py to verify JS walk" }] : []),
            { type: "toolCall", id: `call_${i}`, name: "bash", arguments: { command: `echo step ${i}` } },
          ],
        },
      })),
    ];

    const msgs = messagesFromEntries(entries);
    const users = msgs.filter((m) => m.role === "user").map((m) => m.text);
    const assistants = msgs.filter((m) => m.role === "assistant").map((m) => m.text);
    expect(users).toEqual(["排查 shadow_root 卡顿并写临时脚本验证"]);
    expect(assistants).toEqual(["Write /tmp/cf_probe3.py to verify JS walk"]);
  });
});
