import type { AnswerItem, EffectiveConfig, SystemOneResult } from "./types.ts";

export interface AskOptions {
  config: EffectiveConfig;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function askSystemOne(
  state: unknown,
  questions: Record<string, Record<string, unknown>>,
  opts: AskOptions,
): Promise<SystemOneResult> {
  const { config, fetchImpl = fetch, signal, timeoutMs } = opts;
  if (config.backendKind === "none" || !config.endpointUrl) {
    throw new Error("No System One endpoint configured. Set it in Guard Settings UI or JEV_BASE_URL / JEV_API_KEY.");
  }

  const budget = AbortSignal.timeout(timeoutMs ?? config.timeoutMs);
  const abort = signal ? AbortSignal.any([signal, budget]) : budget;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
  };

  const startedAt = Date.now();
  let res!: Response;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetchImpl(config.endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ state, model: config.model, questions }),
        signal: abort,
      });
      if (res.ok || (res.status !== 429 && res.status < 500) || attempt === 2) break;
      await res.text().catch(() => {});
    } catch (err) {
      if (abort.aborted || attempt === 2) throw err;
    }
    await sleep(600 * 2 ** attempt, abort);
  }

  const latencyMs = Date.now() - startedAt;
  if (!res.ok) {
    const snippet = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`${config.backendKind} HTTP ${res.status}: ${snippet}`);
  }

  const body = (await res.json()) as {
    model?: string;
    answers?: Record<string, Record<string, unknown>>;
    providerMetadata?: { typesafe?: { confidence?: Record<string, number> } };
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const conf = body.providerMetadata?.typesafe?.confidence ?? {};
  const answers = Object.fromEntries(
    Object.entries(body.answers ?? {}).map(([id, a]): [string, AnswerItem] => [
      id,
      {
        p: (a.noul as number | undefined) ?? (a.probability as number | undefined),
        choice: a.choice as string | undefined,
        score: a.score as number | undefined,
        probabilities: a.probabilities as Record<string, number> | undefined,
        confidence: (a.confidence as number | undefined) ?? conf[id],
      },
    ]),
  );

  return {
    answers,
    model: body.model ?? config.model,
    endpoint: config.endpointUrl,
    latencyMs,
    usage: body.usage,
  };
}
