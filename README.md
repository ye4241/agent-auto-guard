# agent-auto-guard

[![npm version](https://img.shields.io/npm/v/agent-auto-guard)](https://www.npmjs.com/package/agent-auto-guard)
[![CI](https://github.com/ye4241/agent-auto-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/ye4241/agent-auto-guard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**English** | [简体中文](./README.zh-Hans.md)

Standalone multi-agent auto-approval guard, hook manager, and live audit dashboard — works independently via CLI / browser UI and embeds natively as a **Magpie** page plugin.

Supports any System One–compatible decision model (**Jev**, **Clef**, **Clef-Flash**, **Tev1**, **Nimble**, **OpenRouter**, or self-hosted endpoints) and manages native hooks/extensions across **Antigravity**, **Pi**, **Claude Code**, **Codex**, **DeepSeek Harness (`dsh`)**, **Copilot CLI**, **Gemini CLI**, **Cursor**, and **OpenCode**.

## Features

- **Standalone First, Magpie Native**: Run `agent-auto-guard start` directly at `http://127.0.0.1:4729/`, or install into Magpie as a native page plugin that automatically matches Magpie's theme and language.
- **One-Click Non-Destructive Agent Wiring**: Toggle any agent on/off in Settings to automatically wire or cleanly remove its native hook/extension without touching unrelated user configs (Antigravity uses per-call `permissionOverrides` with zero `settings.json` edits).
- **UI Configuration with Env Fallback**: Configure endpoint, API key, model, audit layers, thresholds, and retention in `~/.config/agent-auto-guard/config.json`; blank fields fall back to environment variables (`AUTO_GUARD_*` or `JEV_*`).
- **Live Audit & What-If Simulator**: Inspect day-grouped audit logs, sessions, 4-dimension scores, and simulate threshold changes against real history before saving.

## Installation

### 1. Standalone CLI / Web UI

```bash
# Run directly from npm
npx agent-auto-guard start      # or: bunx agent-auto-guard start

# Or install globally
npm install -g agent-auto-guard # or: bun add -g agent-auto-guard
agent-auto-guard start          # opens local dashboard on http://127.0.0.1:4729/
```

Once running, open **Settings** in the UI to toggle any installed agent on or off — `agent-auto-guard` automatically wires or removes its hook/extension.

### 2. Via Agent CLI / TUI

#### Magpie
```bash
magpie plugin add agent-auto-guard
```

#### Antigravity (`agy`)
```bash
agy plugin install https://github.com/ye4241/agent-auto-guard
```
Or toggle **Antigravity** in the `agent-auto-guard` Settings UI.

#### Pi (`pi`)
Toggle **Pi** on in the `agent-auto-guard` Settings UI (automatically wires `~/.pi/agent/settings.json`), or install from a global npm install:
```bash
pi install "$(npm root -g)/agent-auto-guard/packages/pi"
```

#### Claude Code
In Claude Code TUI:
```text
/plugin marketplace add ye4241/agent-auto-guard
/plugin install agent-auto-guard
```

#### Codex
```bash
codex plugin marketplace add ye4241/agent-auto-guard
# Then enable and trust hooks in Codex (/hooks or Settings > Hooks)
```

#### Gemini CLI
```bash
gemini extensions install https://github.com/ye4241/agent-auto-guard
```
Or toggle **Gemini CLI** in the Settings UI (`~/.gemini/settings.json`).

#### DeepSeek Harness (`dsh`) / Cursor / Copilot CLI / OpenCode
- **DeepSeek Harness (`dsh`)**: toggle **DeepSeek Harness** in Settings UI (`~/.dsh/hooks.json`), or point `@deepseek-ai/dsh-hooks-claude-code` at `.claude-plugin/hooks/hooks.json`.
- **Cursor**: toggle **Cursor** in Settings UI (`~/.cursor/hooks.json`), or load `.cursor-plugin/`.
- **Copilot CLI**: toggle **Copilot CLI** in Settings UI (`~/.copilot/hooks.json`).
- **OpenCode**: toggle **OpenCode** in Settings UI (`~/.config/opencode/plugins/agent-auto-guard.mjs`).

## Configuration

| Environment Variable | Fallback | Default | Description |
|---|---|---|---|
| `AUTO_GUARD_BASE_URL` | `JEV_BASE_URL` | — | System One–compatible base URL |
| `AUTO_GUARD_API_KEY` | `JEV_BASE_API_KEY` / `JEV_API_KEY` | — | API key |
| `AUTO_GUARD_MODEL` | `JEV_MODEL` | `jev-latest` | Decision model ID |
| `AGENT_AUTO_GUARD_PORT` | `MAGPIE_GUARD_PORT` | `4729` | Local dashboard service port |
| `AGENT_AUTO_GUARD_DATA_DIR` | `MAGPIE_GUARD_DATA_DIR` | `~/.config/agent-auto-guard` | Config, audit logs, and cache directory |

## Local Development

```bash
git clone https://github.com/ye4241/agent-auto-guard.git
cd agent-auto-guard
bun install
bun run check   # typecheck + test + build
bun start       # start standalone UI on http://127.0.0.1:4729/

# Optional: link local checkout into Magpie or Antigravity
magpie plugin add "$(pwd)"
agy plugin install "$(pwd)"
```

## Credits

Policy design and System One question taxonomy inspired by [leepokai/jev-guard](https://github.com/leepokai/jev-guard) (MIT) and Magpie page plugin integration patterns from [@magpie-community/page-fingerprint](https://github.com/magpie-community/plugins).
