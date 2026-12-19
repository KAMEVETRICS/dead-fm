import { PERSONA_META, type BroadcastPersona, type StationDef } from "./bandplan";

const MONID_API_BASE = "https://api.monid.ai";
const CACHE_TTL_MS = 12 * 60 * 1000; // 12-minute station signal cache
const VOICE_CACHE_TTL_MS = 45 * 60 * 1000; // 45-minute TTS clip cache

export interface SignalReceipt {
  id: string;
  runId: string;
  provider: string;
  endpoint: string;
  status: string;
  httpStatus: number | null;
  latencyMs: number;
  costUsd: number;
  cached: boolean;
  itemCount: number;
  summary: string;
  timestamp: string;
}

export interface DiscoveredTool {
  provider: string;
  endpoint: string;
  description: string;
  priceLabel: string;
  isFree: boolean;
  healthStatus: string;
  medianLatencyMs: number | null;
  score: number;
  tags: string[];
}

export interface StationSignalBundle {
  stationLabel: string;
  frequency: number;
  callSign: string;
  queryUsed: string;
  receipts: SignalReceipt[];
  formattedWireText: string;
  previewLines: string[];
  rawItemCount: number;
}

interface CacheRecord {
  expiresAt: number;
  receipt: SignalReceipt;
  output: unknown;
}

interface VoiceCacheRecord {
  expiresAt: number;
  audioBase64: string;
  mimeType: string;
  receipt: SignalReceipt;
}

const signalCache = new Map<string, CacheRecord>();
const voiceCache = new Map<string, VoiceCacheRecord>();

function getMonidKey(): string {
  const key = process.env.MONID_API_KEY?.trim();
  if (!key) {
    throw new Error("MONID_API_KEY is missing from environment.");
  }
  return key;
}

function normalizeUsdCost(billing: unknown): number {
  if (!billing || typeof billing !== "object") return 0;
  const b = billing as Record<string, unknown>;
  const reported = (b.reportedCost ?? b.cost ?? b) as Record<string, unknown> | undefined;
  if (!reported || typeof reported !== "object") return 0;
  const rawVal = Number(reported.value ?? reported.amount ?? 0);
  if (!Number.isFinite(rawVal)) return 0;
  const unit = String(reported.unit ?? "").toUpperCase();
  if (unit === "MICRO_DOLLAR" || unit === "MICRODOLLAR" || unit === "MICRO_USD") {
    return rawVal / 1_000_000;
  }
  if (unit === "CENT" || unit === "CENTS") {
    return rawVal / 100;
  }
  return rawVal;
}

function extractHttpStatus(runObj: Record<string, unknown>): number | null {
  const pr = runObj.providerResponse as Record<string, unknown> | undefined;
  const code = pr?.httpStatus ?? pr?.status ?? runObj.httpStatus;
  return typeof code === "number" ? code : null;
}

async function monidFetchJson(
  path: string,
  init: RequestInit = {},
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const res = await fetch(`${MONID_API_BASE}${path}`, {
    ...init,
    signal,
    headers: {
      Authorization: `Bearer ${getMonidKey()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const errObj = json.error as Record<string, unknown> | string | undefined;
    const msg =
      typeof errObj === "string"
        ? errObj
        : typeof errObj?.message === "string"
          ? errObj.message
          : typeof json.message === "string"
            ? json.message
            : `Monid HTTP ${res.status}`;
    throw new Error(msg);
  }

  return json;
}

export async function discoverMonidBand(
  query: string,
  options: { freeOnly?: boolean; limit?: number; signal?: AbortSignal } = {}
): Promise<DiscoveredTool[]> {
  const payload: Record<string, unknown> = {
    query: query.trim(),
    limit: options.limit ?? 12,
  };
  if (options.freeOnly) {
    payload.tags = ["free"];
  }

  const data = await monidFetchJson(
    "/v1/discover",
    { method: "POST", body: JSON.stringify(payload) },
    options.signal
  );

  const rawList = (data.results ?? data.endpoints ?? data.data ?? []) as Array<
    Record<string, unknown>
  >;

  const out: DiscoveredTool[] = [];
  for (const item of rawList) {
    const provider = String(item.provider ?? item.providerSlug ?? "");
    const endpoint = String(item.endpoint ?? item.path ?? "");
    if (!provider || !endpoint) continue;

    const tags = Array.isArray(item.tags) ? item.tags.map(String) : [];
    const priceObj = item.price as Record<string, unknown> | string | undefined;
    const priceLabel =
      typeof priceObj === "string"
        ? priceObj
        : typeof item.priceLabel === "string"
          ? item.priceLabel
          : tags.includes("free") || endpoint.startsWith("/free/")
            ? "$0/call"
            : "metered";

    const isFree =
      tags.includes("free") ||
      endpoint.startsWith("/free/") ||
      priceLabel.includes("$0");

    const metrics = item.metrics as Record<string, unknown> | undefined;
    const healthStatus = String(
      metrics?.health ?? metrics?.status ?? item.health ?? "unknown"
    );
    const medianLatencyMs =
      typeof metrics?.medianDurationMs === "number"
        ? metrics.medianDurationMs
        : typeof metrics?.p50Ms === "number"
          ? metrics.p50Ms
          : null;

    out.push({
      provider,
      endpoint,
      description: String(item.description ?? item.summary ?? ""),
      priceLabel,
      isFree,
      healthStatus,
      medianLatencyMs,
      score: Number(item.score ?? 0),
      tags,
    });

    const alts = Array.isArray(item.alternatives)
      ? (item.alternatives as Array<Record<string, unknown>>)
      : [];
    for (const alt of alts) {
      const altEndpoint = String(alt.endpoint ?? "");
      const altTags = Array.isArray(alt.tags) ? alt.tags.map(String) : [];
      if (altEndpoint && (altTags.includes("free") || altEndpoint.startsWith("/free/"))) {
        out.push({
          provider,
          endpoint: altEndpoint,
          description: `[Free Tier] ${String(item.description ?? "")}`,
          priceLabel: "$0/call",
          isFree: true,
          healthStatus,
          medianLatencyMs,
          score: Number(item.score ?? 0),
          tags: altTags,
        });
      }
    }
  }

  const seen = new Set<string>();
  return out.filter((t) => {
    const k = `${t.provider}:${t.endpoint}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function inspectMonidEndpoint(
  provider: string,
  endpoint: string,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  return monidFetchJson(
    "/v1/inspect",
    {
      method: "POST",
      body: JSON.stringify({ provider, endpoint }),
    },
    signal
  );
}

export async function runMonidEndpoint(params: {
  provider: string;
  endpoint: string;
  body?: Record<string, unknown>;
  queryParams?: Record<string, unknown>;
  pathParams?: Record<string, unknown>;
  forceRefresh?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ receipt: SignalReceipt; output: unknown }> {
  const cacheKey = JSON.stringify({
    p: params.provider,
    e: params.endpoint,
    b: params.body ?? null,
    q: params.queryParams ?? null,
    path: params.pathParams ?? null,
  });

  if (!params.forceRefresh) {
    const cached = signalCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        receipt: {
          ...cached.receipt,
          cached: true,
          latencyMs: 4,
          timestamp: new Date().toISOString(),
        },
        output: cached.output,
      };
    }
  }

  const startedAt = Date.now();
  const input: Record<string, unknown> = {};
  if (params.body && Object.keys(params.body).length > 0) input.body = params.body;
  if (params.queryParams && Object.keys(params.queryParams).length > 0) {
    input.queryParams = params.queryParams;
  }
  if (params.pathParams && Object.keys(params.pathParams).length > 0) {
    input.pathParams = params.pathParams;
  }

  const startRes = await monidFetchJson(
    "/v1/run",
    {
      method: "POST",
      body: JSON.stringify({
        provider: params.provider,
        endpoint: params.endpoint,
        input,
      }),
    },
    params.signal
  );

  let runObj = (startRes.run ?? startRes) as Record<string, unknown>;
  const runId = String(runObj.id ?? runObj.runId ?? `run-${Date.now()}`);
  let status = String(runObj.status ?? "RUNNING").toUpperCase();

  const deadline = startedAt + (params.timeoutMs ?? 24_000);
  let pollDelay = 750;

  while (
    (status === "READY" || status === "RUNNING" || status === "QUEUED") &&
    Date.now() < deadline
  ) {
    await new Promise((r) => setTimeout(r, pollDelay));
    if (params.signal?.aborted) {
      throw new Error("Signal sweep aborted.");
    }
    const pollRes = await monidFetchJson(`/v1/runs/${runId}`, { method: "GET" }, params.signal);
    runObj = (pollRes.run ?? pollRes) as Record<string, unknown>;
    status = String(runObj.status ?? "RUNNING").toUpperCase();
    pollDelay = Math.min(2000, Math.round(pollDelay * 1.25));
  }

  let output = runObj.output ?? runObj.result ?? runObj.data ?? null;

  if (
    output &&
    typeof output === "object" &&
    "download_link" in (output as Record<string, unknown>) &&
    typeof (output as Record<string, unknown>).download_link === "string"
  ) {
    try {
      const dl = await fetch(String((output as Record<string, unknown>).download_link), {
        signal: params.signal,
      });
      if (dl.ok) {
        output = await dl.json();
      }
    } catch {
      // keep inline reference
    }
  }

  const latencyMs = Date.now() - startedAt;
  const httpStatus = extractHttpStatus(runObj);
  const costUsd = normalizeUsdCost(runObj.billing ?? runObj.cost);
  const itemCount = countItems(output);

  const receipt: SignalReceipt = {
    id: `${params.provider}:${params.endpoint}:${runId}`,
    runId,
    provider: params.provider,
    endpoint: params.endpoint,
    status,
    httpStatus,
    latencyMs,
    costUsd,
    cached: false,
    itemCount,
    summary: summarizeOutput(params.provider, params.endpoint, output, status, httpStatus),
    timestamp: new Date().toISOString(),
  };

  if (status === "COMPLETED" && (httpStatus === null || (httpStatus >= 200 && httpStatus < 300))) {
    signalCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      receipt,
      output,
    });
  }

  return { receipt, output };
}

/**
 * Tier 3 Opt-In Studio DJ Voice via Monid Fish Audio s3-pro ($0.015 / 1K bytes ≈ $0.002-$0.0036/clip).
 * Hard-capped at 240 chars and cached in memory for 45 min so replays cost $0.0000.
 */
export async function synthesizeStudioVoiceViaMonid(params: {
  text: string;
  persona: BroadcastPersona;
  signal?: AbortSignal;
}): Promise<{ audioBase64: string; mimeType: string; receipt: SignalReceipt }> {
  const cleanText = params.text.replace(/\s+/g, " ").trim().slice(0, 240);
  if (!cleanText) {
    throw new Error("Voice script is empty.");
  }

  const cacheKey = `${params.persona}:${cleanText}`;
  const cached = voiceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      receipt: {
        ...cached.receipt,
        cached: true,
        latencyMs: 3,
        costUsd: 0,
        timestamp: new Date().toISOString(),
      },
    };
  }

  const pMeta = PERSONA_META[params.persona];
  const directedText = `${pMeta.fishCue} ${cleanText}`;

  const { receipt, output } = await runMonidEndpoint({
    provider: "fishaudio",
    endpoint: "/text-to-speech",
    body: {
      text: directedText,
      model: "s3-pro",
      latency: "low",
      prosody: {
        speed: pMeta.speechRate,
        normalize_loudness: true,
      },
    },
    forceRefresh: true,
    timeoutMs: 22_000,
    signal: params.signal,
  });

  if (receipt.status !== "COMPLETED") {
    throw new Error(`Fish Audio studio voice returned ${receipt.status}`);
  }

  const outObj = (output ?? {}) as Record<string, unknown>;
  const audioObj = (outObj.audio ?? outObj) as Record<string, unknown>;
  const downloadUrl = String(
    audioObj.download_link ?? audioObj.url ?? outObj.download_link ?? outObj.url ?? ""
  );

  if (!downloadUrl || !/^https?:\/\//i.test(downloadUrl)) {
    throw new Error("Monid Fish Audio completed without an audio download link.");
  }

  const audioRes = await fetch(downloadUrl, { signal: params.signal });
  if (!audioRes.ok) {
    throw new Error(`Failed to fetch studio audio stream (HTTP ${audioRes.status}).`);
  }

  const arrayBuf = await audioRes.arrayBuffer();
  const audioBase64 = Buffer.from(arrayBuf).toString("base64");
  const mimeType = audioRes.headers.get("content-type") || "audio/mpeg";

  const finalReceipt: SignalReceipt = {
    ...receipt,
    summary: `fishaudio/text-to-speech · s3-pro MP3 (${Math.round(arrayBuf.byteLength / 1024)} KB)`,
  };

  voiceCache.set(cacheKey, {
    expiresAt: Date.now() + VOICE_CACHE_TTL_MS,
    audioBase64,
    mimeType,
    receipt: finalReceipt,
  });

  return { audioBase64, mimeType, receipt: finalReceipt };
}

function countItems(output: unknown): number {
  if (!output) return 0;
  if (Array.isArray(output)) return output.length;
  if (typeof output === "object") {
    const o = output as Record<string, unknown>;
    for (const k of ["results", "posts", "videos", "items", "data", "tweets"]) {
      if (Array.isArray(o[k])) return (o[k] as unknown[]).length;
    }
    if (o.coins && typeof o.coins === "object") {
      return Object.keys(o.coins as Record<string, unknown>).length;
    }
  }
  return 1;
}

function summarizeOutput(
  provider: string,
  endpoint: string,
  output: unknown,
  status: string,
  httpStatus: number | null
): string {
  if (status !== "COMPLETED") return `${provider}${endpoint} (${status})`;
  if (httpStatus && httpStatus >= 400) return `${provider}${endpoint} HTTP ${httpStatus}`;
  const n = countItems(output);
  return `${provider}${endpoint} · ${n} live signal${n === 1 ? "" : "s"}`;
}

function clip(value: unknown, maxLen: number): string {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function formatTinyfishSearch(output: unknown, label: string): { text: string; preview: string[] } {
  const obj = (output ?? {}) as Record<string, unknown>;
  const results = (
    Array.isArray(obj.results)
      ? obj.results
      : Array.isArray(obj.data)
        ? obj.data
        : Array.isArray(output)
          ? output
          : []
  ) as Array<Record<string, unknown>>;

  if (results.length === 0) {
    return { text: `[${label}] No live search hits returned.`, preview: [] };
  }

  const preview: string[] = [];
  const text = results
    .slice(0, 5)
    .map((r, i) => {
      const title = clip(r.title, 110);
      const site = clip(r.site_name ?? r.publisher ?? r.source ?? "", 36);
      const date = clip(r.published_date ?? r.date ?? r.year ?? "", 22);
      const snippet = clip(r.snippet ?? r.description ?? r.abstract ?? "", 165);
      const url = clip(r.url ?? r.pdf_url ?? "", 140);
      preview.push(`${site ? `[${site}] ` : ""}${title}`);
      return `${i + 1}. "${title}" (${site || "Web"}${date ? ` · ${date}` : ""}) | ${snippet} | ${url}`;
    })
    .join("\n");

  return { text, preview };
}

function formatTinyfishFetch(output: unknown): { text: string; preview: string[] } {
  const obj = (output ?? {}) as Record<string, unknown>;
  const results = (
    Array.isArray(obj.results) ? obj.results : Array.isArray(output) ? output : [obj]
  ) as Array<Record<string, unknown>>;

  const preview: string[] = [];
  const text = results
    .slice(0, 1)
    .map((r, i) => {
      const title = clip(r.title ?? r.final_url ?? "Fetched Page", 120);
      const url = clip(r.final_url ?? r.url ?? "", 150);
      const body = clip(r.text ?? r.markdown ?? "", 1200);
      preview.push(`FETCHED: ${title}`);
      preview.push(clip(body, 110));
      return `FETCHED PAGE ${i + 1}: "${title}" (${url})\n${body}`;
    })
    .join("\n");

  return { text, preview };
}

function formatDefiLlama(
  pricesOutput: unknown,
  chartOutput: unknown
): { text: string; preview: string[] } {
  const priceRoot = (pricesOutput ?? {}) as Record<string, unknown>;
  const coinsMap = (priceRoot.coins ?? priceRoot) as Record<string, Record<string, unknown>>;
  const chartRoot = (chartOutput ?? {}) as Record<string, unknown>;
  const chartMap = (chartRoot.coins ?? {}) as Record<string, Record<string, unknown>>;

  const lines: string[] = [];
  const preview: string[] = [];

  for (const [coinKey, info] of Object.entries(coinsMap)) {
    if (!info || typeof info !== "object" || typeof info.price !== "number") continue;
    const symbol = String(info.symbol ?? coinKey.split(":")[1] ?? coinKey).toUpperCase();
    const price = Number(info.price);
    const chartEntry = chartMap[coinKey] as
      | { prices?: Array<{ timestamp: number; price: number }> }
      | undefined;
    const series = Array.isArray(chartEntry?.prices)
      ? chartEntry.prices.map((p) => Number(p.price)).filter(Number.isFinite)
      : [];

    let pctChange = "0.0%";
    let direction = "flat";
    if (series.length >= 2) {
      const first = series[0];
      const last = series[series.length - 1];
      if (first > 0) {
        const diff = ((last - first) / first) * 100;
        pctChange = `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}%`;
        direction = diff > 0.15 ? "up" : diff < -0.15 ? "down" : "flat";
      }
    }

    const formattedPrice =
      price >= 100
        ? `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
        : price >= 1
          ? `$${price.toFixed(2)}`
          : `$${price.toFixed(4)}`;

    const spark =
      series.length >= 2
        ? `[${series.slice(-8).map((n) => Number(n.toFixed(price >= 10 ? 2 : 4))).join(", ")}]`
        : `[${Number((price * 0.994).toFixed(4))}, ${Number(price.toFixed(4))}]`;

    preview.push(`${symbol} ${formattedPrice} (${pctChange})`);
    lines.push(
      `- ${symbol}: price=${formattedPrice} | delta=${pctChange} | dir=${direction} | spark=${spark}`
    );
  }

  return {
    text:
      lines.length > 0
        ? `LIVE DEFILLAMA TAPE:\n${lines.join("\n")}`
        : "No live token quotes returned from DefiLlama.",
    preview,
  };
}

function formatSocialPosts(output: unknown, network: string): { text: string; preview: string[] } {
  const obj = (output ?? {}) as Record<string, unknown>;
  const items = (
    Array.isArray(output)
      ? output
      : Array.isArray(obj.posts)
        ? obj.posts
        : Array.isArray(obj.videos)
          ? obj.videos
          : Array.isArray(obj.results)
            ? obj.results
            : Array.isArray(obj.data)
              ? obj.data
              : []
  ) as Array<Record<string, unknown>>;

  if (items.length === 0) return { text: `[${network}] No public posts returned.`, preview: [] };

  const preview: string[] = [];
  const text = items
    .slice(0, 5)
    .map((p, i) => {
      const author = clip(p.author ?? p.username ?? p.subreddit ?? "caller", 36);
      const title = clip(p.title ?? "", 115);
      const body = clip(p.text ?? p.description ?? p.caption ?? "", 150);
      const likes = p.likes ?? p.score ?? 0;
      const comments = p.comments ?? 0;
      const views = p.views ?? null;
      const url = clip(p.url ?? "", 140);
      const sub = p.subreddit ? `r/${p.subreddit} · ` : "";
      const stats = views
        ? `${likes} likes · ${views} views`
        : `${likes} upvotes · ${comments} replies`;
      preview.push(`@${author}: ${title || clip(body, 90)}`);
      return `${i + 1}. ${sub}@${author} [${stats}] | ${title}${body && body !== title ? ` — ${body}` : ""} | ${url}`;
    })
    .join("\n");

  return { text, preview };
}

export async function receiveStationSignal(params: {
  station: StationDef | null;
  frequency: number;
  customTopic?: string;
  forceRefresh?: boolean;
  discoveredOverride?: {
    provider: string;
    endpoint: string;
    body?: Record<string, unknown>;
    queryParams?: Record<string, unknown>;
    pathParams?: Record<string, unknown>;
  };
  onReceipt?: (receipt: SignalReceipt) => void;
  signal?: AbortSignal;
}): Promise<StationSignalBundle> {
  const receipts: SignalReceipt[] = [];
  const pushReceipt = (r: SignalReceipt) => {
    receipts.push(r);
    params.onReceipt?.(r);
  };

  const custom = params.customTopic?.trim();

  // Case A: User patched a live discovered Monid endpoint from the Band Scanner
  if (params.discoveredOverride) {
    const ov = params.discoveredOverride;
    const res = await runMonidEndpoint({
      provider: ov.provider,
      endpoint: ov.endpoint,
      body: ov.body,
      queryParams: ov.queryParams,
      pathParams: ov.pathParams,
      forceRefresh: params.forceRefresh,
      signal: params.signal,
    });
    pushReceipt(res.receipt);
    const serialized = clip(JSON.stringify(res.output, null, 2), 1800);
    return {
      stationLabel: `SCANNER PATCH · ${ov.provider}${ov.endpoint}`,
      frequency: params.frequency,
      callSign: "SCAN-FM",
      queryUsed: `${ov.provider}${ov.endpoint}`,
      receipts,
      formattedWireText: `LIVE MONID SCANNER PAYLOAD (${ov.provider}${ov.endpoint}):\n${serialized}`,
      previewLines: [
        `PATCHED ${ov.provider}${ov.endpoint}`,
        `${res.receipt.itemCount} live records received in ${res.receipt.latencyMs}ms`,
      ],
      rawItemCount: res.receipt.itemCount,
    };
  }

  // Case B: Pirate frequency or custom CB Call-In topic / URL / subreddit
  if (!params.station || custom) {
    const topic = custom || `interesting live internet stories frequency ${params.frequency.toFixed(1)}`;
    const isUrl = /^https?:\/\/\S+$/i.test(topic);
    const subMatch = topic.match(/^r\/([a-zA-Z0-9_]{2,40})$/i);

    if (isUrl) {
      const fetched = await runMonidEndpoint({
        provider: "tinyfish",
        endpoint: "/free/fetch",
        body: {
          urls: [topic],
          format: "markdown",
          purpose: "Extract live article/page content for late-night radio desk broadcast",
        },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      });
      pushReceipt(fetched.receipt);
      const formatted = formatTinyfishFetch(fetched.output);
      return {
        stationLabel: "PIRATE URL INTERCEPT",
        frequency: params.frequency,
        callSign: "PIR8-FM",
        queryUsed: topic,
        receipts,
        formattedWireText: formatted.text,
        previewLines: formatted.preview,
        rawItemCount: fetched.receipt.itemCount,
      };
    }

    if (subMatch) {
      const subName = subMatch[1];
      const reddit = await runMonidEndpoint({
        provider: "sft",
        endpoint: "/free/reddit/subreddit-posts",
        body: { subreddit: subName, sort: "hot", limit: 6 },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      });
      pushReceipt(reddit.receipt);
      const formatted = formatSocialPosts(reddit.output, "Reddit");
      return {
        stationLabel: `PIRATE CALL-IN · r/${subName}`,
        frequency: params.frequency,
        callSign: "PIR8-FM",
        queryUsed: `r/${subName}`,
        receipts,
        formattedWireText: `LIVE SUBREDDIT FEED (r/${subName}):\n${formatted.text}`,
        previewLines: formatted.preview,
        rawItemCount: reddit.receipt.itemCount,
      };
    }

    const [webSettled, redditSettled] = await Promise.allSettled([
      runMonidEndpoint({
        provider: "tinyfish",
        endpoint: "/free/search",
        queryParams: {
          query: topic,
          domain_type: "news",
          purpose: `Live radio broadcast signals about ${topic}`,
        },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
      runMonidEndpoint({
        provider: "sft",
        endpoint: "/free/reddit/search",
        body: { query: topic, limit: 5 },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
    ]);

    const sections: string[] = [];
    const previews: string[] = [];
    if (webSettled.status === "fulfilled") {
      pushReceipt(webSettled.value.receipt);
      const f = formatTinyfishSearch(webSettled.value.output, "Web");
      sections.push(`LIVE WEB WIRE (tinyfish /free/search):\n${f.text}`);
      previews.push(...f.preview.slice(0, 3));
    }
    if (redditSettled.status === "fulfilled") {
      pushReceipt(redditSettled.value.receipt);
      const f = formatSocialPosts(redditSettled.value.output, "Reddit");
      sections.push(`LIVE REDDIT CALL-IN LINES (sft /free/reddit/search):\n${f.text}`);
      previews.push(...f.preview.slice(0, 2));
    }

    return {
      stationLabel: `PIRATE BAND · ${topic.toUpperCase().slice(0, 28)}`,
      frequency: params.frequency,
      callSign: "PIR8-FM",
      queryUsed: topic,
      receipts,
      formattedWireText: sections.join("\n\n") || "Weak pirate carrier — no remote hits returned.",
      previewLines: previews,
      rawItemCount: receipts.reduce((sum, r) => sum + r.itemCount, 0),
    };
  }

  // Case C: Licensed Presets (1-6) + DX Ionospheric Skip Stations
  const st = params.station;

  if (st.providerKind === "tinyfish-news") {
    const res = await runMonidEndpoint({
      provider: "tinyfish",
      endpoint: "/free/search",
      queryParams: {
        query: st.defaultQuery,
        domain_type: "news",
        recency_minutes: 1440,
        purpose: "Latest global breaking news headlines for live radio wire desk",
      },
      forceRefresh: params.forceRefresh,
      signal: params.signal,
    });
    pushReceipt(res.receipt);
    const f = formatTinyfishSearch(res.output, st.callSign);
    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: st.defaultQuery,
      receipts,
      formattedWireText: `LIVE NEWS WIRE (tinyfish /free/search):\n${f.text}`,
      previewLines: f.preview,
      rawItemCount: res.receipt.itemCount,
    };
  }

  if (st.providerKind === "tinyfish-paper") {
    const res = await runMonidEndpoint({
      provider: "tinyfish",
      endpoint: "/free/search",
      queryParams: {
        query: st.defaultQuery,
        domain_type: "research_paper",
        pub_year_min: 2024,
        purpose: "Recent scientific and cryptographic research for shortwave DX numbers station",
      },
      forceRefresh: params.forceRefresh,
      signal: params.signal,
    });
    pushReceipt(res.receipt);
    const f = formatTinyfishSearch(res.output, st.callSign);
    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: st.defaultQuery,
      receipts,
      formattedWireText: `LIVE SHORTWAVE RESEARCH WIRE (tinyfish /free/search):\n${f.text}`,
      previewLines: f.preview,
      rawItemCount: res.receipt.itemCount,
    };
  }

  if (st.providerKind === "tinyfish-tech") {
    const [hnSettled, paperSettled] = await Promise.allSettled([
      runMonidEndpoint({
        provider: "tinyfish",
        endpoint: "/free/search",
        queryParams: {
          query: st.defaultQuery,
          domain_type: "web",
          include_domains: "news.ycombinator.com,github.com",
          recency_minutes: 10080,
          purpose: "Top fresh engineering releases and Hacker News threads",
        },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
      runMonidEndpoint({
        provider: "tinyfish",
        endpoint: "/free/search",
        queryParams: {
          query: "generative UI LLM agents architecture",
          domain_type: "research_paper",
          pub_year_min: 2025,
          purpose: "Recent AI research papers for late-night tech radio",
        },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
    ]);

    const parts: string[] = [];
    const previews: string[] = [];
    if (hnSettled.status === "fulfilled") {
      pushReceipt(hnSettled.value.receipt);
      const f = formatTinyfishSearch(hnSettled.value.output, st.callSign);
      parts.push(`LIVE HN & GITHUB WIRE:\n${f.text}`);
      previews.push(...f.preview.slice(0, 3));
    }
    if (paperSettled.status === "fulfilled") {
      pushReceipt(paperSettled.value.receipt);
      const f = formatTinyfishSearch(paperSettled.value.output, "ARXIV");
      parts.push(`LIVE RESEARCH PAPERS:\n${f.text}`);
      previews.push(...f.preview.slice(0, 2));
    }

    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: st.defaultQuery,
      receipts,
      formattedWireText: parts.join("\n\n") || "Signal interference on KHNP-FM.",
      previewLines: previews,
      rawItemCount: receipts.reduce((sum, r) => sum + r.itemCount, 0),
    };
  }

  if (st.providerKind === "defillama-markets") {
    const [priceSettled, chartSettled] = await Promise.allSettled([
      runMonidEndpoint({
        provider: "defillama",
        endpoint: "/free/prices/current/{coins}",
        pathParams: { coins: st.defaultQuery },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
      runMonidEndpoint({
        provider: "defillama",
        endpoint: "/free/chart/{coins}",
        pathParams: { coins: st.defaultQuery },
        queryParams: { period: "4h", span: 10 },
        forceRefresh: params.forceRefresh,
        signal: params.signal,
      }),
    ]);

    const priceOut = priceSettled.status === "fulfilled" ? priceSettled.value.output : null;
    const chartOut = chartSettled.status === "fulfilled" ? chartSettled.value.output : null;
    if (priceSettled.status === "fulfilled") pushReceipt(priceSettled.value.receipt);
    if (chartSettled.status === "fulfilled") pushReceipt(chartSettled.value.receipt);

    const f = formatDefiLlama(priceOut, chartOut);
    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: "BTC, ETH, SOL, DOGE, SUI, AVAX",
      receipts,
      formattedWireText: f.text,
      previewLines: f.preview,
      rawItemCount: receipts.reduce((sum, r) => sum + r.itemCount, 0),
    };
  }

  if (st.providerKind === "sft-reddit") {
    const res = await runMonidEndpoint({
      provider: "sft",
      endpoint: "/free/reddit/subreddit-posts",
      body: { subreddit: st.defaultQuery, sort: "hot", limit: 6 },
      forceRefresh: params.forceRefresh,
      signal: params.signal,
    });
    pushReceipt(res.receipt);
    const f = formatSocialPosts(res.output, "Reddit");
    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: `r/${st.defaultQuery}`,
      receipts,
      formattedWireText: `LIVE 2AM REDDIT CALL-IN LINE (r/${st.defaultQuery}):\n${f.text}`,
      previewLines: f.preview,
      rawItemCount: res.receipt.itemCount,
    };
  }

  if (st.providerKind === "sft-x") {
    const res = await runMonidEndpoint({
      provider: "sft",
      endpoint: "/free/x/search",
      body: { query: st.defaultQuery, limit: 6 },
      forceRefresh: params.forceRefresh,
      signal: params.signal,
    });
    pushReceipt(res.receipt);
    const f = formatSocialPosts(res.output, "X");
    return {
      stationLabel: st.rdsName,
      frequency: st.frequency,
      callSign: st.callSign,
      queryUsed: st.defaultQuery,
      receipts,
      formattedWireText: `LIVE X / TWITTER INTERCEPTS:\n${f.text}`,
      previewLines: f.preview,
      rawItemCount: res.receipt.itemCount,
    };
  }

  // Default: sft-tiktok
  const res = await runMonidEndpoint({
    provider: "sft",
    endpoint: "/free/tiktok/search",
    body: {
      query: st.defaultQuery,
      limit: 6,
      sortBy: "most-liked",
      postedWithin: "this-week",
    },
    forceRefresh: params.forceRefresh,
    signal: params.signal,
  });
  pushReceipt(res.receipt);
  const f = formatSocialPosts(res.output, "TikTok");
  return {
    stationLabel: st.rdsName,
    frequency: st.frequency,
    callSign: st.callSign,
    queryUsed: st.defaultQuery,
    receipts,
    formattedWireText: `LIVE TIKTOK RADAR:\n${f.text}`,
    previewLines: f.preview,
    rawItemCount: res.receipt.itemCount,
  };
}
