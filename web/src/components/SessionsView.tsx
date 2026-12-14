import type { SessionSummary } from "../../../src/core/index.ts";
import type { Messages } from "../i18n.ts";
import { agentLabel, formatTime } from "../types.ts";

export function SessionsView({
  t,
  sessions,
  onSelectSession,
}: {
  t: Messages;
  sessions: SessionSummary[];
  onSelectSession: (sessionId: string) => void;
}) {
  return (
    <div className="card">
      {sessions.length === 0 ? (
        <div className="empty">{t.sessions.empty}</div>
      ) : (
        sessions.map((s) => (
          <div
            key={`${s.agent}:${s.sessionId}`}
            className="audit-row"
            style={{ padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                <span className="badge neutral">{agentLabel(s.agent)}</span>
                <span className="mono muted">{s.sessionId.slice(0, 16)}</span>
                <span className="muted">{formatTime(s.lastAt)}</span>
              </div>
              <div className="truncate">{s.lastPrompt || s.cwd || "—"}</div>
            </div>
            <div className="inline-actions">
              <span className="badge allow">{s.allowCount}</span>
              {s.askCount > 0 && <span className="badge ask">{s.askCount}</span>}
              {s.denyCount + s.flaggedCount > 0 && <span className="badge deny">{s.denyCount + s.flaggedCount}</span>}
              <button className="btn" onClick={() => onSelectSession(s.sessionId)}>
                {t.sessions.viewLogs}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
