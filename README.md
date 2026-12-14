# agent-auto-guard

**English** | [简体中文](./README.zh-Hans.md)

Standalone multi-agent auto-approval guard, hook manager, and live audit dashboard — works independently via CLI / browser UI and embeds natively as a **Magpie** page plugin.

Supports any System One–compatible decision model (**Jev**, **Clef**, **Clef-Flash**, **Tev1**, **Nimble**, **OpenRouter**, or self-hosted endpoints) and manages native hooks/extensions across **Antigravity**, **Pi**, **Claude Code**, **Codex**, **DeepSeek Harness (`dsh`)**, **Copilot CLI**, **Gemini CLI**, **Cursor**, and **OpenCode**.

## Features

- **Standalone First, Magpie Native**: Run `agent-auto-guard start` (or `bun start`) directly at `http://127.0.0.1:4729/`, or install into Magpie as a native page plugin that automatically matches Magpie's theme and language.
- **One-Click Non-Destructive Agent Wiring**: Toggle any agent on/off in Settings to automatically wire or cleanly remove its native hook/extension without touching unrelated user configs (Antigravity uses per-call `permissionOverrides` with zero `settings.json` edits).
- **UI Configuration with Env Fallback**: Configure endpoint, API key, model, audit layers, thresholds, and retention in `~/.config/agent-auto-guard/config.json`; blank fields fall back to environment variables (`AUTO_GUARD_*` or `JEV_*`).
- **Live Audit & What-If Simulator**: Inspect day-grouped audit logs, sessions, 4-dimension scores, and simulate threshold changes against real history before saving.

## Installation

### 1. Standalone CLI / Web UI

```bash
# Run directly from npm
npx agent-auto-guard start      # or: bunx agent-auto-guard start

# Or install globally
npm install -g agent-auto-guard
agent-auto-guard start          # opens local dashboard on http://127.0.0.1:4729/
```

Once running, open **Settings** in the UI to toggle any installed agent on or off — `agent-auto-guard` automatically wires or removes its hook/extension.

### 2. Via Agent CLI / TUI

#### Magpie
```bash
# Install from npm
magpie plugin add agent-auto-guard

# Or from a local checkout
magpie plugin add /path/to/agent-auto-guard
```

#### Antigravity (`agy`)
```bash
# Install from GitHub
agy plugin install https://github.com/ye4241/agent-auto-guard

# Or from a local checkout
agy plugin install /path/to/agent-auto-guard
```

#### Pi (`pi`)
```bash
pi install /path/to/agent-auto-guard/packages/pi
# Or load ad-hoc for one session
pi -e /path/to/agent-auto-guard/dist/adapters/pi.mjs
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

#### DeepSeek Harness (`dsh`)
Configure `@deepseek-ai/dsh-hooks-claude-code` to point at `.claude-plugin/hooks/hooks.json`, or toggle **DeepSeek Harness** on in the `agent-auto-guard` Settings UI (writes `~/.dsh/hooks.json`).

#### Cursor / Gemini CLI / Copilot CLI / OpenCode
- **Cursor**: load `.cursor-plugin/` or toggle **Cursor** in Settings UI (`~/.cursor/hooks.json`).
- **Gemini CLI**: install via `gemini-extension.json` or toggle **Gemini CLI** in Settings UI (`~/.gemini/settings.json`).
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
bun install
bun run check   # typecheck + test + build
bun start       # start standalone UI on http://127.0.0.1:4729/
```

## Credits

Policy design and System One question taxonomy inspired by [leepokai/jev-guard](https://github.com/leepokai/jev-guard) (MIT) and Magpie page plugin integration patterns from [@magpie-community/page-fingerprint](https://github.com/magpie-community/plugins).
