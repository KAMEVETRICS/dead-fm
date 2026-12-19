"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  createLibrary,
  defineAction,
  defineComponent,
  useIsStreaming,
  useTriggerAction,
  type ActionPlan,
} from "@openuidev/react-lang";

function dispatchRadioAction(
  trigger: ReturnType<typeof useTriggerAction>,
  label: string,
  name: string,
  params: Record<string, unknown>
) {
  // @openuidev/react-lang@1.3.1 dispatches library-defined actions via ActionPlan `custom_action` steps
  const plan = {
    steps: [{ type: "custom_action", name, params }],
  } as unknown as ActionPlan;
  void trigger(label, undefined, plan);
}
import { z } from "zod";
import {
  Volume2,
  Radio,
  ExternalLink,
  PhoneCall,
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  Compass,
  Zap,
  AudioLines,
  Waves,
  Sparkles,
} from "lucide-react";

// ============================================================================
// Custom OpenUI Actions (dispatched to CarStereo headunit via Renderer onAction)
// ============================================================================

export const SpeakSegmentAction = defineAction({
  name: "SpeakSegment",
  description: "Read a radio bulletin or caller quote aloud using free browser Web Speech.",
  params: z.object({
    text: z.string().describe("Spoken script for the radio DJ or caller voice."),
    style: z
      .enum(["dj", "caller", "wire", "numbers"])
      .optional()
      .describe("Voice cadence preset."),
  }),
});

export const SpeakStudioVoiceAction = defineAction({
  name: "SpeakStudioVoice",
  description:
    "Generate and broadcast a lifelike studio DJ voice clip via Monid Fish Audio s3-pro routed through the car stereo FM filter.",
  params: z.object({
    text: z.string().describe("Concise studio broadcast line (up to 240 chars)."),
  }),
});

export const ApplyAudioCueAction = defineAction({
  name: "ApplyAudioCue",
  description: "Program the car stereo Web Audio synthesizer bed directly from OpenUI Lang.",
  params: z.object({
    vibe: z.enum([
      "wire-teletype",
      "midnight-synth",
      "ticker-pulse",
      "rain-highway",
      "numbers-chime",
    ]),
    bpm: z.number(),
    rootNote: z.string(),
    morseCallSign: z.string().optional(),
  }),
});

export const PlayMorseAction = defineAction({
  name: "PlayMorse",
  description: "Transmit the station callsign in real 740Hz CW International Morse code.",
  params: z.object({
    message: z.string().describe("Short alphanumeric callsign to key in CW Morse."),
  }),
});

export const TuneTopicAction = defineAction({
  name: "TuneTopic",
  description: "Spin the FM dial through static onto a live Pirate Frequency investigating a topic via Monid.",
  params: z.object({
    topic: z.string().describe("Search topic, subreddit (r/name), or URL to intercept."),
  }),
});

export const HopFrequencyAction = defineAction({
  name: "HopFrequency",
  description: "Sweep the physical FM tuning needle to another preset frequency.",
  params: z.object({
    frequency: z.number().describe("Target FM frequency in MHz between 87.5 and 108.0."),
    topic: z.string().optional().describe("Optional custom topic for pirate frequencies."),
  }),
});

export const OpenDispatchAction = defineAction({
  name: "OpenDispatch",
  description: "Open the verified live source URL in a new browser tab.",
  params: z.object({
    url: z.string().describe("Absolute http(s) source URL."),
  }),
});

// ============================================================================
// Internal Phosphor VFD Visual Components
// ============================================================================

function SparklineSvg({
  points,
  direction,
}: {
  points: number[];
  direction: "up" | "down" | "flat";
}) {
  const numericPoints = Array.isArray(points)
    ? points.map((p) => Number(p)).filter((n) => Number.isFinite(n))
    : [];
  const safePoints = numericPoints.length >= 2 ? numericPoints : [1, 1.01, 0.99, 1.02];
  const min = Math.min(...safePoints);
  const max = Math.max(...safePoints);
  const span = max - min || 1;
  const w = 132;
  const h = 34;
  const pad = 3;

  const coords = safePoints.map((val, i) => {
    const x = pad + (i / (safePoints.length - 1)) * (w - pad * 2);
    const y = h - pad - ((val - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const lastPoint = coords[coords.length - 1].split(",");
  const strokeColor =
    direction === "up"
      ? "var(--vfd-good)"
      : direction === "down"
        ? "var(--vfd-alert)"
        : "var(--vfd-accent)";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="vfd-sparkline" aria-hidden="true">
      <line
        x1="0"
        y1={h / 2}
        x2={w}
        y2={h / 2}
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeDasharray="2 3"
      />
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(" ")}
      />
      <circle cx={lastPoint[0]} cy={lastPoint[1]} r="2.6" fill={strokeColor} />
    </svg>
  );
}

function StationAudioCueView(props: {
  vibe: "wire-teletype" | "midnight-synth" | "ticker-pulse" | "rain-highway" | "numbers-chime";
  bpm: number;
  rootNote: string;
  morseCallSign: string;
  cueLabel: string;
}) {
  const triggerAction = useTriggerAction();
  const lastDispatchedRef = useRef<string>("");

  const vibe = props.vibe || "midnight-synth";
  const bpm = Math.max(58, Math.min(148, Number(props.bpm) || 90));
  const rootNote = props.rootNote || "A2";
  const morse = props.morseCallSign || "DEADAIR";

  useEffect(() => {
    const sig = `${vibe}|${bpm}|${rootNote}|${morse}`;
    if (lastDispatchedRef.current === sig) return;
    lastDispatchedRef.current = sig;
    dispatchRadioAction(triggerAction, "Program synth bed", "ApplyAudioCue", {
      vibe,
      bpm,
      rootNote,
      morseCallSign: morse,
    });
  }, [vibe, bpm, rootNote, morse, triggerAction]);

  return (
    <div className="vfd-synth-strip">
      <div className="vfd-synth-left">
        <AudioLines className="w-3.5 h-3.5 shrink-0" />
        <span className="vfd-synth-tag">OPENUI SYNTH BED</span>
        <span className="vfd-synth-desc">
          {props.cueLabel || `${vibe.toUpperCase()} · ${bpm} BPM · KEY ${rootNote}`}
        </span>
      </div>
      <div className="vfd-synth-right">
        <span className="vfd-synth-meta">
          {bpm} BPM · {rootNote}
        </span>
        <button
          type="button"
          className="vfd-keycap"
          onClick={() =>
            dispatchRadioAction(triggerAction, "Transmit CW Morse", "PlayMorse", {
              message: morse,
            })
          }
          title={`Key "${morse}" in real 740Hz CW Morse code`}
        >
          <Waves className="w-3 h-3" /> CW MORSE ({morse})
        </button>
      </div>
    </div>
  );
}

function CallInPollView({
  question,
  optionA,
  optionB,
  optionC,
  seedA,
  seedB,
  seedC,
}: {
  question: string;
  optionA: string;
  optionB: string;
  optionC?: string;
  seedA: number;
  seedB: number;
  seedC?: number;
}) {
  const [voted, setVoted] = useState<"A" | "B" | "C" | null>(null);
  const triggerAction = useTriggerAction();
  const isStreaming = useIsStreaming();

  const countA = Math.max(0, Math.round(seedA || 0)) + (voted === "A" ? 1 : 0);
  const countB = Math.max(0, Math.round(seedB || 0)) + (voted === "B" ? 1 : 0);
  const countC = optionC ? Math.max(0, Math.round(seedC || 0)) + (voted === "C" ? 1 : 0) : 0;
  const total = Math.max(1, countA + countB + countC);

  const rows: Array<{ key: "A" | "B" | "C"; label: string; count: number }> = [
    { key: "A", label: optionA, count: countA },
    { key: "B", label: optionB, count: countB },
  ];
  if (optionC) rows.push({ key: "C", label: optionC, count: countC });

  const handleVote = (key: "A" | "B" | "C", label: string) => {
    setVoted(key);
    dispatchRadioAction(triggerAction, `Caller poll vote: ${label}`, "SpeakSegment", {
      text: `Caller line ${key} lit up for: ${label}. Thanks for calling DeadAir FM.`,
      style: "dj",
    });
  };

  return (
    <div className="vfd-module vfd-poll">
      <div className="vfd-module-head">
        <span className="vfd-badge">
          <PhoneCall className="w-3 h-3" /> LISTENER CALL-IN POLL
        </span>
        <span className="vfd-meta">{voted ? "VOTE LOGGED" : `${total} CALLERS ON HOLD`}</span>
      </div>
      <div className="vfd-poll-q">{question}</div>
      <div className="vfd-poll-options">
        {rows.map((r) => {
          const pct = Math.round((r.count / total) * 100);
          const selected = voted === r.key;
          return (
            <button
              key={r.key}
              type="button"
              disabled={isStreaming}
              onClick={() => handleVote(r.key, r.label)}
              className={`vfd-poll-btn ${selected ? "is-selected" : ""}`}
            >
              <div className="vfd-poll-btn-top">
                <span className="vfd-poll-key">LINE {r.key}</span>
                <span className="vfd-poll-label">{r.label}</span>
                <span className="vfd-poll-pct">{pct}%</span>
              </div>
              <div className="vfd-poll-bar-track">
                <div className="vfd-poll-bar-fill" style={{ width: `${pct}%` }} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function OnAirBulletinView(props: {
  kicker: string;
  headline: string;
  body: string;
  sourceName: string;
  urgency: "calm" | "breaking" | "alert" | "cryptic";
  speakScript: string;
  sourceUrl?: string;
}) {
  const triggerAction = useTriggerAction();
  const urgencyClass =
    props.urgency === "alert"
      ? "is-alert"
      : props.urgency === "breaking"
        ? "is-breaking"
        : props.urgency === "cryptic"
          ? "is-cryptic"
          : "";

  return (
    <article className={`vfd-module vfd-bulletin ${urgencyClass}`}>
      <div className="vfd-module-head">
        <span className="vfd-badge">
          <Radio className="w-3 h-3" /> {props.kicker || "ON-AIR DISPATCH"}
        </span>
        <span className="vfd-meta">{props.sourceName || "LIVE WIRE"}</span>
      </div>
      <h3 className="vfd-headline">{props.headline}</h3>
      <p className="vfd-copy">{props.body}</p>
      <div className="vfd-action-row">
        <button
          type="button"
          className="vfd-keycap"
          onClick={() =>
            dispatchRadioAction(triggerAction, "Speak bulletin", "SpeakSegment", {
              text: props.speakScript || props.headline,
              style: "dj",
            })
          }
        >
          <Volume2 className="w-3.5 h-3.5" /> ON AIR VOICE
        </button>
        <button
          type="button"
          className="vfd-keycap is-studio"
          onClick={() =>
            dispatchRadioAction(triggerAction, "Speak studio voice", "SpeakStudioVoice", {
              text: props.speakScript || props.headline,
            })
          }
          title="Synthesize lifelike studio DJ MP3 via Monid Fish Audio s3-pro (~$0.002)"
        >
          <Sparkles className="w-3.5 h-3.5" /> STUDIO DJ · MONID
        </button>
        <button
          type="button"
          className="vfd-keycap"
          onClick={() =>
            dispatchRadioAction(triggerAction, "Investigate topic", "TuneTopic", {
              topic: props.headline,
            })
          }
        >
          <Compass className="w-3.5 h-3.5" /> TRACE PIRATE FREQ
        </button>
        {props.sourceUrl && /^https?:\/\//i.test(props.sourceUrl) && (
          <button
            type="button"
            className="vfd-keycap is-ghost"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Open source", "OpenDispatch", {
                url: props.sourceUrl,
              })
            }
          >
            <ExternalLink className="w-3.5 h-3.5" /> WIRE SRC
          </button>
        )}
      </div>
    </article>
  );
}

function CallerLineView(props: {
  lineId: string;
  callerHandle: string;
  meta: string;
  quote: string;
  metricLabel: string;
  heat: "low" | "warm" | "hot";
  speakScript: string;
  followupTopic?: string;
  sourceUrl?: string;
}) {
  const triggerAction = useTriggerAction();
  return (
    <div className={`vfd-module vfd-caller heat-${props.heat || "warm"}`}>
      <div className="vfd-module-head">
        <span className="vfd-badge">
          <span className="vfd-led-dot" /> {props.lineId || "LINE 01"} · {props.callerHandle}
        </span>
        <span className="vfd-meta">{props.meta}</span>
      </div>
      <blockquote className="vfd-quote">&ldquo;{props.quote}&rdquo;</blockquote>
      <div className="vfd-caller-foot">
        <span className="vfd-metric-chip">{props.metricLabel}</span>
        <div className="vfd-action-row">
          <button
            type="button"
            className="vfd-keycap"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Put caller on air", "SpeakSegment", {
                text: props.speakScript || props.quote,
                style: "caller",
              })
            }
          >
            <Volume2 className="w-3 h-3" /> PUT ON AIR
          </button>
          <button
            type="button"
            className="vfd-keycap is-studio"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Put studio caller on air", "SpeakStudioVoice", {
                text: props.speakScript || props.quote,
              })
            }
            title="Monid Fish Audio s3-pro studio caller voice (~$0.002)"
          >
            <Sparkles className="w-3 h-3" /> STUDIO
          </button>
          {props.followupTopic && (
            <button
              type="button"
              className="vfd-keycap"
              onClick={() =>
                dispatchRadioAction(triggerAction, "Trace caller topic", "TuneTopic", {
                  topic: props.followupTopic,
                })
              }
            >
              <Zap className="w-3 h-3" /> TRACE
            </button>
          )}
          {props.sourceUrl && /^https?:\/\//i.test(props.sourceUrl) && (
            <button
              type="button"
              className="vfd-keycap is-ghost"
              onClick={() =>
                dispatchRadioAction(triggerAction, "Open caller source", "OpenDispatch", {
                  url: props.sourceUrl,
                })
              }
            >
              <ExternalLink className="w-3 h-3" /> SRC
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TickerReadingView(props: {
  symbol: string;
  price: string;
  changeLabel: string;
  direction: "up" | "down" | "flat";
  sparkPoints: number[];
}) {
  const triggerAction = useTriggerAction();
  const dir = props.direction || "flat";
  return (
    <button
      type="button"
      className={`vfd-ticker-cell dir-${dir}`}
      onClick={() =>
        dispatchRadioAction(triggerAction, `Tune ${props.symbol} news`, "TuneTopic", {
          topic: `${props.symbol} crypto market news today`,
        })
      }
      title={`Click to intercept live pirate wire on ${props.symbol}`}
    >
      <div className="vfd-ticker-top">
        <span className="vfd-ticker-sym">{props.symbol}</span>
        <span className={`vfd-ticker-delta dir-${dir}`}>
          {dir === "up" ? (
            <TrendingUp className="w-3 h-3" />
          ) : dir === "down" ? (
            <TrendingDown className="w-3 h-3" />
          ) : (
            <Minus className="w-3 h-3" />
          )}
          {props.changeLabel}
        </span>
      </div>
      <div className="vfd-ticker-price">{props.price}</div>
      <SparklineSvg points={props.sparkPoints} direction={dir} />
    </button>
  );
}

function PirateDispatchView(props: {
  codeGroup: string;
  headline: string;
  intel: string;
  retuneLabel: string;
  retuneTopic: string;
  sourceUrl?: string;
}) {
  const triggerAction = useTriggerAction();
  return (
    <div className="vfd-module vfd-pirate">
      <div className="vfd-module-head">
        <span className="vfd-badge is-pirate">
          <Zap className="w-3 h-3" /> {props.codeGroup || "SHORTWAVE INTERCEPT"}
        </span>
        <span className="vfd-meta">UNLICENSED CARRIER</span>
      </div>
      <h4 className="vfd-headline">{props.headline}</h4>
      <p className="vfd-copy">{props.intel}</p>
      <div className="vfd-action-row">
        <button
          type="button"
          className="vfd-keycap is-primary"
          onClick={() =>
            dispatchRadioAction(triggerAction, "Retune pirate carrier", "TuneTopic", {
              topic: props.retuneTopic || props.headline,
            })
          }
        >
          <Radio className="w-3.5 h-3.5" /> {props.retuneLabel || "RETUNE TO SIGNAL"}
        </button>
        {props.sourceUrl && /^https?:\/\//i.test(props.sourceUrl) && (
          <button
            type="button"
            className="vfd-keycap is-ghost"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Open intercept source", "OpenDispatch", {
                url: props.sourceUrl,
              })
            }
          >
            <ExternalLink className="w-3.5 h-3.5" /> SOURCE
          </button>
        )}
      </div>
    </div>
  );
}

function DialJumpView(props: { frequency: number; label: string; topic?: string }) {
  const triggerAction = useTriggerAction();
  return (
    <button
      type="button"
      className="vfd-jump-chip"
      onClick={() =>
        dispatchRadioAction(triggerAction, `Hop to ${props.frequency} FM`, "HopFrequency", {
          frequency: props.frequency,
          topic: props.topic,
        })
      }
    >
      <span className="vfd-jump-freq">{Number(props.frequency || 94.7).toFixed(1)}</span>
      <span>{props.label}</span>
    </button>
  );
}

function BroadcastDeckView({
  callSign,
  frequency,
  showTitle,
  djTagline,
  signalQuality,
  moodLabel,
  renderedChildren,
}: {
  callSign: string;
  frequency: string;
  showTitle: string;
  djTagline: string;
  signalQuality: number;
  moodLabel: string;
  renderedChildren: React.ReactNode;
}) {
  const triggerAction = useTriggerAction();
  const isStreaming = useIsStreaming();
  const q = Math.max(10, Math.min(100, Number(signalQuality) || 96));

  return (
    <section className="vfd-deck">
      <header className="vfd-deck-header">
        <div className="vfd-deck-id">
          <span className="vfd-callsign">{callSign || "DEADAIR"}</span>
          <span className="vfd-freq-pill">{frequency || "94.7 MHz"}</span>
          <span className="vfd-mood-pill">{moodLabel || "RDS STEREO"}</span>
        </div>
        <div className="vfd-deck-controls">
          <span className="vfd-lock-readout">
            LOCK {q}% {isStreaming ? "· RX STREAM" : "· STEREO"}
          </span>
          <button
            type="button"
            className="vfd-keycap"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Speak DJ intro", "SpeakSegment", {
                text: `${callSign || "DeadAir FM"}, ${frequency || ""}. ${djTagline || showTitle}`,
                style: "dj",
              })
            }
          >
            <Volume2 className="w-3.5 h-3.5" /> DJ INTRO
          </button>
          <button
            type="button"
            className="vfd-keycap is-primary"
            onClick={() =>
              dispatchRadioAction(triggerAction, "Speak studio DJ intro", "SpeakStudioVoice", {
                text: `${callSign || "DeadAir FM"}, ${frequency || ""}. ${djTagline || showTitle}`,
              })
            }
            title="Play lifelike Monid Fish Audio s3-pro DJ intro through the car stereo FM filter"
          >
            <Sparkles className="w-3.5 h-3.5" /> STUDIO DJ · MONID
          </button>
        </div>
      </header>

      <div className="vfd-show-banner">
        <h2 className="vfd-show-title">{showTitle}</h2>
        <p className="vfd-show-tagline">{djTagline}</p>
      </div>

      <div className="vfd-deck-stack">{renderedChildren}</div>
    </section>
  );
}

// ============================================================================
// OpenUI Component Definitions (100% Custom Hardware VFD Vocabulary)
// ============================================================================

export const StationAudioCue = defineComponent({
  name: "StationAudioCue",
  description:
    "Programs the car stereo's live Web Audio soundtrack synthesizer and CW Morse code beacon directly from OpenUI Lang. Always emit one StationAudioCue as the first child of BroadcastDeck.",
  props: z.object({
    vibe: z
      .enum([
        "wire-teletype",
        "midnight-synth",
        "ticker-pulse",
        "rain-highway",
        "numbers-chime",
      ])
      .describe("Live Web Audio synth bed style matching the station mood."),
    bpm: z.number().describe("Sequencer tempo between 64 and 136 BPM."),
    rootNote: z.string().describe("Musical root note e.g. 'A2', 'D3', 'C3', 'F2', 'G2'."),
    morseCallSign: z
      .string()
      .describe("Short 4-7 character alphanumeric beacon to key in CW Morse code e.g. 'WIRE', 'KTAP', 'UVB76'."),
    cueLabel: z
      .string()
      .describe("Short VFD synth telemetry label e.g. 'NEWSROOM TELETYPE BED · 108 BPM'."),
  }),
  component: ({ props }) => <StationAudioCueView {...props} />,
});

export const OnAirBulletin = defineComponent({
  name: "OnAirBulletin",
  description:
    "Primary on-air radio dispatch or headline story rendered on the VFD dash display. Includes free voice, Monid Studio DJ voice, and source wire link.",
  props: z.object({
    kicker: z.string().describe("Short uppercase wire tag like 'LEAD WIRE', 'BREAKING', 'PAPER DROP'."),
    headline: z.string().describe("Crisp broadcast headline (max 14 words)."),
    body: z.string().describe("2 punchy sentences summarizing the real Monid signal in the active radio persona."),
    sourceName: z.string().describe("Real publisher, domain, or feed name from the live signal."),
    urgency: z
      .enum(["calm", "breaking", "alert", "cryptic"])
      .describe("Visual annunciator state: calm, breaking, alert, or cryptic."),
    speakScript: z
      .string()
      .describe("1-2 natural spoken sentences (max 180 chars) for the DJ voice synthesizer to read aloud."),
    sourceUrl: z.string().optional().describe("Exact real http(s) URL from the Monid signal if available."),
  }),
  component: ({ props }) => <OnAirBulletinView {...props} />,
});

export const CallerLine = defineComponent({
  name: "CallerLine",
  description:
    "A live 2:00 AM caller / social intercept line from Reddit, X, or TikTok with ON AIR voice playback and follow-up carrier trace.",
  props: z.object({
    lineId: z.string().describe("Switchboard line label like 'LINE 01', 'LINE 02', 'LINE 03'."),
    callerHandle: z.string().describe("Real handle or author name from the Monid signal (e.g. '@username' or 'u/name')."),
    meta: z.string().describe("Subreddit, network, or short context label."),
    quote: z.string().describe("Real post title or verbatim excerpt from the live Monid feed."),
    metricLabel: z.string().describe("Real engagement readout e.g. '4.2K UPVOTES · 318 REPLIES'."),
    heat: z.enum(["low", "warm", "hot"]).describe("Caller switchboard intensity: low, warm, or hot."),
    speakScript: z.string().describe("Short spoken caller-on-air readout (max 180 chars)."),
    followupTopic: z.string().optional().describe("Optional short topic string to trace on a pirate frequency."),
    sourceUrl: z.string().optional().describe("Exact real http(s) URL from the Monid signal."),
  }),
  component: ({ props }) => <CallerLineView {...props} />,
});

export const TickerReading = defineComponent({
  name: "TickerReading",
  description: "Single live asset/signal reading with price, 48h change, and glowing oscilloscope sparkline.",
  props: z.object({
    symbol: z.string().describe("Uppercase asset symbol e.g. 'BTC', 'ETH', 'SOL'."),
    price: z.string().describe("Formatted real price e.g. '$94,210.50'."),
    changeLabel: z.string().describe("Formatted percentage delta e.g. '+2.41%' or '-1.12%'."),
    direction: z.enum(["up", "down", "flat"]).describe("Price direction: up, down, or flat."),
    sparkPoints: z
      .array(z.number())
      .describe("Array of 4-10 numeric historical price points from DefiLlama for the SVG sparkline."),
  }),
  component: ({ props }) => <TickerReadingView {...props} />,
});

export const TickerTape = defineComponent({
  name: "TickerTape",
  description: "Phosphor multi-asset live market tape grid holding 3-6 TickerReading items.",
  props: z.object({
    title: z.string().describe("Tape panel heading e.g. 'LIVE DEFILLAMA TAPE · 4H OSCILLOSCOPE'."),
    readings: z.array(TickerReading.ref).describe("List of TickerReading components."),
  }),
  component: ({ props, renderNode }) => (
    <div className="vfd-module vfd-ticker-tape">
      <div className="vfd-module-head">
        <span className="vfd-badge">
          <Activity className="w-3 h-3" /> {props.title || "LIVE MARKET TAPE"}
        </span>
        <span className="vfd-meta">CLICK ANY TICKER TO TRACE NEWS</span>
      </div>
      <div className="vfd-ticker-grid">{renderNode(props.readings)}</div>
    </div>
  ),
});

export const SignalBar = defineComponent({
  name: "SignalBar",
  description: "One segmented VFD LED meter row inside a SignalAnalyzer.",
  props: z.object({
    label: z.string().describe("Short uppercase metric label (max 24 chars)."),
    value: z.number().describe("Meter fill from 0 to 100."),
    readout: z.string().describe("Right-side formatted value e.g. '88 dB', '94%', '4.2K'."),
    level: z.enum(["nominal", "hot", "peak"]).describe("LED color zone: nominal, hot, or peak."),
  }),
  component: ({ props }) => {
    const clamped = Math.max(0, Math.min(100, Number(props.value) || 0));
    const totalSegs = 18;
    const litSegs = Math.round((clamped / 100) * totalSegs);
    return (
      <div className="vfd-bar-row">
        <span className="vfd-bar-label">{props.label}</span>
        <div className="vfd-led-strip" aria-label={`${props.label}: ${props.readout}`}>
          {Array.from({ length: totalSegs }).map((_, idx) => {
            const isLit = idx < litSegs;
            const zone = idx >= 15 ? "peak" : idx >= 11 ? "hot" : props.level || "nominal";
            return (
              <span
                key={idx}
                className={`vfd-led-seg ${isLit ? `is-lit zone-${zone}` : ""}`}
              />
            );
          })}
        </div>
        <span className="vfd-bar-val">{props.readout}</span>
      </div>
    );
  },
});

export const SignalAnalyzer = defineComponent({
  name: "SignalAnalyzer",
  description: "1990s Pioneer-style segmented VFD bar-graph meter bay comparing 2-5 live signal intensities.",
  props: z.object({
    title: z.string().describe("Analyzer panel title e.g. 'BAND HEAT ANALYZER' or 'SIGNAL MOMENTUM'."),
    bars: z.array(SignalBar.ref).describe("List of 2-5 SignalBar rows."),
  }),
  component: ({ props, renderNode }) => (
    <div className="vfd-module vfd-analyzer">
      <div className="vfd-module-head">
        <span className="vfd-badge">
          <Activity className="w-3 h-3" /> {props.title || "SPECTRUM METER"}
        </span>
        <span className="vfd-meta">PEAK HOLD</span>
      </div>
      <div className="vfd-analyzer-rows">{renderNode(props.bars)}</div>
    </div>
  ),
});

export const CallInPoll = defineComponent({
  name: "CallInPoll",
  description: "Interactive listener call-in poll right inside the car stereo display.",
  props: z.object({
    question: z.string().describe("Debate question inspired by the live broadcast signals."),
    optionA: z.string().describe("First call-in choice."),
    optionB: z.string().describe("Second call-in choice."),
    seedA: z.number().describe("Starting listener count for option A (integer 10-400)."),
    seedB: z.number().describe("Starting listener count for option B (integer 10-400)."),
    optionC: z.string().optional().describe("Optional third call-in choice."),
    seedC: z.number().optional().describe("Optional starting count for option C."),
  }),
  component: ({ props }) => <CallInPollView {...props} />,
});

export const PirateDispatch = defineComponent({
  name: "PirateDispatch",
  description: "Deep-dive or shortwave numbers-station intercept card that retunes the dial onto a deeper investigation.",
  props: z.object({
    codeGroup: z.string().describe("Shortwave code tag e.g. 'FREQ-774 // INTERCEPT' or 'DEEP SIGNAL'."),
    headline: z.string().describe("Intriguing shortwave lead headline."),
    intel: z.string().describe("2 concise sentences explaining the underlying signal or cross-thread connection."),
    retuneLabel: z.string().describe("Action button text e.g. 'INTERCEPT FULL THREAD'."),
    retuneTopic: z.string().describe("Specific topic query passed to Monid when the user presses retune."),
    sourceUrl: z.string().optional().describe("Optional source URL."),
  }),
  component: ({ props }) => <PirateDispatchView {...props} />,
});

export const DialJump = defineComponent({
  name: "DialJump",
  description: "Clickable frequency-hop chip inside DialJumpStrip.",
  props: z.object({
    frequency: z.number().describe("Target FM frequency e.g. 88.5, 91.3, 94.7, 98.1, 101.9, 105.5, or a pirate freq like 103.5."),
    label: z.string().describe("Short chip label e.g. '94.7 MARKETS' or '103.5 AI AGENTS'."),
    topic: z.string().optional().describe("Optional custom topic if hopping to a pirate frequency."),
  }),
  component: ({ props }) => <DialJumpView {...props} />,
});

export const DialJumpStrip = defineComponent({
  name: "DialJumpStrip",
  description: "Bottom row of 3-4 one-tap FM frequency hops related to the current broadcast.",
  props: z.object({
    title: z.string().describe("Strip heading e.g. 'SCAN ADJACENT FREQUENCIES'."),
    jumps: z.array(DialJump.ref).describe("3-4 DialJump chips."),
  }),
  component: ({ props, renderNode }) => (
    <div className="vfd-jump-strip">
      <div className="vfd-jump-title">{props.title || "ADJACENT FREQUENCIES"}</div>
      <div className="vfd-jump-row">{renderNode(props.jumps)}</div>
    </div>
  ),
});

export const BroadcastDeck = defineComponent({
  name: "BroadcastDeck",
  description:
    "Root container for every DeadAir FM headunit screen. Holds the RDS station banner and the broadcast modules below it.",
  props: z.object({
    callSign: z.string().describe("Station call sign e.g. 'WIRE-FM', 'KTAP-FM', 'KLAT-FM', 'PIR8-FM'."),
    frequency: z.string().describe("Formatted frequency e.g. '94.7 MHz'."),
    showTitle: z.string().describe("Late-night show title e.g. 'THE 2AM MARKET TAPE'."),
    djTagline: z.string().describe("One-line spoken opening intro from the DJ/anchor."),
    signalQuality: z.number().describe("Signal lock percentage 70 to 100."),
    moodLabel: z.string().describe("Active EQ + Persona mood readout e.g. 'DEADPAN WIRE · BASS +3dB'."),
    children: z
      .array(
        z.union([
          StationAudioCue.ref,
          OnAirBulletin.ref,
          CallerLine.ref,
          TickerTape.ref,
          SignalAnalyzer.ref,
          CallInPoll.ref,
          PirateDispatch.ref,
          DialJumpStrip.ref,
        ])
      )
      .describe("Ordered list starting with StationAudioCue followed by 3-5 broadcast modules."),
  }),
  component: ({ props, renderNode }) => (
    <BroadcastDeckView
      callSign={props.callSign}
      frequency={props.frequency}
      showTitle={props.showTitle}
      djTagline={props.djTagline}
      signalQuality={props.signalQuality}
      moodLabel={props.moodLabel}
      renderedChildren={renderNode(props.children)}
    />
  ),
});

export const radioLibrary = createLibrary({
  id: "deadair-fm",
  root: "BroadcastDeck",
  components: [
    BroadcastDeck,
    StationAudioCue,
    OnAirBulletin,
    CallerLine,
    TickerTape,
    TickerReading,
    SignalAnalyzer,
    SignalBar,
    CallInPoll,
    PirateDispatch,
    DialJumpStrip,
    DialJump,
  ],
  actions: [
    SpeakSegmentAction,
    SpeakStudioVoiceAction,
    ApplyAudioCueAction,
    PlayMorseAction,
    TuneTopicAction,
    HopFrequencyAction,
    OpenDispatchAction,
  ],
  componentGroups: [
    {
      name: "Root Frame",
      components: ["BroadcastDeck"],
      notes: ["Always start with root = BroadcastDeck(...) as the first statement."],
    },
    {
      name: "Hardware Audio Controller",
      components: ["StationAudioCue"],
      notes: ["Always place one StationAudioCue first in children so OpenUI Lang drives the live Web Audio synth and CW Morse beacon."],
    },
    {
      name: "Broadcast Modules",
      components: [
        "OnAirBulletin",
        "CallerLine",
        "TickerTape",
        "SignalAnalyzer",
        "CallInPoll",
        "PirateDispatch",
        "DialJumpStrip",
      ],
    },
    {
      name: "Child Items",
      components: ["TickerReading", "SignalBar", "DialJump"],
    },
  ],
});

export const library = radioLibrary;
export default radioLibrary;
