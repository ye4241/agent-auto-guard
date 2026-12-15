declare global {
  interface Window {
    __AGENT_AUTO_GUARD__?: {
      token?: string;
      theme?: string;
      lang?: string;
      build?: string;
    };
  }
}

export function getBoot() {
  return window.__AGENT_AUTO_GUARD__ ?? {};
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getBoot().token ?? "";
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }
  return data as T;
}

export function eventsUrl(): string {
  const token = getBoot().token ?? "";
  return token ? `./api/events?token=${encodeURIComponent(token)}` : "./api/events";
}
