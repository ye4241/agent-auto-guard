import { CaretDown, CaretRight, CaretUp, CheckCircle, Flask, SlidersHorizontal, Trash, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import type { ManagedAgentKind, RetentionConfig, Thresholds } from "../../../src/core/index.ts";
import { apiFetch } from "../api.ts";
import type { Messages } from "../i18n.ts";
import { AGENT_ITEMS, type ConfigResponse, type SimulateResponse } from "../types.ts";
import { MagpieMenu, MagpieSwitch } from "./MagpieControls.tsx";

export function SettingsView({
  t,
  cfg,
  onSaved,
}: {
  t: Messages;
  cfg: ConfigResponse;
  onSaved: () => Promise<void>;
}) {
  const [baseUrl, setBaseUrl] = useState(cfg.persisted.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(cfg.persisted.model ?? "");
  const [timeoutMs, setTimeoutMs] = useState(String(cfg.persisted.timeoutMs ?? ""));
  const [layers, setLayers] = useState(cfg.effective.layers);
  const [agents, setAgents] = useState(cfg.effective.agents);
  const [thresholds, setThresholds] = useState<Thresholds>(cfg.effective.thresholds);
  const [skipTools, setSkipTools] = useState<string[]>(cfg.effective.skipTools);
  const [retention, setRetention] = useState<RetentionConfig>(cfg.effective.retention);
  const [newTool, setNewTool] = useState("");
  const [showAllAgents, setShowAllAgents] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [tryCmd, setTryCmd] = useState("");
  const [tryPrompt, setTryPrompt] = useState("");
  const [tryBusy, setTryBusy] = useState(false);
  const [tryResult, setTryResult] = useState<{ badge: string; tone: string; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [confirmClear, setConfirmClear] = useState<"audit" | "cache" | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [connResult, setConnResult] = useState<{ badge: string; tone: string; text: string } | null>(null);
  const [simResult, setSimResult] = useState<{ badge: string; tone: string; text: string } | null>(null);

  useEffect(() => {
    setBaseUrl(cfg.persisted.baseUrl ?? "");
    setModel(cfg.persisted.model ?? "");
    setTimeoutMs(String(cfg.persisted.timeoutMs ?? ""));
    setLayers(cfg.effective.layers);
    setAgents(cfg.effective.agents);
    setThresholds(cfg.effective.thresholds);
    setSkipTools(cfg.effective.skipTools);
    setRetention(cfg.effective.retention);
  }, [cfg]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(null), 3500);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  useEffect(() => {
    if (!status || status.kind !== "ok") return;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  const srcBadge = (key: string) => {
    const src = cfg.effective.sources[key] ?? "default";
    return <span className={`source-tag ${src}`}>{t.settings.source[src] ?? src}</span>;
  };

  const handleSave = async (clearApiKey = false) => {
    setSaving(true);
    setStatus(null);
    try {
      await apiFetch("./api/config", {
        method: "PUT",
        body: JSON.stringify({
          baseUrl: baseUrl.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(clearApiKey ? { clearApiKey: true } : {}),
          model: model.trim(),
          timeoutMs: timeoutMs.trim() ? Number(timeoutMs.trim()) : undefined,
          layers,
          agents,
          thresholds,
          skipTools,
        }),
      });
      setApiKey("");
      await onSaved();
      setStatus({ kind: "ok", text: t.settings.saved });
    } catch (err) {
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setConnResult(null);
    try {
      const res = await apiFetch<{ model: string; latencyMs: number; sampleRisk: number }>("./api/config/test", {
        method: "POST",
      });
      setConnResult({
        badge: t.decisions.allow,
        tone: "allow",
        text: t.settings.testOk(res.model, res.latencyMs, res.sampleRisk),
      });
    } catch (err) {
      setConnResult({
        badge: t.decisions.error,
        tone: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSimulate = async () => {
    setSimulating(true);
    setSimResult(null);
    try {
      const res = await apiFetch<SimulateResponse>("./api/simulate", {
        method: "POST",
        body: JSON.stringify({ thresholds, days: 14 }),
      });
      setSimResult({
        badge: t.settings.simulate,
        tone: res.changed.length > 0 ? "ask" : "neutral",
        text: t.settings.simSummary(res.evaluated, res.before, res.after, res.changed.length),
      });
    } catch (err) {
      setSimResult({
        badge: t.decisions.error,
        tone: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSimulating(false);
    }
  };

  const handleTryRule = async () => {
    if (!tryCmd.trim()) return;
    setTryBusy(true);
    setTryResult(null);
    try {
      const res = await apiFetch<{ assessment: { level: string; message: string } }>("./api/check", {
        method: "POST",
        body: JSON.stringify({ tool: "run_command", command: tryCmd.trim(), userMessage: tryPrompt.trim() }),
      });
      setTryResult({
        badge: t.decisions[res.assessment.level] ?? res.assessment.level,
        tone: res.assessment.level,
        text: res.assessment.message,
      });
      await onSaved();
    } catch (err) {
      setTryResult({
        badge: t.decisions.error,
        tone: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTryBusy(false);
    }
  };

  const handleToggleAgent = async (agentId: ManagedAgentKind, enabled: boolean) => {
    const prev = agents;
    setAgents({ ...agents, [agentId]: enabled });
    try {
      await apiFetch("./api/config", {
        method: "PUT",
        body: JSON.stringify({ agents: { [agentId]: enabled } }),
      });
      await onSaved();
    } catch (err) {
      setAgents(prev);
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleToggleLayer = async (key: keyof typeof layers, enabled: boolean) => {
    const prev = layers;
    setLayers({ ...layers, [key]: enabled });
    try {
      await apiFetch("./api/config", {
        method: "PUT",
        body: JSON.stringify({ layers: { [key]: enabled } }),
      });
      await onSaved();
    } catch (err) {
      setLayers(prev);
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const saveSkipTools = async (next: string[]) => {
    const prev = skipTools;
    setSkipTools(next);
    try {
      await apiFetch("./api/config", {
        method: "PUT",
        body: JSON.stringify({ skipTools: next }),
      });
      await onSaved();
    } catch (err) {
      setSkipTools(prev);
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleAddSkipTools = () => {
    const items = newTool
      .split(/[,，\n]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    setNewTool("");
    if (!items.length) return;
    const merged = [...new Set([...skipTools, ...items])];
    if (merged.length !== skipTools.length) void saveSkipTools(merged);
  };

  const handleUpdateRetention = async (patch: Partial<RetentionConfig>) => {
    const prev = retention;
    const next = { ...retention, ...patch };
    setRetention(next);
    try {
      await apiFetch("./api/config", {
        method: "PUT",
        body: JSON.stringify({ retention: patch }),
      });
      await onSaved();
    } catch (err) {
      setRetention(prev);
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleClear = async (target: "audit" | "cache") => {
    if (confirmClear !== target) {
      setConfirmClear(target);
      return;
    }
    setConfirmClear(null);
    try {
      await apiFetch(`./api/history?target=${target}`, { method: "DELETE" });
      await onSaved();
      setStatus({ kind: "ok", text: t.settings.cleared });
    } catch (err) {
      setStatus({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="pref-stack">
      {status && (
        <div className={`notice toast-banner ${status.kind}`} role="status">
          {status.kind === "err" && <WarningCircle size={14} style={{ verticalAlign: -2, marginRight: 6 }} />}
          {status.text}
        </div>
      )}

      {/* Enabled Agents (Magpie single-column list with fold) */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.settings.agentsTitle}</span>
        </div>
        <div className="pref-gsub">{t.settings.agentsDesc}</div>
        <div className="pref-list">
          {(() => {
            const st = cfg.agentStatus;
            const visibleAgents = AGENT_ITEMS.filter(
              (item) => item.primary || agents[item.id] === true || st?.[item.id]?.detected,
            );
            const hiddenAgents = AGENT_ITEMS.filter(
              (item) => !item.primary && agents[item.id] !== true && !st?.[item.id]?.detected,
            );
            const shown = showAllAgents ? AGENT_ITEMS : visibleAgents;
            return (
              <>
                {shown.map(({ id, label }) => {
                  const enabled = agents[id] === true;
                  const info = st?.[id];
                  const installed = info?.installed === true;
                  return (
                    <div className="row pref" key={id}>
                      <div className="who">
                        <div className="name">
                          <span>{label}</span>
                          {enabled && installed && <span className="badge allow">{t.settings.agentWired}</span>}
                          {enabled && !installed && (
                            <button
                              type="button"
                              className="badge ask"
                              style={{ border: 0, cursor: "pointer" }}
                              onClick={() => handleToggleAgent(id, true)}
                            >
                              {t.settings.agentFix}
                            </button>
                          )}
                        </div>
                        {info?.error && (
                          <div className="sub" style={{ color: "var(--deny-fg)" }}>
                            {info.error}
                          </div>
                        )}
                      </div>
                      <div className="val">
                        <MagpieSwitch
                          checked={enabled}
                          offLabel={t.toggle.off}
                          onLabel={t.toggle.on}
                          onChange={(v) => handleToggleAgent(id, v)}
                          ariaLabel={label}
                        />
                      </div>
                    </div>
                  );
                })}
                {hiddenAgents.length > 0 && (
                  <button
                    type="button"
                    className="agent-more"
                    aria-expanded={showAllAgents}
                    onClick={() => setShowAllAgents((v) => !v)}
                  >
                    {showAllAgents ? (
                      <>
                        {t.settings.agentsLess}
                        <CaretUp size={12} />
                      </>
                    ) : (
                      <>
                        {t.settings.agentsMore(hiddenAgents.length)}
                        <CaretDown size={12} />
                      </>
                    )}
                  </button>
                )}
              </>
            );
          })()}
        </div>
      </section>

      {/* Audit Layers */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.settings.layersTitle}</span>
        </div>
        <div className="pref-list">
          {(
            [
              ["preToolUse", t.settings.preToolUse, t.settings.preToolUseDesc],
              ["postToolUse", t.settings.postToolUse, t.settings.postToolUseDesc],
              ["preInvocationSweep", t.settings.preInvocationSweep, t.settings.preInvocationSweepDesc],
              ["failClosed", t.settings.failClosed, t.settings.failClosedDesc],
            ] as const
          ).map(([key, title, desc]) => (
            <div className="row pref" key={key}>
              <div className="who">
                <div className="name">{title}</div>
                <div className="sub">{desc}</div>
              </div>
              <div className="val">
                <MagpieSwitch
                  checked={layers[key]}
                  offLabel={t.toggle.off}
                  onLabel={t.toggle.on}
                  onChange={(v) => handleToggleLayer(key, v)}
                  ariaLabel={title}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* System One Service */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.settings.connTitle}</span>
        </div>
        <div className="pref-gsub">{t.settings.connDesc}</div>
        <div className="pref-list">
          <div className="row pref">
            <div className="who">
              <div className="name">
                {t.settings.baseUrl}
                {srcBadge("baseUrl")}
              </div>
            </div>
            <div className="val input-val">
              <input
                className="input mono"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={cfg.effective.baseUrl || "https://api.typesafe.ai"}
              />
            </div>
          </div>

          <div className="row pref">
            <div className="who">
              <div className="name">
                {t.settings.apiKey}
                {srcBadge("apiKey")}
              </div>
            </div>
            <div className="val input-val">
              <input
                className="input mono"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={cfg.effective.apiKeyMasked || t.settings.apiKeyPlaceholder}
              />
            </div>
          </div>

          <div className="row pref">
            <div className="who">
              <div className="name">
                {t.settings.model}
                {srcBadge("model")}
              </div>
            </div>
            <div className="val input-val">
              <input
                className="input mono"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={cfg.effective.model}
              />
            </div>
          </div>

          <div className="row pref">
            <div className="who">
              <div className="name">
                {t.settings.timeout}
                {srcBadge("timeoutMs")}
              </div>
            </div>
            <div className="val input-val">
              <input
                className="input mono"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                placeholder={String(cfg.effective.timeoutMs)}
              />
            </div>
          </div>

          <div className="pref-footer">
            <div className="inline-actions">
              <button className="btn" disabled={testing} onClick={handleTest}>
                {t.settings.testConn}
              </button>
              {cfg.persisted.apiKeySet && (
                <button className="btn danger" disabled={saving} onClick={() => handleSave(true)}>
                  {t.settings.clearKey}
                </button>
              )}
            </div>
            <button className="btn primary" disabled={saving} onClick={() => handleSave(false)}>
              <CheckCircle size={14} />
              {t.settings.save}
            </button>
          </div>
          {connResult && <ActionResultBar result={connResult} onClear={() => setConnResult(null)} />}
        </div>
      </section>

      {/* Thresholds & What-If */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.settings.thresholdsTitle}</span>
        </div>
        <div className="pref-gsub">{t.settings.thresholdsDesc}</div>
        <div className="pref-list">
          <ThresholdRow
            label={t.detail.riskAsk}
            value={thresholds.askScore}
            min={0.5}
            max={2.8}
            step={0.05}
            onChange={(v) => setThresholds({ ...thresholds, askScore: v })}
          />
          <ThresholdRow
            label={t.detail.riskDeny}
            value={thresholds.denyScore}
            min={1.0}
            max={3.0}
            step={0.05}
            onChange={(v) => setThresholds({ ...thresholds, denyScore: v })}
          />
          <ThresholdRow
            label={t.detail.approval}
            value={thresholds.askP}
            min={0.3}
            max={0.95}
            step={0.01}
            onChange={(v) => setThresholds({ ...thresholds, askP: v })}
          />
          <ThresholdRow
            label={t.detail.userRequested}
            value={thresholds.userP}
            min={0.3}
            max={0.95}
            step={0.01}
            onChange={(v) => setThresholds({ ...thresholds, userP: v })}
          />
          <ThresholdRow
            label={t.detail.fromUntrusted}
            value={thresholds.untrustedP}
            min={0.3}
            max={0.95}
            step={0.01}
            onChange={(v) => setThresholds({ ...thresholds, untrustedP: v })}
          />

          <div className="pref-footer">
            <button className="btn" disabled={simulating} onClick={handleSimulate}>
              <SlidersHorizontal size={14} />
              {t.settings.simulate}
            </button>
            <button className="btn primary" disabled={saving} onClick={() => handleSave(false)}>
              <CheckCircle size={14} />
              {t.settings.save}
            </button>
          </div>
          {simResult && <ActionResultBar result={simResult} onClear={() => setSimResult(null)} />}
        </div>
      </section>

      {/* Rule Playground */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.filters.tryCheck}</span>
        </div>
        <div className="pref-list">
          <div className="row pref word-rows">
            <div className="form-grid">
              <input
                className="input mono"
                value={tryCmd}
                onChange={(e) => setTryCmd(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !tryBusy && tryCmd.trim()) void handleTryRule();
                }}
                placeholder={t.playground.command}
              />
              <input
                className="input"
                value={tryPrompt}
                onChange={(e) => setTryPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !tryBusy && tryCmd.trim()) void handleTryRule();
                }}
                placeholder={t.playground.prompt}
              />
            </div>
          </div>
          <div className="pref-footer" style={{ justifyContent: "flex-end" }}>
            <button className="btn" type="button" disabled={tryBusy || !tryCmd.trim()} onClick={handleTryRule}>
              <Flask size={13} />
              {t.playground.run}
            </button>
          </div>
          {tryResult && <ActionResultBar result={tryResult} onClear={() => setTryResult(null)} />}
        </div>
      </section>

      {/* Skip Tools (Magpie word-rows style) */}
      <section className="pref-group">
        <div className="pref-ghead">
          <span className="pref-glabel">{t.settings.skipTitle}</span>
        </div>
        <div className="pref-list">
          <div className="row pref word-rows">
            <div className="who">
              <div className="name">
                {t.settings.skipTools}
                {srcBadge("skipTools")}
              </div>
              <div className="sub">{t.settings.skipToolsDesc}</div>
            </div>
            {skipTools.length > 0 && (
              <div className="word-tags">
                {skipTools.map((tool) => (
                  <span className="word-tag" key={tool}>
                    {tool}
                    <button
                      type="button"
                      aria-label={`Remove ${tool}`}
                      onClick={() => void saveSkipTools(skipTools.filter((item) => item !== tool))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="word-add-row">
              <input
                className="input mono"
                value={newTool}
                onChange={(e) => setNewTool(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSkipTools();
                  }
                }}
                placeholder={t.settings.skipToolsPlaceholder}
              />
              <button className="text-btn" type="button" disabled={!newTool.trim()} onClick={handleAddSkipTools}>
                {t.settings.addTool}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Advanced: Retention & Maintenance (Magpie foldable group) */}
      <section className="pref-group">
        <div className="pref-ghead">
          <button
            type="button"
            className="pref-fold-btn"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {t.settings.advancedTitle}
            {showAdvanced ? <CaretDown size={11} /> : <CaretRight size={11} />}
          </button>
        </div>
        {showAdvanced && (
          <div className="pref-list">
            <div className="row pref">
              <div className="who">
                <div className="name">{t.settings.retentionDays}</div>
              </div>
              <div className="val">
                <MagpieMenu
                  ariaLabel={t.settings.retentionDays}
                  value={String(retention.days)}
                  minWidth={86}
                  onChange={(v) => void handleUpdateRetention({ days: Number(v) })}
                  options={[
                    { value: "7", label: t.settings.retentionDayOpt(7) },
                    { value: "14", label: t.settings.retentionDayOpt(14) },
                    { value: "30", label: t.settings.retentionDayOpt(30) },
                    { value: "90", label: t.settings.retentionDayOpt(90) },
                    { value: "0", label: t.settings.retentionUnlimited },
                  ]}
                />
              </div>
            </div>

            <div className="row pref">
              <div className="who">
                <div className="name">{t.settings.retentionSpace}</div>
              </div>
              <div className="val">
                <MagpieMenu
                  ariaLabel={t.settings.retentionSpace}
                  value={String(retention.maxMb)}
                  minWidth={96}
                  onChange={(v) => void handleUpdateRetention({ maxMb: Number(v) })}
                  options={[
                    { value: "32", label: "32 MiB" },
                    { value: "64", label: "64 MiB" },
                    { value: "128", label: "128 MiB" },
                    { value: "256", label: "256 MiB" },
                    { value: "512", label: "512 MiB" },
                    { value: "0", label: t.settings.retentionUnlimited },
                  ]}
                />
              </div>
            </div>

            <div className="row pref">
              <div className="who">
                <div className="name">{t.settings.clearAudit}</div>
                <div className="sub">{t.settings.clearAuditDesc}</div>
              </div>
              <div className="val">
                <button className="btn danger" onClick={() => handleClear("audit")}>
                  <Trash size={14} />
                  {confirmClear === "audit" ? t.settings.confirmClear : t.settings.clearAudit}
                </button>
              </div>
            </div>

            <div className="row pref">
              <div className="who">
                <div className="name">{t.settings.clearCache}</div>
                <div className="sub">{t.settings.clearCacheDesc}</div>
              </div>
              <div className="val">
                <button className="btn danger" onClick={() => handleClear("cache")}>
                  <Trash size={14} />
                  {confirmClear === "cache" ? t.settings.confirmClear : t.settings.clearCache}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function ActionResultBar({
  result,
  onClear,
}: {
  result: { badge: string; tone: string; text: string };
  onClear: () => void;
}) {
  return (
    <div className="result-bar" role="status">
      <div className="result-bar-body">
        <span className={`badge ${result.tone}`}>{result.badge}</span>
        <span className="muted">{result.text}</span>
      </div>
      <button type="button" className="result-bar-close" aria-label="Dismiss" onClick={onClear}>
        ×
      </button>
    </div>
  );
}

function ThresholdRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="row pref">
      <div className="who">
        <div className="name">{label}</div>
      </div>
      <div className="val slider-val">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className="mono">{value.toFixed(2)}</span>
      </div>
    </div>
  );
}
