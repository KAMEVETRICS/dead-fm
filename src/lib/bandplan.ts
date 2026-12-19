export type StationProviderKind =
  | "tinyfish-news"
  | "tinyfish-tech"
  | "tinyfish-paper"
  | "defillama-markets"
  | "sft-reddit"
  | "sft-x"
  | "sft-tiktok"
  | "pirate-multi";

export type BroadcastPersona =
  | "late-night-dj"
  | "wire-anchor"
  | "numbers-station"
  | "am-conspiracy";

export type SoundtrackVibe =
  | "wire-teletype"
  | "midnight-synth"
  | "ticker-pulse"
  | "rain-highway"
  | "numbers-chime";

export interface EqSettings {
  bass: number;   // -6 to +6 (Controls analytical depth & lowshelf audio EQ)
  mid: number;    // -6 to +6 (Controls skepticism / edge & peaking audio EQ)
  treble: number; // -6 to +6 (Controls urgency / pacing & highshelf audio EQ)
}

export interface StationDef {
  id: string;
  preset: number | null; // 1-6 for licensed presets, null for DX ionospheric skip carriers
  isDx?: boolean;
  frequency: number; // MHz, e.g. 94.7
  callSign: string;
  rdsName: string;
  formatLabel: string;
  tagline: string;
  providerKind: StationProviderKind;
  monidBadge: string;
  defaultQuery: string;
  defaultPersona: BroadcastPersona;
  defaultVibe: SoundtrackVibe;
}

export const FM_MIN = 87.5;
export const FM_MAX = 108.0;
export const FM_STEP = 0.2;
export const LOCK_TOLERANCE = 0.25;

export const STATIONS: StationDef[] = [
  {
    id: "wire-news",
    preset: 1,
    frequency: 88.5,
    callSign: "WIRE-FM",
    rdsName: "MIDNIGHT WORLD WIRE",
    formatLabel: "BREAKING NEWS",
    tagline: "Live global headlines pulled straight off the browser wire.",
    providerKind: "tinyfish-news",
    monidBadge: "tinyfish /free/search",
    defaultQuery: "major breaking technology science world news today",
    defaultPersona: "wire-anchor",
    defaultVibe: "wire-teletype",
  },
  {
    id: "khnp-tech",
    preset: 2,
    frequency: 91.3,
    callSign: "KHNP-FM",
    rdsName: "SIGNAL & PAPERS",
    formatLabel: "TECH & RESEARCH",
    tagline: "Hacker dispatches, open-source drops, and fresh AI papers.",
    providerKind: "tinyfish-tech",
    monidBadge: "tinyfish /free/search",
    defaultQuery: "AI agents open source release systems engineering",
    defaultPersona: "late-night-dj",
    defaultVibe: "midnight-synth",
  },
  {
    id: "ktap-markets",
    preset: 3,
    frequency: 94.7,
    callSign: "KTAP-FM",
    rdsName: "TAPE & TICKERS",
    formatLabel: "LIVE MARKETS",
    tagline: "Real-time crypto ticker desk & 4-hour oscilloscope charts.",
    providerKind: "defillama-markets",
    monidBadge: "defillama /free/prices + /chart",
    defaultQuery:
      "coingecko:bitcoin,coingecko:ethereum,coingecko:solana,coingecko:dogecoin,coingecko:sui,coingecko:avalanche-2",
    defaultPersona: "wire-anchor",
    defaultVibe: "ticker-pulse",
  },
  {
    id: "klat-reddit",
    preset: 4,
    frequency: 98.1,
    callSign: "KLAT-FM",
    rdsName: "2AM CALL-IN LINE",
    formatLabel: "NIGHT CALL-IN",
    tagline: "Live late-night confessionals and hot threads from Reddit.",
    providerKind: "sft-reddit",
    monidBadge: "sft /free/reddit/subreddit-posts",
    defaultQuery: "AskReddit",
    defaultPersona: "late-night-dj",
    defaultVibe: "rain-highway",
  },
  {
    id: "kxtr-chatter",
    preset: 5,
    frequency: 101.9,
    callSign: "KXTR-FM",
    rdsName: "CHATTER SCANNER",
    formatLabel: "X INTERCEPTS",
    tagline: "Raw public chatter intercepted live across X.",
    providerKind: "sft-x",
    monidBadge: "sft /free/x/search",
    defaultQuery: "AI buildathon OR coding agent OR generative UI",
    defaultPersona: "am-conspiracy",
    defaultVibe: "midnight-synth",
  },
  {
    id: "kpul-viral",
    preset: 6,
    frequency: 105.5,
    callSign: "KPUL-FM",
    rdsName: "MIDNIGHT VIRAL RADAR",
    formatLabel: "CULTURE PULSE",
    tagline: "What the night shift is watching right now on TikTok.",
    providerKind: "sft-tiktok",
    monidBadge: "sft /free/tiktok/search",
    defaultQuery: "weird science tech gadget viral",
    defaultPersona: "late-night-dj",
    defaultVibe: "midnight-synth",
  },
];

// Hidden long-distance ionospheric skip stations unlocked when the DX switch is engaged
export const DX_STATIONS: StationDef[] = [
  {
    id: "dx-orbit",
    preset: null,
    isDx: true,
    frequency: 89.9,
    callSign: "DX-ORBT",
    rdsName: "DEEP SPACE RELAY",
    formatLabel: "DX SPACE WIRE",
    tagline: "Distant telemetry from space telescopes, launches, and orbital missions.",
    providerKind: "tinyfish-news",
    monidBadge: "tinyfish /free/search (DX)",
    defaultQuery: "NASA astronomy exoplanet space telescope launch discovery",
    defaultPersona: "late-night-dj",
    defaultVibe: "midnight-synth",
  },
  {
    id: "dx-showhn",
    preset: null,
    isDx: true,
    frequency: 92.9,
    callSign: "DX-CODE",
    rdsName: "SHOW HN SKIP",
    formatLabel: "DX BUILDER WIRE",
    tagline: "Late-night indie launches and underground repos skipping off the ionosphere.",
    providerKind: "tinyfish-tech",
    monidBadge: "tinyfish /free/search (DX)",
    defaultQuery: "Show HN developer tool open source release",
    defaultPersona: "wire-anchor",
    defaultVibe: "wire-teletype",
  },
  {
    id: "dx-til",
    preset: null,
    isDx: true,
    frequency: 96.3,
    callSign: "DX-FACT",
    rdsName: "MIDNIGHT ODDITIES",
    formatLabel: "DX TRIVIA",
    tagline: "Strange verified facts skipping in from r/todayilearned.",
    providerKind: "sft-reddit",
    monidBadge: "sft /free/reddit (DX)",
    defaultQuery: "todayilearned",
    defaultPersona: "late-night-dj",
    defaultVibe: "rain-highway",
  },
  {
    id: "dx-shower",
    preset: null,
    isDx: true,
    frequency: 99.7,
    callSign: "DX-SHWR",
    rdsName: "3AM SHOWERTHOUGHTS",
    formatLabel: "DX CALL-IN",
    tagline: "Unfiltered 3:00 AM realizations pulled live from r/Showerthoughts.",
    providerKind: "sft-reddit",
    monidBadge: "sft /free/reddit (DX)",
    defaultQuery: "Showerthoughts",
    defaultPersona: "am-conspiracy",
    defaultVibe: "rain-highway",
  },
  {
    id: "dx-hw",
    preset: null,
    isDx: true,
    frequency: 103.5,
    callSign: "DX-SILC",
    rdsName: "SILICON & BENCH",
    formatLabel: "DX HARDWARE",
    tagline: "Chips, boards, and retro silicon chatter from r/hardware.",
    providerKind: "sft-reddit",
    monidBadge: "sft /free/reddit (DX)",
    defaultQuery: "hardware",
    defaultPersona: "wire-anchor",
    defaultVibe: "wire-teletype",
  },
  {
    id: "dx-numbers",
    preset: null,
    isDx: true,
    frequency: 107.1,
    callSign: "UVB-76X",
    rdsName: "NUMBERS STATION",
    formatLabel: "DX SHORTWAVE",
    tagline: "Cryptographic & quantum anomaly research transmitted as coded groups.",
    providerKind: "tinyfish-paper",
    monidBadge: "tinyfish /free/search (DX)",
    defaultQuery: "cryptography quantum computing radio signal anomaly",
    defaultPersona: "numbers-station",
    defaultVibe: "numbers-chime",
  },
];

export const ALL_STATIONS: StationDef[] = [...STATIONS, ...DX_STATIONS];

export const PERSONA_META: Record<
  BroadcastPersona,
  {
    label: string;
    short: string;
    description: string;
    speechRate: number;
    speechPitch: number;
    fishCue: string;
  }
> = {
  "late-night-dj": {
    label: "LATE-NIGHT DJ",
    short: "DJ",
    description: "Warm 2:00 AM FM host voice with witty commentary and caller banter.",
    speechRate: 0.94,
    speechPitch: 0.88,
    fishCue: "[calm, warm, smooth]",
  },
  "wire-anchor": {
    label: "DEADPAN WIRE",
    short: "WIRE",
    description: "Crisp all-news radio teletype anchor: fast facts, zero fluff.",
    speechRate: 1.08,
    speechPitch: 0.98,
    fishCue: "[clear, brisk, matter-of-fact]",
  },
  "numbers-station": {
    label: "NUMBERS STATION",
    short: "NUM",
    description: "Eerie shortwave broadcast framing real internet signals as coded dispatches.",
    speechRate: 0.84,
    speechPitch: 0.72,
    fishCue: "[cold, flat, slow]",
  },
  "am-conspiracy": {
    label: "COAST-TO-COAST AM",
    short: "AM",
    description: "High-drama midnight AM call-in host connecting every dot with theatrical skepticism.",
    speechRate: 1.0,
    speechPitch: 0.82,
    fishCue: "[intense, intrigued]",
  },
};

export function clampFrequency(mhz: number): number {
  const clamped = Math.min(FM_MAX, Math.max(FM_MIN, mhz));
  return Math.round(clamped * 10) / 10;
}

export function formatFrequency(mhz: number): string {
  return clampFrequency(mhz).toFixed(1);
}

export interface SignalLockState {
  lockedStation: StationDef | null;
  nearestStation: StationDef;
  distanceMHz: number;
  signalStrength: number; // 0 = pure dead air static, 1 = crystal stereo lock
  inHeterodyneZone: boolean;
}

export function computeSignalLock(
  mhz: number,
  pirateFreq: number | null = null,
  dxEnabled = false
): SignalLockState {
  const activePool = dxEnabled ? ALL_STATIONS : STATIONS;
  let nearest = activePool[0];
  let bestDist = Math.abs(mhz - nearest.frequency);

  for (const s of activePool) {
    const d = Math.abs(mhz - s.frequency);
    if (d < bestDist) {
      bestDist = d;
      nearest = s;
    }
  }

  const pirateDist = pirateFreq !== null ? Math.abs(mhz - pirateFreq) : Infinity;
  const effectiveDist = Math.min(bestDist, pirateDist);

  // DX mode widens receiver fringe sensitivity just like a real 1990s tuner!
  const fringeSpan = dxEnabled ? 1.5 : 1.15;
  const rawStrength =
    effectiveDist <= LOCK_TOLERANCE
      ? 1
      : effectiveDist >= fringeSpan
        ? 0
        : Math.max(0, 1 - (effectiveDist - LOCK_TOLERANCE) / (fringeSpan - LOCK_TOLERANCE));

  // DX skip signals arrive slightly weaker (~0.88) than local stations (1.0) for authentic realism
  const lockedStation = bestDist <= LOCK_TOLERANCE ? nearest : null;
  const signalStrength = lockedStation?.isDx ? Math.min(0.88, rawStrength) : rawStrength;
  const inHeterodyneZone = effectiveDist > 0.14 && effectiveDist < 0.85;

  return {
    lockedStation,
    nearestStation: nearest,
    distanceMHz: Math.round(effectiveDist * 10) / 10,
    signalStrength,
    inHeterodyneZone,
  };
}

export function pickPirateFrequency(topic: string): number {
  const pirateSlots = [89.3, 93.5, 96.9, 100.5, 104.1, 106.5, 107.7];
  let hash = 0;
  for (let i = 0; i < topic.length; i++) {
    hash = (hash * 31 + topic.charCodeAt(i)) >>> 0;
  }
  return pirateSlots[hash % pirateSlots.length];
}
