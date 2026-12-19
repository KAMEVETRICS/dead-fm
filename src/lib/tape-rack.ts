"use client";

import type { BroadcastPersona, EqSettings } from "./bandplan";
import type { SignalReceipt } from "./monid-radio";

export interface RecordedTape {
  id: string;
  label: string;
  callSign: string;
  frequency: number;
  stationLabel: string;
  persona: BroadcastPersona;
  eq: EqSettings;
  recordedAt: string;
  openuiMessage: string; // Stored OpenUI Lang program (via buildMessage or raw OpenUI Lang)
  receipts: SignalReceipt[];
  modelName: string;
}

const STORAGE_KEY = "deadair_fm_c90_tapes_v1";
const listeners = new Set<() => void>();
const EMPTY_TAPES: RecordedTape[] = [];
let cachedRaw: string | null = null;
let cachedParsed: RecordedTape[] = EMPTY_TAPES;

function emitChange() {
  listeners.forEach((l) => l());
}

export function subscribeTapes(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) emitChange();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function getTapesSnapshot(): RecordedTape[] {
  if (typeof window === "undefined") return EMPTY_TAPES;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) return cachedParsed;
  cachedRaw = raw;
  if (!raw) {
    cachedParsed = EMPTY_TAPES;
    return cachedParsed;
  }
  try {
    const parsed = JSON.parse(raw);
    cachedParsed = Array.isArray(parsed) ? (parsed as RecordedTape[]) : EMPTY_TAPES;
  } catch {
    cachedParsed = EMPTY_TAPES;
  }
  return cachedParsed;
}

export function getServerTapesSnapshot(): RecordedTape[] {
  return EMPTY_TAPES;
}

export function saveTapeToRack(tape: RecordedTape): void {
  if (typeof window === "undefined") return;
  const current = getTapesSnapshot();
  const next = [tape, ...current.filter((t) => t.id !== tape.id)].slice(0, 14);
  const serialized = JSON.stringify(next);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  cachedRaw = serialized;
  cachedParsed = next;
  emitChange();
}

export function deleteTapeFromRack(id: string): void {
  if (typeof window === "undefined") return;
  const current = getTapesSnapshot();
  const next = current.filter((t) => t.id !== id);
  const serialized = JSON.stringify(next);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  cachedRaw = serialized;
  cachedParsed = next;
  emitChange();
}
