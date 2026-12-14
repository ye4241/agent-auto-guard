import { collectText, isAgentEnabled, resolveEffectiveConfig } from "../core/index.ts";
import { runPostToolGuard, runPreToolGuard } from "./runner.ts";

interface OpenCodePluginContext {
  directory?: string;
}

interface OpenCodeToolBeforeInput {
  tool: string;
  sessionID?: string;
  callID?: string;
}

interface OpenCodeToolBeforeOutput {
  args?: unknown;
}

interface OpenCodeToolAfterOutput {
  output?: unknown;
}

export function createOpenCodePlugin(ctx: OpenCodePluginContext = {}) {
  return {
    "tool.execute.before": async (input: OpenCodeToolBeforeInput, output: OpenCodeToolBeforeOutput) => {
      const config = resolveEffectiveConfig();
      if (!isAgentEnabled(config, "opencode")) return;
      const { assessment } = await runPreToolGuard(
        {
          agent: "opencode",
          sessionId: input.sessionID ?? "opencode-session",
          cwd: ctx.directory ?? process.cwd(),
          tool: input.tool,
          toolInput: output.args,
        },
        { config },
      );
      if (assessment.level === "deny") {
        throw new Error(assessment.message);
      }
      if (assessment.level === "ask") {
        throw new Error(`${assessment.message} (requires explicit user confirmation)`);
      }
    },
    "tool.execute.after": async (input: OpenCodeToolBeforeInput, output: OpenCodeToolAfterOutput) => {
      const config = resolveEffectiveConfig();
      if (!isAgentEnabled(config, "opencode")) return;
      const text = collectText(output.output);
      if (!text) return;
      await runPostToolGuard(
        {
          agent: "opencode",
          sessionId: input.sessionID ?? "opencode-session",
          cwd: ctx.directory ?? process.cwd(),
          tool: input.tool,
          toolInput: undefined,
          text,
        },
        { config },
      );
    },
  };
}

export default createOpenCodePlugin;
