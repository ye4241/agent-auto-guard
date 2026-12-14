export interface MagpieTheme {
  dark?: boolean;
  lang?: string;
  tokens?: Record<string, string>;
}

function applyMagpieTheme(theme: MagpieTheme): void {
  const root = document.documentElement;
  if (typeof theme.dark === "boolean") {
    root.dataset.theme = theme.dark ? "dark" : "light";
    root.style.colorScheme = theme.dark ? "dark" : "light";
  }
  if (theme.lang) {
    root.lang = theme.lang;
  }
  if (theme.tokens && typeof theme.tokens === "object") {
    for (const [key, value] of Object.entries(theme.tokens)) {
      if (typeof value === "string") {
        root.style.setProperty(`--magpie-${key}`, value);
      }
    }
  }
}

export function connectMagpieBridge(onTheme: (theme: MagpieTheme) => void): () => void {
  if (typeof window === "undefined" || window.parent === window) {
    return () => {};
  }

  let nextId = 0;
  const pending = new Map<number, (result: Record<string, unknown>) => void>();

  const call = (method: string, params?: unknown) => {
    const id = ++nextId;
    return new Promise<Record<string, unknown>>((resolve) => {
      pending.set(id, resolve);
      window.parent.postMessage({ magpie: 1, id, method, params }, "*");
    });
  };

  const handleMessage = (ev: MessageEvent) => {
    if (ev.source !== window.parent) return;
    const msg = ev.data as {
      magpie?: number;
      id?: number;
      event?: string;
      data?: MagpieTheme;
      result?: Record<string, unknown>;
      error?: string;
    };
    if (!msg || msg.magpie !== 1) return;

    if (msg.event === "theme" && msg.data) {
      applyMagpieTheme(msg.data);
      onTheme(msg.data);
      return;
    }

    if (typeof msg.id === "number") {
      const resolve = pending.get(msg.id);
      if (resolve) {
        pending.delete(msg.id);
        if (!msg.error && msg.result) resolve(msg.result);
      }
    }
  };

  window.addEventListener("message", handleMessage);

  // Handshake with Magpie host to receive live theme tokens and language.
  void call("hello").then((res) => {
    const theme: MagpieTheme = {
      dark: typeof res.dark === "boolean" ? res.dark : undefined,
      lang: typeof res.lang === "string" ? res.lang : undefined,
      tokens: res.tokens && typeof res.tokens === "object" ? (res.tokens as Record<string, string>) : undefined,
    };
    applyMagpieTheme(theme);
    onTheme(theme);
  });

  // Report document height to Magpie host.
  let lastHeight = -1;
  const reportSize = () => {
    const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (height !== lastHeight) {
      lastHeight = height;
      window.parent.postMessage({ magpie: 1, method: "size", params: { height } }, "*");
    }
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reportSize) : null;
  ro?.observe(document.documentElement);
  reportSize();

  return () => {
    window.removeEventListener("message", handleMessage);
    ro?.disconnect();
  };
}
