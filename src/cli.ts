#!/usr/bin/env bun
import { computeAuditStats, resolveEffectiveConfig } from "./core/index.ts";
import { runPreToolGuard } from "./adapters/runner.ts";
import { DEFAULT_PORT, startGuardServer } from "./server/index.ts";

const args = process.argv.slice(2);
const cmd = args[0] ?? "start";

function flag(name: string): string | undefined {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
}

if (cmd === "start" || cmd === "serve") {
  const port = flag("--port")
    ? Number(flag("--port"))
    : Number(process.env.AGENT_AUTO_GUARD_PORT || process.env.MAGPIE_GUARD_PORT || DEFAULT_PORT);
  const dataDir = flag("--data-dir");
  const srv = await startGuardServer({ port, dataDir });
  console.log(`agent-auto-guard UI listening on http://127.0.0.1:${srv.port}/`);
  console.log(`Data directory: ${srv.dataDir}`);
  process.on("SIGINT", async () => {
    await srv.close();
    process.exit(0);
  });
} else if (cmd === "check") {
  const tool = args[1] ?? "run_command";
  const command = args.slice(2).join(" ");
  if (!command) {
    console.error("Usage: agent-auto-guard check <tool> <command-or-input>");
    process.exit(2);
  }
  const config = resolveEffectiveConfig();
  const { assessment } = await runPreToolGuard(
    {
      agent: "cli",
      sessionId: "cli-check",
      cwd: process.cwd(),
      tool,
      toolInput: tool === "run_command" ? { CommandLine: command } : { input: command },
    },
    { config },
  );
  console.log(JSON.stringify(assessment, null, 2));
} else if (cmd === "stats") {
  const days = Number(flag("--days") || 7);
  const config = resolveEffectiveConfig();
  console.log(JSON.stringify(computeAuditStats(config.dataDir, days), null, 2));
} else {
  console.log(`agent-auto-guard — Multi-agent auto-approval guard & audit dashboard

Commands:
  start [--port ${DEFAULT_PORT}] [--data-dir <dir>]   Start the local Guard UI & API server
  check <tool> <command>                    Evaluate a single tool call against System One
  stats [--days 7]                          Print audit summary statistics
`);
}
