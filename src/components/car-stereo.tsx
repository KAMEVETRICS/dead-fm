"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Renderer,
  buildMessage,
  type LibraryActionEvent,
  type OpenUIError,
} from "@openuidev/react-lang";
import {
  Menu,
  Search,
  MoreVertical,
  Sun,
  Moon,
  Rewind,
  FastForward,
  Play,
  Pause,
  Radio,
  RefreshCw,
  Disc3,
  Square,
  SlidersHorizontal,
  Sparkles,
  AlertTriangle,
  Circle,
  CloudRain,
  ShieldAlert,
  LockOpen,
  Antenna,
  Headphones,
  X,
} from "lucide-react";
import {
  ALL_STATIONS,
  DX_STATIONS,
  FM_MAX,
  FM_MIN,
  FM_STEP,
  PERSONA_META,
  STATIONS,
  clampFrequency,
  computeSignalLock,
  formatFrequency,
  pickPirateFrequency,
  type BroadcastPersona,
  type EqSettings,
  type SoundtrackVibe,
  type StationDef,
} from "@/lib/bandplan";
import { FmAudioEngine } from "@/lib/fm-audio";
import type { SignalReceipt } from "@/lib/monid-radio";
import { radioLibrary } from "@/lib/radio-library";
import {
  deleteTapeFromRack,
  getServerTapesSnapshot,
  getTapesSnapshot,
  saveTapeToRack,
  subscribeTapes,
  type RecordedTape,
} from "@/lib/tape-rack";
import { RotaryKnob } from "./rotary-knob";
import { VfdSpectrum } from "./vfd-spectrum";
import { CassetteDeck } from "./cassette-deck";

type ColorMode = "dark" | "light";

const QUICK_CALLINS = [
  "OpenUI generative interfaces",
  "r/Showerthoughts",
  "NASA space telescope news",
  "https://news.ycombinator.com",
];

// Precompute vertical ruler ticks every 0.4 MHz across 87.6 – 108.0 MHz
const RULER_TICKS: Array<{ freq: number; kind: "major" | "mid" | "minor" }> = [];
for (let tenth = 876; tenth <= 1080; tenth += 4) {
  const f = tenth / 10;
  const isInteger = tenth % 10 === 0;
  const isEvenInt = tenth % 20 === 0;
  RULER_TICKS.push({
    freq: f,
    kind: isEvenInt ? "major" : isInteger ? "mid" : "minor",
  });
}

interface CachedBroadcast {
  openuiProgram: string;
  receipts: SignalReceipt[];
  callSign: string;
  stationLabel: string;
  modelName: string;
  latencyMs: number;
}

export function CarStereo() {
  const [colorMode, setColorMode] = useState<ColorMode>("dark");
  const [frequency, setFrequency] = useState<number>(STATIONS[0].frequency); // 88.5 WIRE-FM
  const [pirateFreq, setPirateFreq] = useState<number | null>(null);
  const [pirateTopic, setPirateTopic] = useState<string | null>(null);
  const [persona, setPersona] = useState<BroadcastPersona>(STATIONS[0].defaultPersona);
  const [eq, setEq] = useState<EqSettings>({ bass: 0, mid: 0, treble: 0 });
  const [appliedEq, setAppliedEq] = useState<EqSettings>({ bass: 0, mid: 0, treble: 0 });

  // Hardware switches
  const [dxMode, setDxMode] = useState(false);
  const [loudness, setLoudness] = useState(false);
  const [driveMode, setDriveMode] = useState(false);
  const [autoDj, setAutoDj] = useState(false);
  const [faceplateDetached, setFaceplateDetached] = useState(false);
  const [inTunnel, setInTunnel] = useState(false);

  // Audio state
  const audioRef = useRef<FmAudioEngine | null>(null);
  const [audioPowered, setAudioPowered] = useState(false);
  const [volumePct, setVolumePct] = useState(60);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [studioVoiceBusy, setStudioVoiceBusy] = useState(false);

  // Broadcast stream state
  const [openuiProgram, setOpenuiProgram] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusStage, setStatusStage] = useState<"IDLE" | "LOCKING_MONID" | "ON_AIR" | "DEAD_AIR">(
    "IDLE"
  );
  const [statusMessage, setStatusMessage] = useState("Locking 88.5 MHz WIRE-FM via Monid...");
  const [activeCallSign, setActiveCallSign] = useState(STATIONS[0].callSign);
  const [activeShowLabel, setActiveShowLabel] = useState(STATIONS[0].rdsName);
  const [wirePreviewLines, setWirePreviewLines] = useState<string[]>([]);
  const [receipts, setReceipts] = useState<SignalReceipt[]>([]);
  const [sessionReceipts, setSessionReceipts] = useState<SignalReceipt[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [modelName, setModelName] = useState("google/gemini-4-hydrogen-free");
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [parseErrors, setParseErrors] = useState<OpenUIError[]>([]);
  const [justRecorded, setJustRecorded] = useState(false);

  // Recorded C-90 Tape Rack (SSR-safe via useSyncExternalStore)
  const recordedTapes = useSyncExternalStore(
    subscribeTapes,
    getTapesSnapshot,
    getServerTapesSnapshot
  );

  // Drawers & Search bar
  const [cassetteOpen, setCassetteOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [seeking, setSeeking] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const dialDebounceRef = useRef<number | null>(null);
  const seekTimerRef = useRef<number | null>(null);
  const cacheRef = useRef<Map<string, CachedBroadcast>>(new Map());
  const bootedRef = useRef(false);
  const autoDjRef = useRef(autoDj);

  useEffect(() => {
    autoDjRef.current = autoDj;
  }, [autoDj]);

  const lockState = useMemo(
    () => computeSignalLock(frequency, pirateFreq, dxMode),
    [frequency, pirateFreq, dxMode]
  );

  const eqDirty =
    eq.bass !== appliedEq.bass || eq.mid !== appliedEq.mid || eq.treble !== appliedEq.treble;

  useEffect(() => {
    const engine = new FmAudioEngine();
    audioRef.current = engine;
    const unsubSpeak = engine.onSpeakingChange((val) => setIsSpeaking(val));
    const unsubTunnel = engine.onTunnelChange((val) => setInTunnel(val));
    return () => {
      unsubSpeak();
      unsubTunnel();
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setTuningSignal(
      lockState.signalStrength,
      lockState.inHeterodyneZone,
      frequency
    );
  }, [lockState.signalStrength, lockState.inHeterodyneZone, frequency]);

  const togglePower = useCallback(async () => {
    const engine = audioRef.current;
    if (!engine) return;
    const next = await engine.setPower(!audioPowered);
    setAudioPowered(next);
    if (next) {
      engine.setVolume(volumePct / 100);
      engine.setEq(eq);
      engine.setLoudness(loudness);
      engine.setDriveMode(driveMode);
      engine.setTuningSignal(lockState.signalStrength, lockState.inHeterodyneZone, frequency);
    }
  }, [audioPowered, volumePct, eq, loudness, driveMode, lockState, frequency]);

  const handleVolumeChange = useCallback(
    (nextPct: number) => {
      setVolumePct(nextPct);
      audioRef.current?.setVolume(nextPct / 100);
      if (!audioPowered && nextPct > 0) {
        void audioRef.current?.setPower(true).then((ok) => setAudioPowered(ok));
      }
    },
    [audioPowered]
  );

  const handleEqChange = useCallback((band: keyof EqSettings, val: number) => {
    setEq((prev) => {
      const next = { ...prev, [band]: val };
      audioRef.current?.setEq(next);
      audioRef.current?.playDetentTick();
      return next;
    });
  }, []);

  const toggleLoudness = useCallback(() => {
    setLoudness((prev) => {
      const next = !prev;
      audioRef.current?.playPresetClick();
      audioRef.current?.setLoudness(next);
      return next;
    });
  }, []);

  const toggleDriveMode = useCallback(() => {
    setDriveMode((prev) => {
      const next = !prev;
      audioRef.current?.playPresetClick();
      audioRef.current?.setDriveMode(next);
      if (next && !audioPowered) {
        void audioRef.current?.setPower(true).then((ok) => {
          setAudioPowered(ok);
          audioRef.current?.setDriveMode(true);
        });
      }
      return next;
    });
  }, [audioPowered]);

  const toggleDxMode = useCallback(() => {
    setDxMode((prev) => {
      const next = !prev;
      audioRef.current?.playPresetClick();
      setStatusMessage(
        next
          ? "DX Skip enabled — 6 long-distance shortwave carriers unlocked"
          : "Local band — 6 licensed FM presets"
      );
      return next;
    });
  }, []);

  const toggleFaceplate = useCallback(() => {
    setFaceplateDetached((prev) => {
      const detaching = !prev;
      audioRef.current?.playFaceplateLatch(!detaching);
      if (detaching) {
        audioRef.current?.stopSpeech();
        if (audioPowered) {
          void audioRef.current?.setPower(false).then((ok) => setAudioPowered(ok));
        }
      }
      return detaching;
    });
  }, [audioPowered]);

  const tuneBroadcast = useCallback(
    async (opts: {
      freq: number;
      station?: StationDef | null;
      customTopic?: string | null;
      personaOverride?: BroadcastPersona;
      eqOverride?: EqSettings;
      forceRefresh?: boolean;
      discoveredOverride?: {
        provider: string;
        endpoint: string;
        body?: Record<string, unknown>;
        queryParams?: Record<string, unknown>;
        pathParams?: Record<string, unknown>;
      };
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const targetPersona = opts.personaOverride ?? persona;
      const targetEq = opts.eqOverride ?? eq;
      const station =
        opts.station !== undefined
          ? opts.station
          : ALL_STATIONS.find((s) => Math.abs(s.frequency - opts.freq) <= 0.25) ?? null;

      const cacheKey = opts.discoveredOverride
        ? null
        : JSON.stringify({
            f: formatFrequency(opts.freq),
            s: station?.id ?? "pirate",
            t: opts.customTopic ?? "",
            p: targetPersona,
            eq: targetEq,
          });

      setAppliedEq(targetEq);
      setErrorBanner(null);
      setParseErrors([]);
      setWirePreviewLines([]);

      if (cacheKey && !opts.forceRefresh) {
        const hit = cacheRef.current.get(cacheKey);
        if (hit) {
          setActiveCallSign(hit.callSign);
          setActiveShowLabel(hit.stationLabel);
          setOpenuiProgram(hit.openuiProgram);
          setReceipts(hit.receipts);
          setModelName(hit.modelName);
          setLastLatencyMs(hit.latencyMs);
          setStatusStage("ON_AIR");
          setStatusMessage(`${hit.callSign} · Cached tape (${hit.receipts.length} Monid receipts)`);
          setIsStreaming(false);
          audioRef.current?.playRdsLockChime();
          return;
        }
      }

      setIsStreaming(true);
      setOpenuiProgram("");
      setReceipts([]);
      setStatusStage("LOCKING_MONID");
      setActiveCallSign(
        opts.discoveredOverride
          ? "SCAN-FM"
          : opts.customTopic
            ? "PIR8-FM"
            : station?.callSign ?? "PIR8-FM"
      );
      setActiveShowLabel(
        opts.discoveredOverride
          ? `${opts.discoveredOverride.provider}${opts.discoveredOverride.endpoint}`
          : opts.customTopic
            ? `Pirate · ${opts.customTopic}`
            : station?.rdsName ?? "Pirate Carrier"
      );
      setStatusMessage(
        opts.customTopic
          ? `Scanning ${formatFrequency(opts.freq)} MHz for "${opts.customTopic}" via Monid...`
          : `Locking ${station?.callSign ?? "carrier"} via ${station?.monidBadge ?? "Monid"}...`
      );
      audioRef.current?.playStaticBurst(240);

      let accProgram = "";
      const runReceipts: SignalReceipt[] = [];
      let finalCallSign = station?.callSign ?? "PIR8-FM";
      let finalShowLabel = station?.rdsName ?? "Pirate Carrier";
      let finalModel = modelName;
      let finalLatency = 0;
      let latestPreviewHead = "";

      try {
        const res = await fetch("/api/broadcast", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            frequency: opts.freq,
            stationId: opts.customTopic ? null : station?.id ?? null,
            customTopic: opts.customTopic ?? null,
            persona: targetPersona,
            eq: targetEq,
            forceRefresh: Boolean(opts.forceRefresh),
            discoveredOverride: opts.discoveredOverride,
          }),
        });

        if (!res.ok || !res.body) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `Broadcast failed (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";

          for (const block of blocks) {
            let eventName = "message";
            const dataLines: string[] = [];
            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
            }
            if (dataLines.length === 0) continue;

            let payload: Record<string, unknown>;
            try {
              payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (eventName === "wire_preview") {
              const lines = Array.isArray(payload.lines) ? payload.lines.map(String) : [];
              setWirePreviewLines(lines);
              latestPreviewHead = lines[0] ?? "";
              if (typeof payload.callSign === "string") {
                finalCallSign = payload.callSign;
                setActiveCallSign(payload.callSign);
              }
              if (typeof payload.stationLabel === "string") {
                finalShowLabel = payload.stationLabel;
                setActiveShowLabel(payload.stationLabel);
              }
              audioRef.current?.playRdsLockChime();
            } else if (eventName === "status") {
              const stage = String(payload.stage ?? "ON_AIR");
              setStatusStage(stage === "LOCKING_MONID" ? "LOCKING_MONID" : "ON_AIR");
              if (typeof payload.message === "string") setStatusMessage(payload.message);
              if (typeof payload.callSign === "string") {
                finalCallSign = payload.callSign;
                setActiveCallSign(payload.callSign);
              }
              if (typeof payload.stationLabel === "string") {
                finalShowLabel = payload.stationLabel;
                setActiveShowLabel(payload.stationLabel);
              }
            } else if (eventName === "receipt") {
              const rec = payload as unknown as SignalReceipt;
              runReceipts.push(rec);
              setReceipts([...runReceipts]);
              setSessionReceipts((prev) => [rec, ...prev].slice(0, 40));
            } else if (eventName === "delta") {
              const chunk = String(payload.text ?? "");
              if (chunk) {
                accProgram += chunk;
                setOpenuiProgram(accProgram);
              }
            } else if (eventName === "done") {
              finalModel = String(payload.model ?? finalModel);
              finalLatency = Number(payload.totalLatencyMs ?? 0);
              setModelName(finalModel);
              setLastLatencyMs(finalLatency);
              setStatusStage("ON_AIR");
              setStatusMessage(
                `${finalCallSign} · ${runReceipts.length} live Monid signal${runReceipts.length === 1 ? "" : "s"} · ${(finalLatency / 1000).toFixed(1)}s`
              );
              if (autoDjRef.current && audioRef.current?.isPowered()) {
                audioRef.current.speak(
                  `You are tuned to ${finalCallSign}, ${formatFrequency(opts.freq)} megahertz. ${latestPreviewHead || finalShowLabel}`,
                  targetPersona,
                  "dj"
                );
              }
            } else if (eventName === "error") {
              setErrorBanner(String(payload.message ?? "Broadcast stream interrupted."));
              setStatusStage("DEAD_AIR");
            }
          }
        }

        if (cacheKey && accProgram.trim().length > 20) {
          cacheRef.current.set(cacheKey, {
            openuiProgram: accProgram,
            receipts: runReceipts,
            callSign: finalCallSign,
            stationLabel: finalShowLabel,
            modelName: finalModel,
            latencyMs: finalLatency,
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setErrorBanner(err instanceof Error ? err.message : "Signal lost.");
        setStatusStage("DEAD_AIR");
      } finally {
        if (abortRef.current === controller) {
          setIsStreaming(false);
        }
      }
    },
    [persona, eq, modelName]
  );

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void tuneBroadcast({
      freq: STATIONS[0].frequency,
      station: STATIONS[0],
      personaOverride: STATIONS[0].defaultPersona,
    });
  }, [tuneBroadcast]);

  const selectStation = useCallback(
    (st: StationDef) => {
      if (seekTimerRef.current) {
        window.clearInterval(seekTimerRef.current);
        seekTimerRef.current = null;
        setSeeking(false);
      }
      if (dialDebounceRef.current) {
        window.clearTimeout(dialDebounceRef.current);
      }
      audioRef.current?.playPresetClick();
      audioRef.current?.stopSpeech();
      if (st.isDx && !dxMode) setDxMode(true);
      setPirateFreq(null);
      setPirateTopic(null);
      setFrequency(st.frequency);
      setPersona(st.defaultPersona);
      void tuneBroadcast({
        freq: st.frequency,
        station: st,
        personaOverride: st.defaultPersona,
      });
    },
    [dxMode, tuneBroadcast]
  );

  const handleManualDial = useCallback(
    (rawFreq: number) => {
      if (seekTimerRef.current) {
        window.clearInterval(seekTimerRef.current);
        seekTimerRef.current = null;
        setSeeking(false);
      }
      const next = clampFrequency(rawFreq);
      setFrequency(next);
      audioRef.current?.playDetentTick();

      if (dialDebounceRef.current) {
        window.clearTimeout(dialDebounceRef.current);
      }

      const nextLock = computeSignalLock(next, pirateFreq, dxMode);
      if (nextLock.lockedStation) {
        setStatusMessage(
          `Carrier detected: ${nextLock.lockedStation.callSign} (${nextLock.lockedStation.frequency.toFixed(1)} MHz)`
        );
      } else {
        setStatusStage("DEAD_AIR");
        setStatusMessage(`Dead Air · ${next.toFixed(1)} MHz — drag to lock or search a topic`);
      }

      dialDebounceRef.current = window.setTimeout(() => {
        const settled = computeSignalLock(next, pirateFreq, dxMode);
        if (settled.lockedStation) {
          setPirateFreq(null);
          setPirateTopic(null);
          setFrequency(settled.lockedStation.frequency);
          setPersona(settled.lockedStation.defaultPersona);
          void tuneBroadcast({
            freq: settled.lockedStation.frequency,
            station: settled.lockedStation,
            personaOverride: settled.lockedStation.defaultPersona,
          });
        } else if (pirateFreq !== null && Math.abs(next - pirateFreq) <= 0.25 && pirateTopic) {
          void tuneBroadcast({
            freq: pirateFreq,
            station: null,
            customTopic: pirateTopic,
          });
        } else {
          abortRef.current?.abort();
          setIsStreaming(false);
          setStatusStage("DEAD_AIR");
        }
      }, 420);
    },
    [pirateFreq, pirateTopic, dxMode, tuneBroadcast]
  );

  const handleSeek = useCallback(
    (direction: -1 | 1) => {
      if (seekTimerRef.current) {
        window.clearInterval(seekTimerRef.current);
        seekTimerRef.current = null;
      }
      if (dialDebounceRef.current) {
        window.clearTimeout(dialDebounceRef.current);
      }

      const pool = dxMode ? ALL_STATIONS : STATIONS;
      const sorted = [...pool].sort((a, b) => a.frequency - b.frequency);
      let target: StationDef;
      if (direction === 1) {
        target = sorted.find((s) => s.frequency > frequency + 0.3) ?? sorted[0];
      } else {
        const below = sorted.filter((s) => s.frequency < frequency - 0.3);
        target = below.length > 0 ? below[below.length - 1] : sorted[sorted.length - 1];
      }

      audioRef.current?.playPresetClick();
      audioRef.current?.stopSpeech();
      setSeeking(true);
      setStatusStage("DEAD_AIR");
      setStatusMessage(`Seeking ${target.frequency.toFixed(1)} MHz (${target.callSign})...`);

      let cur = frequency;
      seekTimerRef.current = window.setInterval(() => {
        cur = clampFrequency(cur + direction * 0.4);
        if (direction === 1 && cur >= FM_MAX) cur = FM_MIN;
        if (direction === -1 && cur <= FM_MIN) cur = FM_MAX;
        setFrequency(cur);
        audioRef.current?.playDetentTick();

        if (Math.abs(cur - target.frequency) <= 0.45) {
          if (seekTimerRef.current) window.clearInterval(seekTimerRef.current);
          seekTimerRef.current = null;
          setSeeking(false);
          setPirateFreq(null);
          setPirateTopic(null);
          setFrequency(target.frequency);
          setPersona(target.defaultPersona);
          void tuneBroadcast({
            freq: target.frequency,
            station: target,
            personaOverride: target.defaultPersona,
          });
        }
      }, 30);
    },
    [frequency, dxMode, tuneBroadcast]
  );

  const launchPirateTopic = useCallback(
    (topicText: string, explicitFreq?: number) => {
      const clean = topicText.trim();
      if (!clean) return;

      // Allow searching directly for a station callsign or frequency (e.g. "94.7" or "KTAP")
      const numFreq = Number(clean.replace(/mhz/i, "").trim());
      if (Number.isFinite(numFreq) && numFreq >= FM_MIN && numFreq <= FM_MAX) {
        setSearchInput("");
        setSearchFocused(false);
        const match = ALL_STATIONS.find((s) => Math.abs(s.frequency - numFreq) <= 0.25);
        if (match) selectStation(match);
        else handleManualDial(numFreq);
        return;
      }

      const nameMatch = ALL_STATIONS.find(
        (s) =>
          s.callSign.toLowerCase() === clean.toLowerCase() ||
          s.rdsName.toLowerCase() === clean.toLowerCase()
      );
      if (nameMatch && !explicitFreq) {
        setSearchInput("");
        setSearchFocused(false);
        selectStation(nameMatch);
        return;
      }

      const targetFreq = explicitFreq ?? pickPirateFrequency(clean);
      audioRef.current?.playRogerBeep();
      audioRef.current?.stopSpeech();
      setPirateFreq(targetFreq);
      setPirateTopic(clean);
      setFrequency(targetFreq);
      setSearchInput("");
      setSearchFocused(false);
      void tuneBroadcast({
        freq: targetFreq,
        station: null,
        customTopic: clean,
      });
    },
    [tuneBroadcast, selectStation, handleManualDial]
  );

  const handlePatchDiscovered = useCallback(
    (payload: {
      provider: string;
      endpoint: string;
      body?: Record<string, unknown>;
      queryParams?: Record<string, unknown>;
      pathParams?: Record<string, unknown>;
    }) => {
      const scanFreq = 107.5;
      audioRef.current?.playRogerBeep();
      setPirateFreq(scanFreq);
      setPirateTopic(`${payload.provider}${payload.endpoint}`);
      setFrequency(scanFreq);
      void tuneBroadcast({
        freq: scanFreq,
        station: null,
        discoveredOverride: payload,
      });
    },
    [tuneBroadcast]
  );

  const handleRecordTape = useCallback(() => {
    if (!openuiProgram.trim()) return;
    audioRef.current?.playPresetClick();

    const cleanCode = openuiProgram
      .replace(/^\]\]>openui:[^\n]*\n/gm, "")
      .replace(/^```openui-lang\s*\n?/gm, "")
      .replace(/\n?```\s*$/gm, "")
      .trim();

    const storedMessage = buildMessage({
      content: cleanCode,
      context: { callSign: activeCallSign, frequency, persona, eq },
    });

    const tape: RecordedTape = {
      id: `c90-${Date.now()}`,
      label: `${activeCallSign} · ${activeShowLabel}`.slice(0, 46),
      callSign: activeCallSign,
      frequency,
      stationLabel: activeShowLabel,
      persona,
      eq,
      recordedAt: new Date().toISOString(),
      openuiMessage: storedMessage,
      receipts,
      modelName,
    };

    saveTapeToRack(tape);
    setJustRecorded(true);
    setStatusMessage(`Saved C-90 tape: ${tape.label}`);
    window.setTimeout(() => setJustRecorded(false), 2000);
  }, [openuiProgram, activeCallSign, activeShowLabel, frequency, persona, eq, receipts, modelName]);

  const handlePlaySavedTape = useCallback((tape: RecordedTape) => {
    abortRef.current?.abort();
    audioRef.current?.playRdsLockChime();
    setIsStreaming(false);
    setErrorBanner(null);
    setWirePreviewLines([]);
    setFrequency(tape.frequency);
    setPersona(tape.persona);
    setEq(tape.eq);
    setAppliedEq(tape.eq);
    setActiveCallSign(tape.callSign);
    setActiveShowLabel(`C-90 Tape · ${tape.stationLabel}`);
    setOpenuiProgram(tape.openuiMessage);
    setReceipts(tape.receipts);
    setModelName(tape.modelName);
    setStatusStage("ON_AIR");
    setStatusMessage(`Playing recorded C-90 tape · ${tape.callSign} (${tape.frequency.toFixed(1)} MHz)`);
  }, []);

  const playStudioVoice = useCallback(
    async (text: string) => {
      if (!text.trim() || studioVoiceBusy) return;
      setStudioVoiceBusy(true);
      setErrorBanner(null);
      setStatusMessage("Synthesizing Studio DJ via Monid Fish Audio s3-pro...");
      try {
        const res = await fetch("/api/studio-voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.slice(0, 240), persona }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          receipt?: SignalReceipt;
          error?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || "Monid Studio Voice failed.");
        }
        if (data.receipt) {
          setReceipts((prev) => [data.receipt!, ...prev]);
          setSessionReceipts((prev) => [data.receipt!, ...prev].slice(0, 40));
          setStatusMessage(
            `Studio DJ · fishaudio/s3-pro (${data.receipt.cached ? "cached" : `${data.receipt.latencyMs}ms`} · $${data.receipt.costUsd.toFixed(4)})`
          );
        }
        if (!audioPowered) {
          const ok = await audioRef.current?.setPower(true);
          if (ok) setAudioPowered(true);
        }
        await audioRef.current?.playStudioAudioBase64(data.audioBase64, data.mimeType);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : "Studio DJ voice error.");
      } finally {
        setStudioVoiceBusy(false);
      }
    },
    [persona, audioPowered, studioVoiceBusy]
  );

  const handleOpenUIAction = useCallback(
    (event: LibraryActionEvent<typeof radioLibrary>) => {
      if (event.type === "ApplyAudioCue") {
        const vibe = String(event.params?.vibe ?? "midnight-synth") as SoundtrackVibe;
        const bpm = Number(event.params?.bpm ?? 92);
        const rootNote = String(event.params?.rootNote ?? "A2");
        const morseCallSign = event.params?.morseCallSign
          ? String(event.params.morseCallSign)
          : undefined;
        audioRef.current?.applySoundtrackCue({ vibe, bpm, rootNote, morseCallSign });
      } else if (event.type === "PlayMorse") {
        const msg = String(event.params?.message ?? activeCallSign);
        void audioRef.current?.playMorseBeacon(msg).then(() => setAudioPowered(true));
      } else if (event.type === "SpeakSegment") {
        const text = String(event.params?.text ?? "");
        const style = event.params?.style ? String(event.params.style) : undefined;
        if (!audioPowered) {
          void audioRef.current?.setPower(true).then((ok) => {
            setAudioPowered(ok);
            audioRef.current?.speak(text, persona, style);
          });
        } else {
          audioRef.current?.speak(text, persona, style);
        }
      } else if (event.type === "SpeakStudioVoice") {
        const text = String(event.params?.text ?? "");
        if (text) void playStudioVoice(text);
      } else if (event.type === "TuneTopic") {
        const topic = String(event.params?.topic ?? "");
        if (topic) launchPirateTopic(topic);
      } else if (event.type === "HopFrequency") {
        const targetFreq = clampFrequency(Number(event.params?.frequency ?? 94.7));
        const customTopic = event.params?.topic ? String(event.params.topic) : undefined;
        const match = ALL_STATIONS.find((s) => Math.abs(s.frequency - targetFreq) <= 0.25);
        if (match && !customTopic) {
          selectStation(match);
        } else if (customTopic) {
          launchPirateTopic(customTopic, targetFreq);
        } else {
          handleManualDial(targetFreq);
        }
      } else if (event.type === "OpenDispatch") {
        const url = String(event.params?.url ?? "");
        if (/^https?:\/\//i.test(url)) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      }
    },
    [
      activeCallSign,
      audioPowered,
      persona,
      playStudioVoice,
      launchPirateTopic,
      selectStation,
      handleManualDial,
    ]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (faceplateDetached) return;

      if (e.key >= "1" && e.key <= "6") {
        const st = STATIONS[Number(e.key) - 1];
        if (st) selectStation(st);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleManualDial(frequency + FM_STEP);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleManualDial(frequency - FM_STEP);
      } else if (e.key.toLowerCase() === "s") {
        handleSeek(1);
      } else if (e.key.toLowerCase() === "m") {
        void togglePower();
      } else if (e.key.toLowerCase() === "e") {
        setCassetteOpen((o) => !o);
      } else if (e.key.toLowerCase() === "d") {
        toggleDxMode();
      } else if (e.key.toLowerCase() === "l") {
        toggleLoudness();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    faceplateDetached,
    frequency,
    selectStation,
    handleManualDial,
    handleSeek,
    togglePower,
    toggleDxMode,
    toggleLoudness,
  ]);

  const handleScalePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const target = FM_MIN + ratio * (FM_MAX - FM_MIN);
    const snapped = Math.round(target / FM_STEP) * FM_STEP;
    handleManualDial(snapped);
  };

  const needlePct = ((frequency - FM_MIN) / (FM_MAX - FM_MIN)) * 100;
  const totalMonidCost = sessionReceipts.reduce((s, r) => s + r.costUsd, 0);
  const isDeadAir = statusStage === "DEAD_AIR" && !isStreaming;
  const displaySignal = inTunnel ? lockState.signalStrength * 0.35 : lockState.signalStrength;
  const stationMonogram = isDeadAir ? "STATIC" : activeCallSign.replace(/-FM$/i, "");

  return (
    <main className={`radio-shell mode-${colorMode}`}>
      <div className="radio-container">
        {/* ============================================================ */}
        {/* TOP NAVIGATION BAR (☰ | Search a radio station | ☀/☾ | ⋮)    */}
        {/* ============================================================ */}
        <header className="radio-topbar">
          <button
            type="button"
            className={`icon-btn ${cassetteOpen ? "is-active" : ""}`}
            onClick={() => {
              audioRef.current?.playPresetClick();
              setCassetteOpen((o) => !o);
            }}
            aria-label="Open Monid Receipts, C-90 Tape Rack, and Band Scanner"
            title="Monid Receipts · C-90 Tape Rack · Band Scanner · OpenUI Lang Tape (E)"
          >
            <Menu className="w-5 h-5" />
            {sessionReceipts.length > 0 && (
              <span className="icon-btn-dot">{sessionReceipts.length}</span>
            )}
          </button>

          <form
            className={`search-pill ${searchFocused ? "is-focused" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              launchPirateTopic(searchInput);
            }}
          >
            <Search className="w-4 h-4 search-icon" />
            <input
              type="text"
              value={searchInput}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search a radio station, topic, r/subreddit, or URL..."
              className="search-input"
              aria-label="Search a radio station or pirate topic"
            />
            {searchInput && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                audioRef.current?.playDetentTick();
                setColorMode((m) => (m === "dark" ? "light" : "dark"));
              }}
              aria-label={`Switch to ${colorMode === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${colorMode === "dark" ? "Light" : "Dark"} mode`}
            >
              {colorMode === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              className={`icon-btn ${controlsOpen ? "is-active" : ""}`}
              onClick={() => {
                audioRef.current?.playPresetClick();
                setControlsOpen((o) => !o);
              }}
              aria-label="Toggle EQ, DX Skip, Drive Mode, and Hardware Console"
              title="3-Band EQ · DX Skip · LOUD · DRIVE · Persona · REL Detach"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Quick-punch Pirate suggestions when search bar is focused */}
        {searchFocused && (
          <div className="search-suggestions">
            <span className="search-sug-label">PIRATE QUICK-TUNE:</span>
            {QUICK_CALLINS.map((q) => (
              <button
                key={q}
                type="button"
                className="sug-chip"
                onMouseDown={(e) => {
                  e.preventDefault();
                  launchPirateTopic(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* ============================================================ */}
        {/* MAIN TUNER HERO (OR DETACHED ANTI-THEFT DIN CHASSIS)         */}
        {/* ============================================================ */}
        {faceplateDetached ? (
          <section className="din-cage" aria-label="Detached Faceplate Anti-Theft DIN Cage">
            <div className="din-cage-inner">
              <div className="din-security-block">
                <span className="security-blink-led" />
                <div>
                  <div className="din-stencil-title">DEADAIR FM // ANTI-THEFT DIN CHASSIS</div>
                  <div className="din-stencil-sub">
                    DETACHABLE FACEPLATE REMOVED · STOWED IN GLOVEBOX · SECURITY ARMED
                  </div>
                </div>
              </div>

              <div className="din-pins-connector" aria-hidden="true">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span key={i} className="din-brass-pin" />
                ))}
              </div>

              <button type="button" className="vfd-keycap is-primary" onClick={toggleFaceplate}>
                <LockOpen className="w-3.5 h-3.5" /> SNAP FACEPLATE BACK IN
              </button>
            </div>
          </section>
        ) : (
          <section className="tuner-stage" aria-label="DeadAir FM Radio Tuner">
            {/* Hero Frequency Readout + Bold Red Station Emblem */}
            <div className="tuner-hero-row">
              <div className="tuner-freq-col">
                <div className="tuner-freq-line">
                  <span className="tuner-freq-num">{formatFrequency(frequency)}</span>
                  <span className="tuner-freq-unit">MHz</span>
                </div>
                <div className="tuner-station-subtitle">
                  <strong>{isDeadAir ? "Dead Air" : activeCallSign}</strong>
                  <span className="tuner-sep">·</span>
                  <span>{isDeadAir ? "Static between carriers" : activeShowLabel}</span>
                </div>
              </div>

              <div className="tuner-emblem-col">
                <div className={`station-monogram ${isDeadAir ? "is-dead" : ""}`}>
                  <span className="monogram-dot" aria-hidden="true" />
                  <span className="monogram-letters">{stationMonogram}</span>
                </div>
                <VfdSpectrum
                  audioRef={audioRef}
                  signalStrength={displaySignal}
                  isStreaming={isStreaming}
                  isPowered={audioPowered}
                  colorMode={colorMode}
                />
              </div>
            </div>

            {/* THE ICONIC VERTICAL RULER FM DIAL + SIGNAL RED BULLSEYE NEEDLE */}
            <div
              className="ruler-dial"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handleScalePointer(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) handleScalePointer(e);
              }}
              role="slider"
              tabIndex={0}
              aria-label="FM frequency tuning ruler"
              aria-valuemin={FM_MIN}
              aria-valuemax={FM_MAX}
              aria-valuenow={frequency}
              title="Drag, click, or scroll to tune across 87.5 – 108.0 MHz"
            >
              <div className="ruler-ticks-layer">
                {RULER_TICKS.map((t) => {
                  const leftPct = ((t.freq - FM_MIN) / (FM_MAX - FM_MIN)) * 100;
                  return (
                    <span
                      key={t.freq}
                      className={`ruler-tick kind-${t.kind}`}
                      style={{ left: `${leftPct}%` }}
                    >
                      {t.kind === "major" && <i className="ruler-num">{Math.round(t.freq)}</i>}
                      <b className="ruler-bar" />
                    </span>
                  );
                })}

                {/* Station carrier anchor dots */}
                {STATIONS.map((s) => {
                  const leftPct = ((s.frequency - FM_MIN) / (FM_MAX - FM_MIN)) * 100;
                  const locked = Math.abs(s.frequency - frequency) <= 0.25;
                  return (
                    <span
                      key={s.id}
                      className={`ruler-pip ${locked ? "is-locked" : ""}`}
                      style={{ left: `${leftPct}%` }}
                      title={`${s.frequency.toFixed(1)} ${s.callSign}`}
                    />
                  );
                })}

                {/* DX Skip distant station pips */}
                {dxMode &&
                  DX_STATIONS.map((s) => {
                    const leftPct = ((s.frequency - FM_MIN) / (FM_MAX - FM_MIN)) * 100;
                    const locked = Math.abs(s.frequency - frequency) <= 0.25;
                    return (
                      <span
                        key={s.id}
                        className={`ruler-pip is-dx ${locked ? "is-locked" : ""}`}
                        style={{ left: `${leftPct}%` }}
                        title={`DX: ${s.frequency.toFixed(1)} ${s.callSign}`}
                      />
                    );
                  })}
              </div>

              {/* Signature Tall Signal-Red Tuning Needle with Hollow Circle Base */}
              <div className="ruler-needle" style={{ left: `${needlePct}%` }}>
                <span className="ruler-needle-stem" />
                <span className="ruler-needle-ring" />
              </div>
            </div>

            {/* LARGE CIRCULAR TRANSPORT CONTROLS (⏪ | ▶⏸ | ⏩) */}
            <div className="transport-row">
              <button
                type="button"
                className="transport-circle"
                disabled={seeking}
                onClick={() => handleSeek(-1)}
                aria-label="Seek previous station"
                title="Seek previous station"
              >
                <Rewind className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                className={`transport-circle is-hero ${audioPowered ? "is-playing" : ""}`}
                onClick={() => void togglePower()}
                aria-label={audioPowered ? "Pause FM audio and synth" : "Play FM audio and synth"}
                title={
                  audioPowered
                    ? "Mute FM Radio Static & OpenUI Synth (M)"
                    : "Play Live FM Radio Static & OpenUI Synth (M)"
                }
              >
                {audioPowered ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                className="transport-circle"
                disabled={seeking}
                onClick={() => handleSeek(1)}
                aria-label="Seek next station"
                title="Seek next station (S)"
              >
                <FastForward className="w-6 h-6 fill-current" />
              </button>
            </div>

            {/* ON AIR STATUS STRIP + QUICK PRESETS & HARDWARE ACTIONS */}
            <div className="onair-strip">
              <div className="onair-left">
                <span className={`onair-pill ${isDeadAir ? "is-dead" : "is-live"}`}>
                  <span className="onair-dot" />
                  {inTunnel
                    ? "TUNNEL FADE"
                    : studioVoiceBusy
                      ? "STUDIO DJ"
                      : isStreaming
                        ? "LOCKING"
                        : isDeadAir
                          ? "DEAD AIR"
                          : "ON AIR"}
                </span>
                <span className="onair-status-copy">{statusMessage}</span>
              </div>

              <div className="onair-right">
                {isSpeaking && (
                  <button
                    type="button"
                    className="pill-action is-alert"
                    onClick={() => audioRef.current?.stopSpeech()}
                  >
                    <Square className="w-3 h-3 fill-current" /> Stop Voice
                  </button>
                )}

                <button
                  type="button"
                  className={`pill-action ${dxMode ? "is-active" : ""}`}
                  onClick={toggleDxMode}
                  title="Unlock 6 long-distance DX shortwave skip stations (D)"
                >
                  <Antenna className="w-3.5 h-3.5" /> DX
                </button>

                <button
                  type="button"
                  className={`pill-action is-rec ${justRecorded ? "is-saved" : ""}`}
                  disabled={!openuiProgram.trim() || isStreaming}
                  onClick={handleRecordTape}
                  title="Record live OpenUI broadcast onto a C-90 cassette tape"
                >
                  <Circle className="w-2.5 h-2.5 fill-current" />
                  {justRecorded ? "Saved C-90" : "REC"}
                </button>

                <button
                  type="button"
                  className={`pill-action ${cassetteOpen ? "is-active" : ""}`}
                  onClick={() => {
                    audioRef.current?.playPresetClick();
                    setCassetteOpen((o) => !o);
                  }}
                  title="Monid Receipts · C-90 Tape Rack · Band Scanner · OpenUI Lang Tape"
                >
                  <Disc3 className={`w-3.5 h-3.5 ${isStreaming ? "animate-spin" : ""}`} />
                  <span>
                    {sessionReceipts.length} · ${totalMonidCost.toFixed(4)}
                  </span>
                </button>
              </div>
            </div>

            {/* 6 CLEAN PRESET STATION PILLS */}
            <div className="preset-pill-row" role="group" aria-label="FM Presets 1 to 6">
              {STATIONS.map((st) => {
                const isSelected = !pirateTopic && Math.abs(frequency - st.frequency) <= 0.25;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`preset-pill ${isSelected ? "is-active" : ""}`}
                    onClick={() => selectStation(st)}
                    title={`${st.frequency.toFixed(1)} MHz ${st.callSign} — ${st.tagline}`}
                  >
                    <span className="preset-pill-freq">{st.frequency.toFixed(1)}</span>
                    <span className="preset-pill-name">{st.callSign.replace("-FM", "")}</span>
                  </button>
                );
              })}
            </div>

            {/* DX IONOSPHERIC SKIP BAND (Slides open cleanly when DX is toggled ON) */}
            {dxMode && (
              <div className="dx-skip-strip">
                <span className="dx-strip-label">
                  <Antenna className="w-3.5 h-3.5" /> DX SKIP BAND
                </span>
                <div className="dx-strip-chips">
                  {DX_STATIONS.map((dx) => {
                    const active = !pirateTopic && Math.abs(frequency - dx.frequency) <= 0.25;
                    return (
                      <button
                        key={dx.id}
                        type="button"
                        className={`dx-chip ${active ? "is-active" : ""}`}
                        onClick={() => selectStation(dx)}
                        title={dx.tagline}
                      >
                        <strong>{dx.frequency.toFixed(1)}</strong> {dx.callSign}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* COLLAPSIBLE HARDWARE CONSOLE (⋮ — EQ Knobs, Persona, LOUD, DRIVE, AUTO, REL) */}
            {controlsOpen && (
              <div className="console-rack" aria-label="Tone EQ and Radio Hardware Controls">
                <div className="console-knobs">
                  <RotaryKnob
                    label="VOL"
                    readout={`${volumePct}%`}
                    value={volumePct}
                    min={0}
                    max={100}
                    step={4}
                    size="sm"
                    active={audioPowered}
                    onChange={handleVolumeChange}
                    onPress={() => void togglePower()}
                    pressHint="toggle audio"
                  />
                  <RotaryKnob
                    label="BASS"
                    readout={`${eq.bass >= 0 ? "+" : ""}${eq.bass}dB`}
                    value={eq.bass}
                    min={-6}
                    max={6}
                    step={1}
                    size="sm"
                    onChange={(v) => handleEqChange("bass", v)}
                  />
                  <RotaryKnob
                    label="MID"
                    readout={`${eq.mid >= 0 ? "+" : ""}${eq.mid}dB`}
                    value={eq.mid}
                    min={-6}
                    max={6}
                    step={1}
                    size="sm"
                    onChange={(v) => handleEqChange("mid", v)}
                  />
                  <RotaryKnob
                    label="TREB"
                    readout={`${eq.treble >= 0 ? "+" : ""}${eq.treble}dB`}
                    value={eq.treble}
                    min={-6}
                    max={6}
                    step={1}
                    size="sm"
                    onChange={(v) => handleEqChange("treble", v)}
                  />
                </div>

                <div className="console-switches">
                  <div className="console-group">
                    <span className="console-group-label">
                      <SlidersHorizontal className="w-3 h-3" /> PERSONA
                    </span>
                    <div className="rocker-group">
                      {(Object.keys(PERSONA_META) as BroadcastPersona[]).map((pKey) => (
                        <button
                          key={pKey}
                          type="button"
                          className={`rocker-key ${persona === pKey ? "is-active" : ""}`}
                          onClick={() => {
                            audioRef.current?.playPresetClick();
                            setPersona(pKey);
                            if (!isDeadAir) {
                              void tuneBroadcast({
                                freq: frequency,
                                station: pirateTopic ? null : lockState.lockedStation,
                                customTopic: pirateTopic,
                                personaOverride: pKey,
                              });
                            }
                          }}
                          title={PERSONA_META[pKey].description}
                        >
                          {PERSONA_META[pKey].short}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="console-group">
                    <span className="console-group-label">AUDIO &amp; CHASSIS</span>
                    <div className="rocker-group">
                      <button
                        type="button"
                        className={`rocker-key ${loudness ? "is-active" : ""}`}
                        onClick={toggleLoudness}
                        title="Fletcher-Munson loudness contour (L)"
                      >
                        LOUD
                      </button>
                      <button
                        type="button"
                        className={`rocker-key ${driveMode ? "is-active" : ""}`}
                        onClick={toggleDriveMode}
                        title="Windshield rain + highway overpass tunnel FM fade"
                      >
                        <CloudRain className="w-3 h-3 inline mr-1" />
                        DRIVE
                      </button>
                      <button
                        type="button"
                        className={`rocker-key ${autoDj ? "is-active" : ""}`}
                        onClick={() => {
                          audioRef.current?.playDetentTick();
                          setAutoDj((v) => !v);
                        }}
                        title="Hands-free DJ announcements"
                      >
                        <Headphones className="w-3 h-3 inline mr-1" />
                        AUTO
                      </button>
                      <button
                        type="button"
                        className="rocker-key"
                        onClick={toggleFaceplate}
                        title="Detach anti-theft car stereo faceplate"
                      >
                        <ShieldAlert className="w-3 h-3 inline mr-1" />
                        REL
                      </button>
                    </div>
                  </div>

                  {eqDirty && (
                    <button
                      type="button"
                      className="vfd-keycap is-primary"
                      onClick={() =>
                        void tuneBroadcast({
                          freq: frequency,
                          station: pirateTopic ? null : lockState.lockedStation,
                          customTopic: pirateTopic,
                          eqOverride: eq,
                        })
                      }
                    >
                      <Sparkles className="w-3.5 h-3.5" /> RE-BROADCAST WITH EQ
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ============================================================ */}
        {/* SLIDE-OUT CASSETTE & MONID TELEMETRY DRAWER (☰)              */}
        {/* ============================================================ */}
        <CassetteDeck
          open={cassetteOpen && !faceplateDetached}
          onClose={() => setCassetteOpen(false)}
          receipts={sessionReceipts}
          openuiSource={openuiProgram}
          isStreaming={isStreaming}
          modelName={modelName}
          tapes={recordedTapes}
          onPlayTape={handlePlaySavedTape}
          onDeleteTape={deleteTapeFromRack}
          onPatchDiscovered={handlePatchDiscovered}
        />

        {/* ============================================================ */}
        {/* LIVE OPENUI BROADCAST STAGE (SWISS MINIMAL LIGHT / DARK)     */}
        {/* ============================================================ */}
        {!faceplateDetached && (
          <section className="broadcast-stage" aria-label="Live OpenUI Broadcast Feed">
            <div className="broadcast-stage-bar">
              <div className="broadcast-stage-meta">
                <span className={`stage-dot ${isStreaming ? "is-rx" : isDeadAir ? "is-dead" : "is-live"}`} />
                <span>
                  {isStreaming
                    ? "Streaming OpenUI Lang program..."
                    : isDeadAir
                      ? `${formatFrequency(frequency)} MHz — Dead Air`
                      : `${activeCallSign} · ${receipts.map((r) => `${r.provider}${r.endpoint}`).join(" + ") || "Ready"}`}
                </span>
                {lastLatencyMs !== null && !isStreaming && !isDeadAir && (
                  <span className="stage-latency">{(lastLatencyMs / 1000).toFixed(1)}s</span>
                )}
              </div>

              <button
                type="button"
                className="pill-action"
                disabled={isStreaming}
                onClick={() =>
                  void tuneBroadcast({
                    freq: frequency,
                    station: pirateTopic ? null : lockState.lockedStation,
                    customTopic: pirateTopic,
                    forceRefresh: true,
                  })
                }
                title="Fetch fresh live data from Monid (bypass cache)"
              >
                <RefreshCw className={`w-3 h-3 ${isStreaming ? "animate-spin" : ""}`} /> Rescan
              </button>
            </div>

            {errorBanner && (
              <div className="vfd-error-bar" role="alert">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorBanner}</span>
              </div>
            )}

            {isDeadAir ? (
              <div className="dead-air-screen">
                <div className="dead-air-card">
                  <div className="dead-air-freq">{formatFrequency(frequency)} MHz</div>
                  <h2>Dead Air</h2>
                  <p>
                    No station locked on {formatFrequency(frequency)} MHz. Nearest carrier is{" "}
                    <strong>
                      {lockState.nearestStation.frequency.toFixed(1)}{" "}
                      {lockState.nearestStation.callSign}
                    </strong>{" "}
                    ({lockState.distanceMHz.toFixed(1)} MHz away).
                  </p>
                  <div className="dead-air-actions">
                    <button
                      type="button"
                      className="vfd-keycap is-primary"
                      onClick={() => selectStation(lockState.nearestStation)}
                    >
                      <Radio className="w-3.5 h-3.5" /> Lock{" "}
                      {lockState.nearestStation.frequency.toFixed(1)}{" "}
                      {lockState.nearestStation.callSign}
                    </button>
                    {!dxMode && (
                      <button type="button" className="vfd-keycap" onClick={toggleDxMode}>
                        <Antenna className="w-3.5 h-3.5" /> Enable DX Skip
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : !openuiProgram && isStreaming ? (
              <div className="tuning-lock-screen">
                {wirePreviewLines.length > 0 ? (
                  <div className="wire-teletype-box">
                    <div className="wire-teletype-head">
                      <span className="stage-dot is-rx" />
                      <span>
                        MONID CARRIER LOCKED · {activeCallSign} · STREAMING OPENUI LANG
                      </span>
                    </div>
                    <ul className="wire-teletype-list">
                      {wirePreviewLines.map((line, idx) => (
                        <li key={idx}>
                          <span className="wire-idx">0{idx + 1}</span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                    {receipts.length > 0 && (
                      <div className="tuning-receipt-chips">
                        {receipts.map((r) => (
                          <span key={r.id} className="receipt-pill is-ok">
                            ✓ {r.provider}
                            {r.endpoint} ({r.latencyMs}ms · ${r.costUsd.toFixed(4)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="tuning-spinner-ring" />
                    <div className="tuning-lock-title">Tuning Live Monid Carrier</div>
                    <div className="tuning-lock-sub">{statusMessage}</div>
                  </>
                )}
              </div>
            ) : (
              <div className="openui-vfd-stage">
                <Renderer
                  library={radioLibrary}
                  response={openuiProgram}
                  isStreaming={isStreaming}
                  onAction={handleOpenUIAction}
                  onError={(errs) => setParseErrors(errs)}
                />
                {parseErrors.length > 0 && !isStreaming && (
                  <div className="vfd-diag-note">
                    Parser notes: {parseErrors.length} minor adjustment(s) handled.
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
