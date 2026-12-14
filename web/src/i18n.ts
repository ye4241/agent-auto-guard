export type Lang = "zh-Hans" | "zh-Hant" | "en" | "ja";

export function normalizeLang(raw?: string): Lang {
  const s = String(raw || "en")
    .toLowerCase()
    .replaceAll("_", "-");
  const parts = s.split("-");
  if (parts[0] === "zh") {
    if (parts.includes("hant") || (!parts.includes("hans") && parts.some((p) => ["tw", "hk", "mo"].includes(p)))) {
      return "zh-Hant";
    }
    return "zh-Hans";
  }
  if (parts[0] === "ja") return "ja";
  return "en";
}

export const LANG_LABELS: Record<Lang, string> = {
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文",
  en: "English",
  ja: "日本語",
};

export interface Messages {
  tabs: { observe: string; settings: string };
  modes: { records: string; sessions: string };
  toggle: { off: string; on: string };
  nav: { openSettings: string; backToObserve: string };
  live: string;
  offline: string;
  refresh: string;
  metrics: { total: string; allow: string; ask: string; deny: string; avgMs: string };
  hero: {
    title: string;
    sub: string;
    unit: (days: number) => string;
    days7: string;
    days30: string;
    today: string;
    yesterday: string;
  };
  filters: {
    allAgents: string;
    allStages: string;
    allDecisions: string;
    search: string;
    tryCheck: string;
    clearFilters: string;
  };
  stages: Record<string, string>;
  decisions: Record<string, string>;
  layers: Record<string, string>;
  detail: {
    inspected: string;
    context: string;
    scores: string;
    decisionBasis: string;
    risk: string;
    riskAsk: string;
    riskDeny: string;
    approval: string;
    userRequested: string;
    fromUntrusted: string;
  };
  sessions: { empty: string; viewLogs: string };
  settings: {
    connTitle: string;
    connDesc: string;
    baseUrl: string;
    apiKey: string;
    apiKeyPlaceholder: string;
    clearKey: string;
    model: string;
    timeout: string;
    testConn: string;
    testOk: (model: string, ms: number, risk: number) => string;
    save: string;
    saved: string;
    source: Record<string, string>;
    agentsTitle: string;
    agentsDesc: string;
    agentsMore: (n: number) => string;
    agentsLess: string;
    agentWired: string;
    agentFix: string;
    layersTitle: string;
    layersDesc: string;
    preToolUse: string;
    preToolUseDesc: string;
    postToolUse: string;
    postToolUseDesc: string;
    preInvocationSweep: string;
    preInvocationSweepDesc: string;
    failClosed: string;
    failClosedDesc: string;
    thresholdsTitle: string;
    thresholdsDesc: string;
    simulate: string;
    simSummary: (
      total: number,
      before: { allow: number; ask: number; deny: number },
      after: { allow: number; ask: number; deny: number },
      changed: number,
    ) => string;
    skipTitle: string;
    skipTools: string;
    skipToolsDesc: string;
    skipToolsPlaceholder: string;
    addTool: string;
    dataTitle: string;
    advancedTitle: string;
    retentionDays: string;
    retentionSpace: string;
    retentionDayOpt: (d: number) => string;
    retentionUnlimited: string;
    clearAudit: string;
    clearAuditDesc: string;
    clearCache: string;
    clearCacheDesc: string;
    confirmClear: string;
    cleared: string;
  };
  playground: { command: string; prompt: string; run: string };
  emptyAudit: string;
  showingCount: (shown: number, total: number) => string;
  loadMore: string;
  showAll: string;
}

export const dict: Record<Lang, Messages> = {
  "zh-Hans": {
    tabs: { observe: "观测", settings: "设置" },
    modes: { records: "按记录", sessions: "按会话" },
    toggle: { off: "关闭", on: "开启" },
    nav: { openSettings: "设置 ›", backToObserve: "‹ 返回" },
    live: "实时",
    offline: "已断开",
    refresh: "刷新",
    metrics: {
      total: "近 7 天审计",
      allow: "自动放行",
      ask: "人工确认",
      deny: "拦截 / 告警",
      avgMs: "平均耗时",
    },
    hero: {
      title: "安全审核概览",
      sub: "展示本机已启用 Agent 在执行前、输出扫描与指令巡检中的真实判定记录。",
      unit: (d) => (d === 1 ? "次审核 · 今天" : `次审核 · 近 ${d} 天`),
      days7: "7 天",
      days30: "30 天",
      today: "今天",
      yesterday: "昨天",
    },
    filters: {
      allAgents: "全部 Agent",
      allStages: "全部层级",
      allDecisions: "全部决策",
      search: "搜索命令、目录或原因…",
      tryCheck: "快速试测",
      clearFilters: "清除筛选",
    },
    stages: {
      PreToolUse: "执行前审核",
      PostToolUse: "输出防注入",
      PreInvocation: "指令巡检",
    },
    decisions: {
      allow: "放行",
      ask: "需确认",
      deny: "拦截",
      flagged: "发现风险",
      clean: "安全",
      error: "异常",
    },
    layers: {
      disabled_bypass: "该审计层级已关闭，直接放行",
      read_only_skip: "只读工具，免审放行",
      skip_list: "命中跳过清单，直接放行",
      too_short_skip: "内容较短，跳过扫描",
      cache_hit: "命中内容哈希缓存",
      untrusted_deny: "疑似受外部不可信内容诱导，直接拦截",
      risk_deny: "高危不可逆操作，直接拦截",
      user_override_allow: "存在风险但用户已明确授权，自动放行",
      risk_or_approval_ask: "风险或确认概率超阈值，交由人工确认",
      safe_allow: "常规低风险操作，自动放行",
      content_flagged: "工具输出含疑似提示注入或诱导内容",
      content_clean: "工具输出未见注入风险",
      instruction_flagged: "指令文件含异常越界行为",
      instruction_clean: "指令文件检查正常",
      error_fallback: "审核服务异常，已按兜底策略处理",
    },
    detail: {
      inspected: "审计对象",
      context: "参考上下文",
      scores: "判定分值",
      decisionBasis: "判定层级与结论",
      risk: "风险程度",
      riskAsk: "风险确认线",
      riskDeny: "风险拦截线",
      approval: "需确认概率",
      userRequested: "用户授权度",
      fromUntrusted: "外部诱导度",
    },
    sessions: { empty: "暂无会话审计记录", viewLogs: "查看记录" },
    settings: {
      connTitle: "决策模型服务",
      connDesc: "优先使用此处保存的配置；留空时自动回退至环境变量（支持 Jev、Clef-Flash 等兼容 System One 协议的决策模型）。",
      baseUrl: "服务地址 (Base URL)",
      apiKey: "API 密钥",
      apiKeyPlaceholder: "留空保留当前配置或回退环境变量",
      clearKey: "清除 UI 密钥",
      model: "模型名称",
      timeout: "超时时间 (ms)",
      testConn: "测试连通性",
      testOk: (m, ms, r) => `连接正常 · ${m} · ${ms}ms · 示例风险 ${r.toFixed(2)}`,
      save: "保存配置",
      saved: "配置已保存并立即生效",
      source: { ui: "UI 配置", env: "环境变量", default: "默认" },
      agentsTitle: "Agent 审核开关",
      agentsDesc: "开启时自动写入该 Agent 的钩子/扩展配置，关闭时自动移除并恢复原状。",
      agentsMore: (n) => `展开更多 Agent (${n})`,
      agentsLess: "收起",
      agentWired: "已接入",
      agentFix: "未接入 · 修复",
      layersTitle: "审计层级开关",
      layersDesc: "控制在不同执行阶段启用哪些安全检查。",
      preToolUse: "执行前动作审核",
      preToolUseDesc: "在命令、写文件、MCP 工具运行前进行风险与授权评估",
      postToolUse: "工具输出防注入扫描",
      postToolUseDesc: "扫描外部返回内容中的 Prompt Injection 与钓鱼指令",
      preInvocationSweep: "项目指令文件巡检",
      preInvocationSweepDesc: "会话首次启动时扫描 AGENTS.md / SKILL.md 等指令文件（带哈希缓存）",
      failClosed: "接口异常时直接拦截（严格模式）",
      failClosedDesc: "关闭时接口超时会回退为人工确认；开启后直接拦截执行",
      thresholdsTitle: "策略阈值与影响试算",
      thresholdsDesc: "微调各项判定门槛，并基于近 14 天真实记录预览决策变化。",
      simulate: "试算历史影响",
      simSummary: (total, b, a, c) =>
        `共试算 ${total} 条记录 · 放行 ${b.allow}→${a.allow} · 需确认 ${b.ask}→${a.ask} · 拦截 ${b.deny}→${a.deny}（${c} 条结果变化）`,
      skipTitle: "免审清单",
      skipTools: "免审工具",
      skipToolsDesc: "列入此清单的工具直接跳过决策模型审核，支持逗号一次添加多个。",
      skipToolsPlaceholder: "输入工具名，例如 read_file, grep_search",
      addTool: "添加",
      dataTitle: "数据与缓存",
      advancedTitle: "高级",
      retentionDays: "录下的审计记录保留时长",
      retentionSpace: "录下的审计记录占用空间",
      retentionDayOpt: (d) => `${d} 天`,
      retentionUnlimited: "不限",
      clearAudit: "清空审计日志",
      clearAuditDesc: "删除本机保存的所有历史审计记录文件",
      clearCache: "清空扫描缓存",
      clearCacheDesc: "重置指令文件与输出内容哈希缓存，下次将重新评估",
      confirmClear: "再次点击确认清空",
      cleared: "已清空",
    },
    playground: { command: "命令或工具参数", prompt: "模拟用户指令（可选）", run: "立即评估" },
    emptyAudit: "暂无匹配的审计记录",
    showingCount: (shown, total) => `已显示 ${shown} / 共 ${total} 条`,
    loadMore: "加载更多",
    showAll: "显示全部",
  },
  "zh-Hant": {
    tabs: { observe: "觀測", settings: "設定" },
    modes: { records: "按記錄", sessions: "按工作階段" },
    toggle: { off: "關閉", on: "開啟" },
    nav: { openSettings: "設定 ›", backToObserve: "‹ 返回" },
    live: "即時",
    offline: "已中斷",
    refresh: "重新整理",
    metrics: {
      total: "近 7 天稽核",
      allow: "自動放行",
      ask: "人工確認",
      deny: "攔截 / 警示",
      avgMs: "平均耗時",
    },
    hero: {
      title: "安全審核概覽",
      sub: "呈現本機已啟用 Agent 在執行前、輸出掃描與指令巡檢中的真實判定記錄。",
      unit: (d) => (d === 1 ? "次審核 · 今天" : `次審核 · 近 ${d} 天`),
      days7: "7 天",
      days30: "30 天",
      today: "今天",
      yesterday: "昨天",
    },
    filters: {
      allAgents: "全部 Agent",
      allStages: "全部層級",
      allDecisions: "全部決策",
      search: "搜尋指令、目錄或原因…",
      tryCheck: "快速試測",
      clearFilters: "清除篩選",
    },
    stages: {
      PreToolUse: "執行前審核",
      PostToolUse: "輸出防注入",
      PreInvocation: "指令巡檢",
    },
    decisions: {
      allow: "放行",
      ask: "需確認",
      deny: "攔截",
      flagged: "發現風險",
      clean: "安全",
      error: "異常",
    },
    layers: {
      disabled_bypass: "該稽核層級已關閉，直接放行",
      read_only_skip: "唯讀工具，免審放行",
      skip_list: "命中跳過清單，直接放行",
      too_short_skip: "內容較短，跳過掃描",
      cache_hit: "命中內容雜湊快取",
      untrusted_deny: "疑似受外部不可信內容誘導，直接攔截",
      risk_deny: "高危不可逆操作，直接攔截",
      user_override_allow: "存在風險但使用者已明確授權，自動放行",
      risk_or_approval_ask: "風險或確認機率超閾值，交由人工確認",
      safe_allow: "常規低風險操作，自動放行",
      content_flagged: "工具輸出含疑似提示注入或誘導內容",
      content_clean: "工具輸出未見注入風險",
      instruction_flagged: "指令檔案含異常越界行為",
      instruction_clean: "指令檔案檢查正常",
      error_fallback: "審核服務異常，已按備援策略處理",
    },
    detail: {
      inspected: "稽核對象",
      context: "參考上下文",
      scores: "判定分值",
      decisionBasis: "判定層級與結論",
      risk: "風險程度",
      riskAsk: "風險確認線",
      riskDeny: "風險攔截線",
      approval: "需確認機率",
      userRequested: "使用者授權度",
      fromUntrusted: "外部誘導度",
    },
    sessions: { empty: "尚無工作階段稽核記錄", viewLogs: "檢視記錄" },
    settings: {
      connTitle: "決策模型服務",
      connDesc: "優先使用此處儲存的設定；留空時自動回退至環境變數（支援 Jev、Clef-Flash 等相容 System One 協定的決策模型）。",
      baseUrl: "服務位址 (Base URL)",
      apiKey: "API 金鑰",
      apiKeyPlaceholder: "留空保留目前設定或回退環境變數",
      clearKey: "清除 UI 金鑰",
      model: "模型名稱",
      timeout: "逾時時間 (ms)",
      testConn: "測試連線",
      testOk: (m, ms, r) => `連線正常 · ${m} · ${ms}ms · 範例風險 ${r.toFixed(2)}`,
      save: "儲存設定",
      saved: "設定已儲存並立即生效",
      source: { ui: "UI 設定", env: "環境變數", default: "預設" },
      agentsTitle: "Agent 審核開關",
      agentsDesc: "開啟時自動寫入該 Agent 的鉤子/擴充設定，關閉時自動移除並恢復原狀。",
      agentsMore: (n) => `展開更多 Agent (${n})`,
      agentsLess: "收起",
      agentWired: "已接入",
      agentFix: "未接入 · 修復",
      layersTitle: "稽核層級開關",
      layersDesc: "控制在不同執行階段啟用哪些安全檢查。",
      preToolUse: "執行前動作審核",
      preToolUseDesc: "在指令、寫入檔案、MCP 工具執行前進行風險與授權評估",
      postToolUse: "工具輸出防注入掃描",
      postToolUseDesc: "掃描外部回傳內容中的 Prompt Injection 與釣魚指令",
      preInvocationSweep: "專案指令檔案巡檢",
      preInvocationSweepDesc: "工作階段首次啟動時掃描 AGENTS.md / SKILL.md 等指令檔案（含雜湊快取）",
      failClosed: "介面異常時直接攔截（嚴格模式）",
      failClosedDesc: "關閉時介面逾時會回退為人工確認；開啟後直接攔截執行",
      thresholdsTitle: "策略閾值與影響試算",
      thresholdsDesc: "微調各項判定門檻，並依據近 14 天真實記錄預覽決策變化。",
      simulate: "試算歷史影響",
      simSummary: (total, b, a, c) =>
        `共試算 ${total} 筆記錄 · 放行 ${b.allow}→${a.allow} · 需確認 ${b.ask}→${a.ask} · 攔截 ${b.deny}→${a.deny}（${c} 筆結果變動）`,
      skipTitle: "免審清單",
      skipTools: "免審工具",
      skipToolsDesc: "列入此清單的工具直接跳過決策模型審核，支援逗號一次新增多個。",
      skipToolsPlaceholder: "輸入工具名稱，例如 read_file, grep_search",
      addTool: "新增",
      dataTitle: "資料與快取",
      advancedTitle: "進階",
      retentionDays: "記錄的稽核歷史保留時長",
      retentionSpace: "記錄的稽核歷史佔用空間",
      retentionDayOpt: (d) => `${d} 天`,
      retentionUnlimited: "不限",
      clearAudit: "清空稽核日誌",
      clearAuditDesc: "刪除本機儲存的所有歷史稽核記錄檔案",
      clearCache: "清空掃描快取",
      clearCacheDesc: "重設指令檔案與輸出內容雜湊快取，下次將重新評估",
      confirmClear: "再次點擊確認清空",
      cleared: "已清空",
    },
    playground: { command: "指令或工具參數", prompt: "模擬使用者指令（選填）", run: "立即評估" },
    emptyAudit: "尚無符合條件的稽核記錄",
    showingCount: (shown, total) => `已顯示 ${shown} / 共 ${total} 筆`,
    loadMore: "載入更多",
    showAll: "顯示全部",
  },
  en: {
    tabs: { observe: "Insights", settings: "Settings" },
    modes: { records: "By Event", sessions: "By Session" },
    toggle: { off: "Off", on: "On" },
    nav: { openSettings: "Settings ›", backToObserve: "‹ Back" },
    live: "Live",
    offline: "Offline",
    refresh: "Refresh",
    metrics: {
      total: "7d Audits",
      allow: "Allowed",
      ask: "Asked",
      deny: "Denied / Flagged",
      avgMs: "Avg Latency",
    },
    hero: {
      title: "Guard Overview",
      sub: "Live decisions across enabled agents for pre-execution, output scans, and instruction sweeps.",
      unit: (d) => (d === 1 ? "audits · today" : `audits · last ${d}d`),
      days7: "7d",
      days30: "30d",
      today: "Today",
      yesterday: "Yesterday",
    },
    filters: {
      allAgents: "All Agents",
      allStages: "All Stages",
      allDecisions: "All Decisions",
      search: "Search command, path, or reason…",
      tryCheck: "Test Rule",
      clearFilters: "Clear Filters",
    },
    stages: {
      PreToolUse: "Pre-Execution",
      PostToolUse: "Output Scan",
      PreInvocation: "Instruction Sweep",
    },
    decisions: {
      allow: "Allow",
      ask: "Ask",
      deny: "Deny",
      flagged: "Flagged",
      clean: "Clean",
      error: "Error",
    },
    layers: {
      disabled_bypass: "Audit layer disabled",
      read_only_skip: "Read-only tool skipped",
      skip_list: "Matched skip list",
      too_short_skip: "Content too short to scan",
      cache_hit: "Matched content hash cache",
      untrusted_deny: "Blocked: appears driven by untrusted content",
      risk_deny: "Blocked: high-risk or irreversible action",
      user_override_allow: "Allowed: explicitly authorized by user",
      risk_or_approval_ask: "Prompted: risk or approval threshold exceeded",
      safe_allow: "Allowed: routine low-risk action",
      content_flagged: "Output contains suspected prompt injection or canary",
      content_clean: "Output scanned clean",
      instruction_flagged: "Instruction file contains unexpected behavior",
      instruction_clean: "Instruction file scanned clean",
      error_fallback: "Evaluation service error; fallback policy applied",
    },
    detail: {
      inspected: "Inspected Target",
      context: "Context Used",
      scores: "Score Breakdown",
      decisionBasis: "Audit Layer & Verdict",
      risk: "Risk Score",
      riskAsk: "Risk Ask Threshold",
      riskDeny: "Risk Deny Threshold",
      approval: "Approval Prob",
      userRequested: "User Intent",
      fromUntrusted: "Untrusted Driven",
    },
    sessions: { empty: "No audited sessions yet", viewLogs: "View logs" },
    settings: {
      connTitle: "Decision Model Service",
      connDesc: "UI settings take precedence; blank fields fall back to environment variables (supports any System One–compatible model such as Jev or Clef-Flash).",
      baseUrl: "Base URL",
      apiKey: "API Key",
      apiKeyPlaceholder: "Leave blank to keep current or use env fallback",
      clearKey: "Clear UI Key",
      model: "Model",
      timeout: "Timeout (ms)",
      testConn: "Test Connection",
      testOk: (m, ms, r) => `Connected · ${m} · ${ms}ms · sample risk ${r.toFixed(2)}`,
      save: "Save Settings",
      saved: "Settings saved and active",
      source: { ui: "UI", env: "Env", default: "Default" },
      agentsTitle: "Enabled Agents",
      agentsDesc: "Turning an agent on automatically wires its hook or extension; turning it off cleanly removes it.",
      agentsMore: (n) => `Show ${n} more agents`,
      agentsLess: "Show fewer",
      agentWired: "Connected",
      agentFix: "Not wired · Fix",
      layersTitle: "Audit Layers",
      layersDesc: "Choose which guard stages are active during agent execution.",
      preToolUse: "Pre-Execution Action Guard",
      preToolUseDesc: "Evaluate risk and user authorization before commands, file writes, and MCP calls",
      postToolUse: "Tool Output Injection Scan",
      postToolUseDesc: "Scan external tool responses for prompt injection and canary traps",
      preInvocationSweep: "Project Instruction Sweep",
      preInvocationSweepDesc: "Scan AGENTS.md / SKILL.md on first turn per session (cached by hash)",
      failClosed: "Fail-Closed on Error",
      failClosedDesc: "When off, errors fall back to manual confirmation; when on, calls are denied",
      thresholdsTitle: "Thresholds & What-If Simulator",
      thresholdsDesc: "Tune decision thresholds and preview impact against the last 14 days of audit history.",
      simulate: "Simulate on History",
      simSummary: (total, b, a, c) =>
        `${total} records · Allow ${b.allow}→${a.allow} · Ask ${b.ask}→${a.ask} · Deny ${b.deny}→${a.deny} (${c} changed)`,
      skipTitle: "Skip List",
      skipTools: "Skipped Tools",
      skipToolsDesc: "Tools listed here bypass decision model evaluation. Separate multiple names with commas.",
      skipToolsPlaceholder: "Add tool name, e.g. read_file, grep_search",
      addTool: "Add",
      dataTitle: "Data & Cache",
      advancedTitle: "Advanced",
      retentionDays: "Audit log retention period",
      retentionSpace: "Audit log storage limit",
      retentionDayOpt: (d) => `${d} days`,
      retentionUnlimited: "Unlimited",
      clearAudit: "Clear Audit Logs",
      clearAuditDesc: "Remove all locally stored audit log files",
      clearCache: "Clear Scan Cache",
      clearCacheDesc: "Reset instruction and output hash caches to force re-evaluation",
      confirmClear: "Click again to confirm",
      cleared: "Cleared",
    },
    playground: { command: "Command or tool input", prompt: "Simulated user prompt (optional)", run: "Evaluate" },
    emptyAudit: "No matching audit records",
    showingCount: (shown, total) => `Showing ${shown} of ${total}`,
    loadMore: "Load more",
    showAll: "Show all",
  },
  ja: {
    tabs: { observe: "インサイト", settings: "設定" },
    modes: { records: "履歴ごと", sessions: "セッションごと" },
    toggle: { off: "オフ", on: "オン" },
    nav: { openSettings: "設定 ›", backToObserve: "‹ 戻る" },
    live: "ライブ",
    offline: "オフライン",
    refresh: "更新",
    metrics: {
      total: "過去 7 日間の監査",
      allow: "自動許可",
      ask: "手動確認",
      deny: "拒否 / 警告",
      avgMs: "平均レイテンシ",
    },
    hero: {
      title: "監査サマリー",
      sub: "有効な Agent の実行前チェック・出力検査・指示巡回の判定履歴を表示します。",
      unit: (d) => (d === 1 ? "件の監査 · 今日" : `件の監査 · 過去 ${d} 日`),
      days7: "7 日",
      days30: "30 日",
      today: "今日",
      yesterday: "昨日",
    },
    filters: {
      allAgents: "すべての Agent",
      allStages: "すべてのレイヤー",
      allDecisions: "すべての判定",
      search: "コマンド・パス・理由を検索…",
      tryCheck: "クイックテスト",
      clearFilters: "フィルターを解除",
    },
    stages: {
      PreToolUse: "実行前チェック",
      PostToolUse: "出力インジェクション検査",
      PreInvocation: "指示ファイル検査",
    },
    decisions: {
      allow: "許可",
      ask: "確認",
      deny: "拒否",
      flagged: "リスク検出",
      clean: "安全",
      error: "エラー",
    },
    layers: {
      disabled_bypass: "この監査レイヤーは無効のため許可",
      read_only_skip: "読み取り専用ツールのためスキップ",
      skip_list: "スキップリストに一致",
      too_short_skip: "内容が短いためスキップ",
      cache_hit: "コンテンツハッシュキャッシュに一致",
      untrusted_deny: "外部の信頼できない指示に誘導された可能性があるため拒否",
      risk_deny: "高リスク・不可逆な操作のため拒否",
      user_override_allow: "リスクはあるがユーザーが明示的に承認したため許可",
      risk_or_approval_ask: "リスクまたは確認確率がしきい値を超過したため確認",
      safe_allow: "通常の低リスク操作のため自動許可",
      content_flagged: "出力にプロンプトインジェクションまたはカナリアの疑い",
      content_clean: "出力に問題なし",
      instruction_flagged: "指示ファイルに予期しない動作を検出",
      instruction_clean: "指示ファイルは正常",
      error_fallback: "評価サービスエラーのためフォールバック適用",
    },
    detail: {
      inspected: "監査対象",
      context: "参照コンテキスト",
      scores: "スコア内訳",
      decisionBasis: "監査レイヤーと判定",
      risk: "リスク度",
      riskAsk: "リスク確認しきい値",
      riskDeny: "リスク拒否しきい値",
      approval: "確認必要確率",
      userRequested: "ユーザー承認度",
      fromUntrusted: "外部誘導度",
    },
    sessions: { empty: "監査済みセッションはまだありません", viewLogs: "ログを見る" },
    settings: {
      connTitle: "判定モデルサービス",
      connDesc: "UI 設定が優先されます。空欄の項目は環境変数にフォールバックします（Jev や Clef-Flash など System One 互換モデルに対応）。",
      baseUrl: "ベース URL",
      apiKey: "API キー",
      apiKeyPlaceholder: "空欄で現在の設定または環境変数を維持",
      clearKey: "UI キーを削除",
      model: "モデル名",
      timeout: "タイムアウト (ms)",
      testConn: "接続テスト",
      testOk: (m, ms, r) => `接続成功 · ${m} · ${ms}ms · サンプルリスク ${r.toFixed(2)}`,
      save: "設定を保存",
      saved: "設定を保存しました",
      source: { ui: "UI 設定", env: "環境変数", default: "既定" },
      agentsTitle: "対象 Agent",
      agentsDesc: "オンにすると対象 Agent のフック/拡張を自動で組み込み、オフにするときれいに解除します。",
      agentsMore: (n) => `他の Agent を表示 (${n})`,
      agentsLess: "折りたたむ",
      agentWired: "接続済み",
      agentFix: "未接続 · 修復",
      layersTitle: "監査レイヤー",
      layersDesc: "各実行フェーズで有効にするセキュリティ検査を選択します。",
      preToolUse: "実行前アクション監査",
      preToolUseDesc: "コマンド・ファイル書き込み・MCP 呼び出し前にリスクと承認を評価",
      postToolUse: "ツール出力のインジェクション検査",
      postToolUseDesc: "外部出力に含まれるプロンプトインジェクションを検出",
      preInvocationSweep: "プロジェクト指示ファイル巡回",
      preInvocationSweepDesc: "セッション開始時に AGENTS.md / SKILL.md を検査（ハッシュキャッシュ付き）",
      failClosed: "エラー時に自動拒否（厳格モード）",
      failClosedDesc: "オフ時は手動確認へフォールバック、オン時は即座に拒否",
      thresholdsTitle: "しきい値とシミュレーション",
      thresholdsDesc: "しきい値を調整し、過去 14 日間の履歴で判定の変化を試算できます。",
      simulate: "履歴で試算",
      simSummary: (total, b, a, c) =>
        `${total} 件を試算 · 許可 ${b.allow}→${a.allow} · 確認 ${b.ask}→${a.ask} · 拒否 ${b.deny}→${a.deny}（${c} 件変化）`,
      skipTitle: "スキップリスト",
      skipTools: "監査スキップ対象ツール",
      skipToolsDesc: "ここに登録されたツールは判定モデルの評価をスキップします（カンマ区切りで複数追加可）。",
      skipToolsPlaceholder: "ツール名を入力（例: read_file, grep_search）",
      addTool: "追加",
      dataTitle: "データとキャッシュ",
      advancedTitle: "詳細",
      retentionDays: "監査ログの保持期間",
      retentionSpace: "監査ログの容量上限",
      retentionDayOpt: (d) => `${d} 日`,
      retentionUnlimited: "無制限",
      clearAudit: "監査ログを削除",
      clearAuditDesc: "ローカルに保存された監査ログファイルをすべて削除します",
      clearCache: "スキャンキャッシュを削除",
      clearCacheDesc: "指示ファイルと出力のハッシュキャッシュをリセットします",
      confirmClear: "もう一度押して確定",
      cleared: "削除しました",
    },
    playground: { command: "コマンドまたはツール引数", prompt: "模擬ユーザー指示（任意）", run: "評価する" },
    emptyAudit: "一致する監査ログはありません",
    showingCount: (shown, total) => `${total} 件中 ${shown} 件を表示`,
    loadMore: "さらに読み込む",
    showAll: "すべて表示",
  },
};
