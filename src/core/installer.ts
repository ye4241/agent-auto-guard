import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { MANAGED_AGENTS } from "./config.ts";
import type { ManagedAgentKind } from "./types.ts";

const MARKERS = ["agent-auto-guard", "magpie-guard"] as const;
const hasMarker = (s: string) => MARKERS.some((m) => s.includes(m));

export interface AgentIntegrationStatus {
  agent: ManagedAgentKind;
  detected: boolean;
  installed: boolean;
  targetPath: string;
  error?: string;
}

export interface InstallerOptions {
  home?: string;
  packageRoot?: string;
  dataDir?: string;
}

export function resolvePackageRoot(): string {
  // When bundled into dist/plugin.js or dist/cli.js, import.meta.dir is <root>/dist
  if (existsSync(join(import.meta.dir, "adapters", "agy.mjs"))) {
    return resolve(import.meta.dir, "..");
  }
  // When running from src/core/installer.ts
  return resolve(import.meta.dir, "..", "..");
}

function adapterPath(root: string, file: string): string {
  return join(root, "dist", "adapters", file);
}

function readJsonObj(file: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeJsonAtomic(file: string, data: Record<string, unknown>): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

function quoteCmd(p: string): string {
  return `"${p.replaceAll('"', '\\"')}"`;
}

function isOurHookEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  const obj = entry as Record<string, unknown>;
  if (typeof obj.command === "string" && hasMarker(obj.command)) return true;
  if (Array.isArray(obj.hooks)) {
    return obj.hooks.some(
      (h) =>
        h &&
        typeof h === "object" &&
        typeof (h as Record<string, unknown>).command === "string" &&
        hasMarker(String((h as Record<string, unknown>).command)),
    );
  }
  return false;
}

function hasOurHooksInFile(file: string, events: string[]): boolean {
  if (!existsSync(file)) return false;
  const json = readJsonObj(file);
  const hooks = json.hooks as Record<string, unknown> | undefined;
  if (!hooks || typeof hooks !== "object") return false;
  return events.some((ev) => Array.isArray(hooks[ev]) && (hooks[ev] as unknown[]).some(isOurHookEntry));
}

function upsertNestedHooks(
  file: string,
  specs: Array<{ event: string; matcher?: string; command: string; timeout?: number }>,
  enable: boolean,
): void {
  if (!enable && !existsSync(file)) return;
  const json = readJsonObj(file);
  const hooks =
    json.hooks && typeof json.hooks === "object" && !Array.isArray(json.hooks)
      ? ({ ...(json.hooks as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  for (const spec of specs) {
    const existing = Array.isArray(hooks[spec.event]) ? (hooks[spec.event] as unknown[]) : [];
    const cleaned = existing.filter((item) => !isOurHookEntry(item));
    if (enable) {
      const entry: Record<string, unknown> = {
        ...(spec.matcher !== undefined ? { matcher: spec.matcher } : {}),
        hooks: [
          {
            type: "command",
            command: spec.command,
            timeout: spec.timeout ?? 25,
          },
        ],
      };
      cleaned.push(entry);
    }
    if (cleaned.length > 0) hooks[spec.event] = cleaned;
    else delete hooks[spec.event];
  }

  if (Object.keys(hooks).length > 0) json.hooks = hooks;
  else delete json.hooks;
  writeJsonAtomic(file, json);
}

function upsertCursorHooks(file: string, adapterFile: string, enable: boolean): void {
  if (!enable && !existsSync(file)) return;
  const json = readJsonObj(file);
  if (enable && json.version === undefined) json.version = 1;
  const hooks =
    json.hooks && typeof json.hooks === "object" && !Array.isArray(json.hooks)
      ? ({ ...(json.hooks as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  const events = [
    "beforeShellExecution",
    "beforeMCPExecution",
    "preToolUse",
    "postToolUse",
    "beforeSubmitPrompt",
  ];
  for (const ev of events) {
    const existing = Array.isArray(hooks[ev]) ? (hooks[ev] as unknown[]) : [];
    const cleaned = existing.filter((item) => !isOurHookEntry(item));
    if (enable) {
      cleaned.push({ command: `node ${quoteCmd(adapterFile)} --event ${ev}` });
    }
    if (cleaned.length > 0) hooks[ev] = cleaned;
    else delete hooks[ev];
  }
  json.hooks = hooks;
  writeJsonAtomic(file, json);
}

function targetForAgent(agent: ManagedAgentKind, home: string): { detected: boolean; targetPath: string } {
  switch (agent) {
    case "agy":
      return {
        detected:
          existsSync(join(home, ".gemini", "config")) ||
          existsSync(join(home, ".gemini", "antigravity-cli")),
        targetPath: join(home, ".gemini", "config", "plugins", "agent-auto-guard"),
      };
    case "pi":
      return {
        detected: existsSync(join(home, ".pi", "agent")),
        targetPath: join(home, ".pi", "agent", "settings.json"),
      };
    case "claude":
      return {
        detected: existsSync(join(home, ".claude")),
        targetPath: join(home, ".claude", "settings.json"),
      };
    case "codex":
      return {
        detected: existsSync(join(home, ".codex")),
        targetPath: join(home, ".codex", "hooks.json"),
      };
    case "dsh": {
      const dshRoot = process.env.DSH_HOME?.trim() || join(home, ".dsh");
      return {
        detected: existsSync(dshRoot),
        targetPath: join(dshRoot, "hooks.json"),
      };
    }
    case "copilot":
      return {
        detected: existsSync(join(home, ".copilot")),
        targetPath: join(home, ".copilot", "hooks.json"),
      };
    case "gemini":
      return {
        detected: existsSync(join(home, ".gemini", "settings.json")),
        targetPath: join(home, ".gemini", "settings.json"),
      };
    case "cursor":
      return {
        detected: existsSync(join(home, ".cursor")),
        targetPath: join(home, ".cursor", "hooks.json"),
      };
    case "opencode":
      return {
        detected: existsSync(join(home, ".config", "opencode")),
        targetPath: join(home, ".config", "opencode", "plugins", "agent-auto-guard.mjs"),
      };
  }
}

export function getAgentIntegrationStatus(
  agent: ManagedAgentKind,
  opts: InstallerOptions = {},
): AgentIntegrationStatus {
  const home = opts.home ?? homedir();
  const { detected, targetPath } = targetForAgent(agent, home);
  let installed = false;

  switch (agent) {
    case "agy":
      installed = existsSync(join(targetPath, "hooks.json"));
      break;
    case "pi": {
      if (existsSync(targetPath)) {
        const json = readJsonObj(targetPath);
        const exts = Array.isArray(json.extensions) ? json.extensions : [];
        installed = exts.some((x) => typeof x === "string" && hasMarker(x));
      }
      break;
    }
    case "claude":
    case "codex":
    case "dsh":
    case "copilot":
      installed = hasOurHooksInFile(targetPath, ["PreToolUse", "PostToolUse", "UserPromptSubmit"]);
      break;
    case "gemini":
      installed = hasOurHooksInFile(targetPath, ["BeforeTool", "AfterTool", "BeforeAgent"]);
      break;
    case "cursor":
      installed = hasOurHooksInFile(targetPath, ["beforeShellExecution", "beforeMCPExecution", "preToolUse"]);
      break;
    case "opencode":
      installed = existsSync(targetPath);
      break;
  }

  return { agent, detected, installed, targetPath };
}

export function getAllAgentIntegrationStatuses(
  opts: InstallerOptions = {},
): Record<ManagedAgentKind, AgentIntegrationStatus> {
  const out = {} as Record<ManagedAgentKind, AgentIntegrationStatus>;
  for (const agent of MANAGED_AGENTS) {
    out[agent] = getAgentIntegrationStatus(agent, opts);
  }
  return out;
}

export function syncAgentIntegration(
  agent: ManagedAgentKind,
  enable: boolean,
  opts: InstallerOptions = {},
): AgentIntegrationStatus {
  const home = opts.home ?? homedir();
  const root = opts.packageRoot ?? resolvePackageRoot();
  const { targetPath } = targetForAgent(agent, home);

  try {
    switch (agent) {
      case "agy": {
        if (!enable) {
          rmSync(targetPath, { recursive: true, force: true });
        } else {
          const agyScript = adapterPath(root, "agy.mjs");
          mkdirSync(targetPath, { recursive: true });
          writeFileSync(
            join(targetPath, "plugin.json"),
            `${JSON.stringify(
              {
                name: "agent-auto-guard",
                version: "0.1.0",
                description: "Multi-agent auto-approval guard managed by agent-auto-guard",
              },
              null,
              2,
            )}\n`,
            "utf8",
          );
          writeFileSync(
            join(targetPath, "hooks.json"),
            `${JSON.stringify(
              {
                "agent-auto-guard": {
                  PreToolUse: [
                    {
                      matcher: "*",
                      hooks: [
                        {
                          type: "command",
                          command: `node ${quoteCmd(agyScript)} --event PreToolUse`,
                          timeout: 25,
                        },
                      ],
                    },
                  ],
                  PostToolUse: [
                    {
                      matcher: "*",
                      hooks: [
                        {
                          type: "command",
                          command: `node ${quoteCmd(agyScript)} --event PostToolUse`,
                          timeout: 25,
                        },
                      ],
                    },
                  ],
                  PreInvocation: [
                    {
                      type: "command",
                      command: `node ${quoteCmd(agyScript)} --event PreInvocation`,
                      timeout: 25,
                    },
                  ],
                },
              },
              null,
              2,
            )}\n`,
            "utf8",
          );
        }
        break;
      }

      case "pi": {
        if (!enable && !existsSync(targetPath)) break;
        const piScript = adapterPath(root, "pi.mjs");
        const json = readJsonObj(targetPath);
        const existing = Array.isArray(json.extensions) ? (json.extensions as unknown[]) : [];
        const cleaned = existing.filter((x) => !(typeof x === "string" && hasMarker(x)));
        if (enable) cleaned.push(piScript);
        if (cleaned.length > 0) json.extensions = cleaned;
        else delete json.extensions;
        writeJsonAtomic(targetPath, json);
        break;
      }

      case "claude":
      case "codex":
      case "dsh":
      case "copilot": {
        const script = adapterPath(root, "claude.mjs");
        upsertNestedHooks(
          targetPath,
          [
            { event: "PreToolUse", matcher: "*", command: `node ${quoteCmd(script)} --agent ${agent} --event PreToolUse` },
            { event: "PostToolUse", matcher: "*", command: `node ${quoteCmd(script)} --agent ${agent} --event PostToolUse` },
            { event: "UserPromptSubmit", command: `node ${quoteCmd(script)} --agent ${agent} --event UserPromptSubmit` },
          ],
          enable,
        );
        break;
      }

      case "gemini": {
        const script = adapterPath(root, "claude.mjs");
        upsertNestedHooks(
          targetPath,
          [
            { event: "BeforeTool", matcher: "*", command: `node ${quoteCmd(script)} --event BeforeTool` },
            { event: "AfterTool", matcher: "*", command: `node ${quoteCmd(script)} --event AfterTool` },
            { event: "BeforeAgent", command: `node ${quoteCmd(script)} --event BeforeAgent` },
          ],
          enable,
        );
        break;
      }

      case "cursor": {
        const script = adapterPath(root, "claude.mjs");
        upsertCursorHooks(targetPath, script, enable);
        break;
      }

      case "opencode": {
        if (!enable) {
          if (existsSync(targetPath)) unlinkSync(targetPath);
        } else {
          const scriptUrl = pathToFileURL(adapterPath(root, "opencode.mjs")).href;
          mkdirSync(dirname(targetPath), { recursive: true });
          writeFileSync(targetPath, `export { default } from ${JSON.stringify(scriptUrl)};\n`, "utf8");
        }
        break;
      }
    }

    return getAgentIntegrationStatus(agent, opts);
  } catch (err) {
    return {
      ...getAgentIntegrationStatus(agent, opts),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
