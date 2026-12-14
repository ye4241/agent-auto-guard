# agent-auto-guard

[![npm version](https://img.shields.io/npm/v/agent-auto-guard)](https://www.npmjs.com/package/agent-auto-guard)
[![CI](https://github.com/ye4241/agent-auto-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/ye4241/agent-auto-guard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[English](./README.md) | **简体中文**

独立运行的多 Agent 自动审核守卫、Hook 管理器与实时审计看板——既可独立通过 CLI / 浏览器使用，也可作为 **Magpie** 原生页面插件无缝嵌入。

支持任意兼容 System One 协议的决策模型（**Jev**、**Clef**、**Clef-Flash**、**Tev1**、**Nimble**、**OpenRouter** 或自建网关），并统一管理 **Antigravity**、**Pi**、**Claude Code**、**Codex**、**DeepSeek Harness (`dsh`)**、**Copilot CLI**、**Gemini CLI**、**Cursor** 与 **OpenCode** 的原生钩子与扩展。

## 核心特性

- **独立优先，Magpie 原生适配**：执行 `agent-auto-guard start` 即可在 `http://127.0.0.1:4729/` 打开完整看板；安装到 Magpie 后自动嵌入侧边栏，并实时跟随 Magpie 的明暗主题与界面语言。
- **一键无损接入 / 解绑各 Agent**：在设置页切换任意 Agent 开关即可自动写入或干净移除其原生钩子/扩展，不破坏原有用户配置（Antigravity 通过 `PreToolUse` 的当次 `permissionOverrides` 实现自动放行，零侵入 `settings.json`）。
- **UI 配置与环境变量回退**：在 `~/.config/agent-auto-guard/config.json` 中持久化模型服务、审计层级、策略阈值与日志保留周期；留空字段自动回退到环境变量（`AUTO_GUARD_*` 或 `JEV_*`）。
- **实时观测与历史影响试算**：按天分组展示审计历史、会话聚合与 4 维分值条，并支持在保存阈值前对近 14 天真实记录进行 What-If 影响试算。

## 安装方式

### 1. 独立 CLI / Web 看板

```bash
# 直接通过 npm 运行
npx agent-auto-guard start      # 或 bunx agent-auto-guard start

# 或全局安装
npm install -g agent-auto-guard # 或 bun add -g agent-auto-guard
agent-auto-guard start          # 在 http://127.0.0.1:4729/ 启动本地看板
```

启动后在页面右上角进入 **设置 ›**，按需开启你本机安装的 Agent 即可自动接入。

### 2. 通过各 Agent 的 CLI / TUI 安装

#### Magpie
```bash
magpie plugin add agent-auto-guard
```

#### Antigravity (`agy`)
```bash
agy plugin install https://github.com/ye4241/agent-auto-guard
```
或在 `agent-auto-guard` 设置页直接开启 **Antigravity**。

#### Pi (`pi`)
在 `agent-auto-guard` 设置页直接开启 **Pi**（自动管理 `~/.pi/agent/settings.json`），或从全局 npm 安装目录接入：
```bash
pi install "$(npm root -g)/agent-auto-guard/packages/pi"
```

#### Claude Code
在 Claude Code TUI 中执行：
```text
/plugin marketplace add ye4241/agent-auto-guard
/plugin install agent-auto-guard
```

#### Codex
```bash
codex plugin marketplace add ye4241/agent-auto-guard
# 随后在 Codex 中通过 /hooks 或 Settings > Hooks 信任并启用钩子
```

#### Gemini CLI
```bash
gemini extensions install https://github.com/ye4241/agent-auto-guard
```
或在设置页直接开启 **Gemini CLI**（管理 `~/.gemini/settings.json`）。

#### DeepSeek Harness (`dsh`) / Cursor / Copilot CLI / OpenCode
- **DeepSeek Harness (`dsh`)**：在设置页开启 **DeepSeek Harness**（自动写入 `~/.dsh/hooks.json`），或通过 `@deepseek-ai/dsh-hooks-claude-code` 指向 `.claude-plugin/hooks/hooks.json`。
- **Cursor**：在设置页开启 **Cursor**（管理 `~/.cursor/hooks.json`），或加载 `.cursor-plugin/`。
- **Copilot CLI**：在设置页开启 **Copilot CLI**（管理 `~/.copilot/hooks.json`）。
- **OpenCode**：在设置页开启 **OpenCode**（管理 `~/.config/opencode/plugins/agent-auto-guard.mjs`）。

## 环境变量配置

| 环境变量 | 兼容回退变量 | 默认值 | 说明 |
|---|---|---|---|
| `AUTO_GUARD_BASE_URL` | `JEV_BASE_URL` | — | 兼容 System One 协议的决策服务地址 |
| `AUTO_GUARD_API_KEY` | `JEV_BASE_API_KEY` / `JEV_API_KEY` | — | API 密钥 |
| `AUTO_GUARD_MODEL` | `JEV_MODEL` | `jev-latest` | 决策模型 ID |
| `AGENT_AUTO_GUARD_PORT` | `MAGPIE_GUARD_PORT` | `4729` | 本地看板与 API 监听端口 |
| `AGENT_AUTO_GUARD_DATA_DIR` | `MAGPIE_GUARD_DATA_DIR` | `~/.config/agent-auto-guard` | 配置、审计日志与缓存目录 |

## 本地开发

```bash
git clone https://github.com/ye4241/agent-auto-guard.git
cd agent-auto-guard
bun install
bun run check   # 类型检查 + 单元测试 + 构建
bun start       # 启动独立本地界面 http://127.0.0.1:4729/

# 可选：将本地源码目录挂载到 Magpie 或 Antigravity 调试
magpie plugin add "$(pwd)"
agy plugin install "$(pwd)"
```

## 致谢

策略设计与 System One 评估问题体系受 [leepokai/jev-guard](https://github.com/leepokai/jev-guard)（MIT）启发，Magpie 原生页面插件与视觉集成参考了 [@magpie-community/page-fingerprint](https://github.com/magpie-community/plugins)。
