import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditRecord, SessionSummary } from "../../src/core/index.ts";
import { apiFetch, eventsUrl, getBoot } from "./api.ts";
import { AuditView } from "./components/AuditView.tsx";
import { MagpieMenu } from "./components/MagpieControls.tsx";
import { SettingsView } from "./components/SettingsView.tsx";
import { dict, LANG_LABELS, normalizeLang, type Lang } from "./i18n.ts";
import { connectMagpieBridge } from "./magpieBridge.ts";
import type { ConfigResponse, StatsResponse } from "./types.ts";

type Tab = "observe" | "settings";

function isEmbeddedInMagpie(): boolean {
  const boot = getBoot();
  return window.parent !== window || Boolean(boot.lang || boot.theme);
}

export function App() {
  const embedded = isEmbeddedInMagpie();
  const [lang, setLang] = useState<Lang>(() => normalizeLang(getBoot().lang || navigator.language || "zh-Hans"));
  const [tab, setTab] = useState<Tab>("observe");
  const [statsDays, setStatsDays] = useState<1 | 7 | 30>(1);
  const [live, setLive] = useState(false);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [records, setRecords] = useState<AuditRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [listLimit, setListLimit] = useState(150);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [cfg, setCfg] = useState<ConfigResponse | null>(null);

  const [agentFilter, setAgentFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [decisionFilter, setDecisionFilter] = useState("");
  const [sessionFilter, setSessionFilter] = useState("");
  const [search, setSearch] = useState("");

  const t = dict[lang];

  useEffect(() => {
    const applyTheme = (dark: boolean) => {
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
    };
    const bootTheme = getBoot().theme;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    applyTheme(bootTheme === "dark" || (!bootTheme && Boolean(mq?.matches)));

    const disconnectBridge = connectMagpieBridge((theme) => {
      if (typeof theme.dark === "boolean") applyTheme(theme.dark);
      if (theme.lang) setLang(normalizeLang(theme.lang));
    });
    const onMq = (e: MediaQueryListEvent) => {
      if (!embedded && !bootTheme) applyTheme(e.matches);
    };
    mq?.addEventListener?.("change", onMq);
    return () => {
      disconnectBridge();
      mq?.removeEventListener?.("change", onMq);
    };
  }, [embedded]);

  const loadAll = useCallback(async () => {
    const params = new URLSearchParams({ days: String(statsDays), limit: String(listLimit) });
    if (agentFilter) params.set("agent", agentFilter);
    if (stageFilter) params.set("stage", stageFilter);
    if (decisionFilter) params.set("decision", decisionFilter);
    if (sessionFilter) params.set("sessionId", sessionFilter);
    if (search.trim()) params.set("q", search.trim());

    const [st, au, se, cf] = await Promise.all([
      apiFetch<StatsResponse>(`./api/stats?days=${statsDays}`),
      apiFetch<{ records: AuditRecord[]; total: number }>(`./api/audit?${params}`),
      apiFetch<{ sessions: SessionSummary[] }>(`./api/sessions?days=${statsDays}`),
      apiFetch<ConfigResponse>("./api/config"),
    ]);
    setStats(st);
    setRecords(au.records);
    setTotalRecords(au.total);
    setSessions(se.sessions);
    setCfg(cf);
  }, [statsDays, listLimit, agentFilter, stageFilter, decisionFilter, sessionFilter, search]);

  useEffect(() => {
    setListLimit(150);
  }, [statsDays, agentFilter, stageFilter, decisionFilter, sessionFilter, search]);

  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  useEffect(() => {
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      es?.close();
      const next = new EventSource(eventsUrl());
      es = next;
      next.onopen = () => {
        attempt = 0;
        setLive(true);
        const currentBuild = getBoot().build;
        if (currentBuild) {
          fetch("./_guard/health", { cache: "no-store" })
            .then((r) => (r.ok ? (r.json() as Promise<{ build?: string }>) : null))
            .then((h) => {
              if (h?.build && h.build !== currentBuild) {
                window.location.reload();
              }
            })
            .catch(() => {});
        }
        loadAllRef.current().catch(() => {});
      };
      next.onerror = () => {
        setLive(false);
        if (next.readyState === EventSource.CLOSED && !disposed) {
          const delay = Math.min(5000, 1000 * 2 ** Math.min(attempt++, 3));
          if (timer) clearTimeout(timer);
          timer = setTimeout(connect, delay);
        }
      };
      next.addEventListener("update", () => {
        loadAllRef.current().catch(() => {});
      });
    };

    const onVisible = () => {
      if (document.visibilityState === "visible" && (!es || es.readyState === EventSource.CLOSED)) {
        attempt = 0;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      es?.close();
    };
  }, []);

  return (
    <div className="shell">
      <div className="view-bar">
        <div className="view-crumb">
          <b>{tab === "observe" ? t.tabs.observe : t.tabs.settings}</b>
          {tab === "observe" && (
            <span className={`msk-live ${live ? "" : "offline"}`}>
              <i />
              {live ? t.live : t.offline}
            </span>
          )}
        </div>
        <div className="view-bar-right">
          {!embedded && (
            <MagpieMenu
              ariaLabel="Language"
              value={lang}
              onChange={(v) => setLang(v as Lang)}
              minWidth={90}
              options={(Object.keys(LANG_LABELS) as Lang[]).map((code) => ({
                value: code,
                label: LANG_LABELS[code],
              }))}
            />
          )}
          <button
            type="button"
            className="text-link"
            onClick={() => setTab(tab === "observe" ? "settings" : "observe")}
          >
            {tab === "observe" ? t.nav.openSettings : t.nav.backToObserve}
          </button>
        </div>
      </div>

      {tab === "observe" && (
        <AuditView
          t={t}
          lang={lang}
          statsDays={statsDays}
          onStatsDaysChange={setStatsDays}
          stats={stats}
          records={records}
          totalRecords={totalRecords}
          sessions={sessions}
          onLoadMore={() => setListLimit((n) => (n > 0 ? n + 200 : 0))}
          onShowAll={() => setListLimit(0)}
          thresholds={cfg?.effective.thresholds}
          agentFilter={agentFilter}
          stageFilter={stageFilter}
          decisionFilter={decisionFilter}
          sessionFilter={sessionFilter}
          search={search}
          onAgentChange={setAgentFilter}
          onStageChange={setStageFilter}
          onDecisionChange={setDecisionFilter}
          onSelectSession={setSessionFilter}
          onClearSession={() => setSessionFilter("")}
          onClearFilters={() => {
            setAgentFilter("");
            setStageFilter("");
            setDecisionFilter("");
            setSessionFilter("");
            setSearch("");
          }}
          onSearchChange={setSearch}
        />
      )}

      {tab === "settings" && cfg && <SettingsView t={t} cfg={cfg} onSaved={loadAll} />}
    </div>
  );
}
