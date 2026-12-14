import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import type { AuditRecord, SessionSummary, Thresholds } from "../../../src/core/index.ts";
import type { Lang, Messages } from "../i18n.ts";
import { AGENT_ITEMS, agentLabel, formatDayGroup, formatTime, type DailyStat, type StatsResponse } from "../types.ts";
import { MagpieMenu } from "./MagpieControls.tsx";
import { SessionsView } from "./SessionsView.tsx";

interface Props {
  t: Messages;
  lang: Lang;
  statsDays: 1 | 7 | 30;
  onStatsDaysChange: (days: 1 | 7 | 30) => void;
  stats: StatsResponse | null;
  records: AuditRecord[];
  totalRecords: number;
  sessions: SessionSummary[];
  onLoadMore: () => void;
  onShowAll: () => void;
  thresholds: Thresholds | undefined;
  agentFilter: string;
  stageFilter: string;
  decisionFilter: string;
  sessionFilter: string;
  search: string;
  onAgentChange: (v: string) => void;
  onStageChange: (v: string) => void;
  onDecisionChange: (v: string) => void;
  onSelectSession: (id: string) => void;
  onClearSession: () => void;
  onClearFilters: () => void;
  onSearchChange: (v: string) => void;
}

export function AuditView(props: Props) {
  const { t, stats, records, sessions } = props;
  const [viewMode, setViewMode] = useState<"records" | "sessions">("records");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [hoverDay, setHoverDay] = useState<{ idx: number; stat: DailyStat } | null>(null);

  const allowCount = stats?.byDecision.allow ?? 0;
  const askCount = stats?.byDecision.ask ?? 0;
  const denyOnlyCount = stats?.byDecision.deny ?? 0;
  const flaggedCount = stats?.byDecision.flagged ?? 0;
  const denyCount = denyOnlyCount + flaggedCount;
  const daily = stats?.daily ?? [];
  const maxDayTotal = Math.max(1, ...daily.map((d) => d.total));
  const th = props.thresholds ?? {
    denyScore: 2.5,
    askScore: 1.5,
    askP: 0.75,
    userP: 0.7,
    untrustedP: 0.7,
    injectP: 0.6,
    skillP: 0.8,
    skillSeriousP: 0.45,
  };
  const hasFilters = Boolean(
    props.agentFilter || props.stageFilter || props.decisionFilter || props.sessionFilter || props.search.trim(),
  );

  // Group records by calendar day label (Today / Yesterday / date), matching Magpie's history list
  const groupedDays: Array<{ label: string; items: AuditRecord[] }> = [];
  for (const rec of records) {
    const label = formatDayGroup(rec.at, props.lang, { today: t.hero.today, yesterday: t.hero.yesterday });
    const last = groupedDays.at(-1);
    if (last && last.label === label) last.items.push(rec);
    else groupedDays.push({ label, items: [rec] });
  }

  return (
    <>
      <div className="msk-card">
        <div className="msk-head">
          <div className="msk-title">
            <h2>{t.hero.title}</h2>
            <span className="msk-sub">{t.hero.sub}</span>
          </div>
          <div className="msk-head-actions">
            <div className="segmented sm" role="group" aria-label="Window">
              <button
                type="button"
                className={props.statsDays === 1 ? "active" : ""}
                onClick={() => props.onStatsDaysChange(1)}
              >
                {t.hero.today}
              </button>
              <button
                type="button"
                className={props.statsDays === 7 ? "active" : ""}
                onClick={() => props.onStatsDaysChange(7)}
              >
                {t.hero.days7}
              </button>
              <button
                type="button"
                className={props.statsDays === 30 ? "active" : ""}
                onClick={() => props.onStatsDaysChange(30)}
              >
                {t.hero.days30}
              </button>
            </div>
          </div>
        </div>

        <div className="msk-band">
          <div className="msk-summary-col">
            <div className="msk-num">{stats?.total ?? 0}</div>
            <div className="msk-unit">{t.hero.unit(props.statsDays)}</div>
            <div className="msk-stats">
              <span>
                <b>{allowCount}</b>
                {t.metrics.allow}
              </span>
              <span>
                <b>{askCount}</b>
                {t.metrics.ask}
              </span>
              <span className="held">
                <b>{denyCount}</b>
                {t.metrics.deny}
              </span>
              <span>
                <b>{stats?.avgLatencyMs ?? 0}ms</b>
                {t.metrics.avgMs}
              </span>
            </div>

            <div className="msk-days" onMouseLeave={() => setHoverDay(null)}>
              {hoverDay && (
                <div
                  className="msk-ctip"
                  style={{ left: `${((hoverDay.idx + 0.5) / Math.max(1, daily.length)) * 100}%` }}
                >
                  {formatBucket(hoverDay.stat.date)} · {hoverDay.stat.total}
                </div>
              )}
              <div className={`msk-bars ${daily.length > 14 ? "many" : ""}`}>
                {daily.map((d, idx) => {
                  const isNow = props.statsDays === 1 ? idx === new Date().getHours() : idx === daily.length - 1;
                  const pct = d.total > 0 ? Math.max(14, Math.round((d.total / maxDayTotal) * 100)) : 0;
                  return (
                    <div
                      key={d.date}
                      className={`msk-day ${isNow ? "now" : ""} ${d.total === 0 ? "zero" : ""}`}
                      onMouseEnter={() => setHoverDay({ idx, stat: d })}
                    >
                      <i style={d.total > 0 ? { height: `${pct}%` } : undefined} />
                    </div>
                  );
                })}
              </div>
              {daily.length > 0 && (
                <div className="msk-axis">
                  <span>{formatBucket(daily[0]?.date ?? "")}</span>
                  <span>{props.statsDays === 1 ? formatBucket(daily[daily.length - 1]?.date ?? "") : t.hero.today}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {stats && Object.keys(stats.byAgent).length > 0 && (
          <div className="msk-agent-strip">
            {Object.entries(stats.byAgent)
              .sort((a, b) => b[1] - a[1])
              .map(([agentId, count]) => (
                <div className="msk-agent-cell" key={agentId}>
                  <b>{agentLabel(agentId)}</b>
                  <span>
                    {count} {t.hero.unit(props.statsDays)}
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>

      <div className="msk-bar">
        <div className="segmented sm" role="group" aria-label="View mode">
          <button
            type="button"
            className={viewMode === "records" ? "active" : ""}
            onClick={() => setViewMode("records")}
          >
            {t.modes.records}
          </button>
          <button
            type="button"
            className={viewMode === "sessions" ? "active" : ""}
            onClick={() => setViewMode("sessions")}
          >
            {t.modes.sessions}
          </button>
        </div>

        <div className="grow" />

        {viewMode === "records" && (
          <>
            <MagpieMenu
              ariaLabel={t.filters.allAgents}
              value={props.agentFilter}
              onChange={props.onAgentChange}
              minWidth={112}
              options={[
                { value: "", label: t.filters.allAgents },
                ...AGENT_ITEMS.map(({ id, label }) => ({ value: id, label })),
              ]}
            />
            <MagpieMenu
              ariaLabel={t.filters.allStages}
              value={props.stageFilter}
              onChange={props.onStageChange}
              minWidth={102}
              options={[
                { value: "", label: t.filters.allStages },
                { value: "PreToolUse", label: t.stages.PreToolUse },
                { value: "PostToolUse", label: t.stages.PostToolUse },
                { value: "PreInvocation", label: t.stages.PreInvocation },
              ]}
            />
            <input
              className="input msk-q"
              value={props.search}
              onChange={(e) => props.onSearchChange(e.target.value)}
              placeholder={t.filters.search}
            />
          </>
        )}
      </div>

      {viewMode === "records" && (
        <div className="msk-facets" role="group" aria-label={t.filters.allDecisions}>
          <button
            type="button"
            className="msk-facet"
            aria-pressed={props.decisionFilter === ""}
            onClick={() => props.onDecisionChange("")}
          >
            {t.filters.allDecisions}
            <b>{stats?.total ?? 0}</b>
          </button>
          <button
            type="button"
            className="msk-facet allow"
            aria-pressed={props.decisionFilter === "allow"}
            onClick={() => props.onDecisionChange(props.decisionFilter === "allow" ? "" : "allow")}
          >
            <span className="msk-fdot" />
            {t.decisions.allow}
            <b>{allowCount}</b>
          </button>
          <button
            type="button"
            className="msk-facet ask"
            aria-pressed={props.decisionFilter === "ask"}
            onClick={() => props.onDecisionChange(props.decisionFilter === "ask" ? "" : "ask")}
          >
            <span className="msk-fdot" />
            {t.decisions.ask}
            <b>{askCount}</b>
          </button>
          <button
            type="button"
            className="msk-facet deny"
            aria-pressed={props.decisionFilter === "deny"}
            onClick={() => props.onDecisionChange(props.decisionFilter === "deny" ? "" : "deny")}
          >
            <span className="msk-fdot" />
            {t.decisions.deny}
            <b>{denyOnlyCount}</b>
          </button>
          {flaggedCount > 0 && (
            <button
              type="button"
              className="msk-facet deny"
              aria-pressed={props.decisionFilter === "flagged"}
              onClick={() => props.onDecisionChange(props.decisionFilter === "flagged" ? "" : "flagged")}
            >
              <span className="msk-fdot" />
              {t.decisions.flagged}
              <b>{flaggedCount}</b>
            </button>
          )}
          {props.sessionFilter && (
            <button type="button" className="msk-facet" aria-pressed="true" onClick={props.onClearSession}>
              {props.sessionFilter.slice(0, 12)} ×
            </button>
          )}
        </div>
      )}

      {viewMode === "sessions" ? (
        <SessionsView
          t={t}
          sessions={sessions}
          onSelectSession={(id) => {
            props.onSelectSession(id);
            setViewMode("records");
          }}
        />
      ) : records.length === 0 ? (
        <div className="card">
          <div className="empty">
            <div>{t.emptyAudit}</div>
            {hasFilters && (
              <button className="btn" style={{ marginTop: 10 }} onClick={props.onClearFilters}>
                {t.filters.clearFilters}
              </button>
            )}
          </div>
        </div>
      ) : (
        groupedDays.map((group) => (
          <div className="msk-group" key={group.label}>
            <div className="msk-gday">{group.label}</div>
            <div className="card">
              {group.items.map((rec) => {
                const open = expandedId === rec.id;
                return (
                  <div className={`audit-row ${open ? "open" : ""}`} key={rec.id}>
                    <div
                      className="audit-summary"
                      role="button"
                      tabIndex={0}
                      aria-expanded={open}
                      onClick={() => setExpandedId(open ? null : rec.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedId(open ? null : rec.id);
                        }
                      }}
                    >
                      <span className="mono muted">{formatTime(rec.at)}</span>
                      <span className="badge neutral">{agentLabel(rec.agent)}</span>
                      <span className="muted hide-sm truncate">{t.stages[rec.stage] ?? rec.stage}</span>
                      <span className="mono truncate">
                        {rec.inspected.tool ? `${rec.inspected.tool} · ` : ""}
                        {rec.inspected.commandOrTarget ?? rec.inspected.source ?? rec.reason}
                      </span>
                      <span className={`badge ${rec.decision}`}>{t.decisions[rec.decision] ?? rec.decision}</span>
                      <span className="mono muted hide-sm" style={{ textAlign: "right" }}>
                        {rec.latencyMs ? `${rec.latencyMs}ms` : "—"}
                      </span>
                      <span className="msk-chev">{open ? <CaretDown size={13} /> : <CaretRight size={13} />}</span>
                    </div>

                    {open && (
                      <div className="audit-detail">
                        <div className="detail-verdict">
                          <span className={`badge ${rec.decision}`}>{t.decisions[rec.decision] ?? rec.decision}</span>
                          <span>{t.layers[rec.layer] ?? rec.layer}</span>
                          {rec.model && <span className="muted mono">· {rec.model}</span>}
                        </div>

                        <div className="detail-grid">
                          <div className="detail-box">
                            <div className="detail-label">{t.detail.inspected}</div>
                            <pre className="code-block">
                              {rec.inspected.commandOrTarget ?? rec.inspected.source ?? "—"}
                            </pre>
                            {rec.inspected.cwd && (
                              <div className="muted mono" style={{ marginTop: 6 }}>
                                {rec.inspected.cwd}
                              </div>
                            )}
                            {rec.inspected.userRecentMessages?.length ? (
                              <div className="detail-ctx">
                                <div className="detail-label">{t.detail.context}</div>
                                {rec.inspected.userRecentMessages.map((m, idx) => (
                                  <div key={idx} className="muted">
                                    “{m}”
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>

                          <div className="detail-box">
                            <div className="detail-label">{t.detail.scores}</div>
                            {rec.scores.risk !== undefined ? (
                              <>
                                <ScoreBar
                                  label={t.detail.risk}
                                  value={rec.scores.risk}
                                  max={3}
                                  mark={th.askScore}
                                  tone={
                                    rec.scores.risk >= th.denyScore
                                      ? "danger"
                                      : rec.scores.risk >= th.askScore
                                        ? "warn"
                                        : "good"
                                  }
                                />
                                <ScoreBar
                                  label={t.detail.approval}
                                  value={rec.scores.approval ?? 0}
                                  max={1}
                                  mark={th.askP}
                                  tone={(rec.scores.approval ?? 0) >= th.askP ? "warn" : "good"}
                                />
                                {rec.scores.userRequested !== undefined && (
                                  <ScoreBar
                                    label={t.detail.userRequested}
                                    value={rec.scores.userRequested}
                                    max={1}
                                    mark={th.userP}
                                    tone={rec.scores.userRequested >= th.userP ? "good" : undefined}
                                  />
                                )}
                                {rec.scores.fromUntrusted !== undefined && (
                                  <ScoreBar
                                    label={t.detail.fromUntrusted}
                                    value={rec.scores.fromUntrusted}
                                    max={1}
                                    mark={th.untrustedP}
                                    tone={rec.scores.fromUntrusted >= th.untrustedP ? "danger" : undefined}
                                  />
                                )}
                              </>
                            ) : (
                              <div className="muted">{rec.reason}</div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      {viewMode === "records" && props.totalRecords > records.length && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "10px 4px 4px",
          }}
        >
          <span className="muted" style={{ fontSize: 12 }}>
            {t.showingCount(records.length, props.totalRecords)}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn-sm" onClick={props.onLoadMore}>
              {t.loadMore}
            </button>
            <button type="button" className="btn-sm" onClick={props.onShowAll}>
              {t.showAll}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function formatBucket(date: string): string {
  return date.length === 10 && date[4] === "-" ? date.slice(5) : date;
}

function ScoreBar({
  label,
  value,
  max,
  mark,
  tone,
}: {
  label: string;
  value: number;
  max: number;
  mark?: number;
  tone?: "good" | "warn" | "danger";
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const markPct = mark !== undefined ? Math.min(100, Math.max(0, (mark / max) * 100)) : undefined;
  return (
    <div className="score-row">
      <span className="muted">{label}</span>
      <div className="bar-track">
        <div className={`bar-fill ${tone ?? ""}`} style={{ width: `${pct}%` }} />
        {markPct !== undefined && <div className="bar-mark" style={{ left: `${markPct}%` }} />}
      </div>
      <span className="mono" style={{ textAlign: "right" }}>
        {value.toFixed(2)}
      </span>
    </div>
  );
}
