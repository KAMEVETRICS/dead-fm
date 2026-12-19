"use client";

import {
  PERSONA_META,
  type BroadcastPersona,
  type EqSettings,
  type SoundtrackVibe,
} from "./bandplan";

export interface AudioCueSpec {
  vibe: SoundtrackVibe;
  bpm: number;
  rootNote: string;
  morseCallSign?: string;
}

const NOTE_HZ: Record<string, number> = {
  C2: 65.41,
  D2: 73.42,
  E2: 82.41,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
};

const MORSE_TABLE: Record<string, string> = {
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
  "0": "-----",
  "1": ".----",
  "2": "..---",
  "3": "...--",
  "4": "....-",
  "5": ".....",
  "6": "-....",
  "7": "--...",
  "8": "---..",
  "9": "----.",
};

/**
 * Real-time Web Audio API 1994 FM Car Stereo Synthesizer + OpenUI Soundtrack Engine + DJ Voice.
 * Features:
 * - Dynamic FM static hiss & carrier heterodyne whistle
 * - Real 3-band hardware EQ (BASS / MID / TREB) + LOUD Fletcher-Munson contour
 * - OpenUI Lang-driven StationAudioCue live synthesizer (5 station beds + real CW Morse code)
 * - DRIVE mode (cozy night-drive windshield rain + overpass tunnel multipath fade)
 * - Monid Fish Audio s3-pro MP3 playback routed through authentic FM radio vocal filters & live FFT
 */
export class FmAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private staticGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private carrierGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private heterodyneOsc: OscillatorNode | null = null;
  private heterodyneGain: GainNode | null = null;
  private staticFilter: BiquadFilterNode | null = null;
  private eqBass: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqTreble: BiquadFilterNode | null = null;
  private loudLow: BiquadFilterNode | null = null;
  private loudHigh: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private activeStudioSource: AudioBufferSourceNode | null = null;

  private powered = false;
  private volume = 0.56;
  private signalStrength = 1;
  private inHeterodyne = false;
  private eq: EqSettings = { bass: 0, mid: 0, treble: 0 };
  private loudness = false;
  private driveMode = false;
  private inTunnel = false;
  private speaking = false;
  private studioVoicePlaying = false;

  private currentCue: AudioCueSpec = {
    vibe: "wire-teletype",
    bpm: 96,
    rootNote: "A2",
    morseCallSign: "WIRE",
  };
  private seqTimer: number | null = null;
  private seqStep = 0;
  private tunnelTimer: number | null = null;

  private speakListeners = new Set<(speaking: boolean) => void>();
  private tunnelListeners = new Set<(inTunnel: boolean) => void>();

  public isPowered(): boolean {
    return this.powered;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public onSpeakingChange(cb: (speaking: boolean) => void): () => void {
    this.speakListeners.add(cb);
    return () => this.speakListeners.delete(cb);
  }

  public onTunnelChange(cb: (inTunnel: boolean) => void): () => void {
    this.tunnelListeners.add(cb);
    return () => this.tunnelListeners.delete(cb);
  }

  private setSpeaking(val: boolean, isStudio = false): void {
    this.speaking = val;
    this.studioVoicePlaying = val && isStudio;
    this.updateMixGains();
    this.speakListeners.forEach((fn) => fn(val));
  }

  private setInTunnel(val: boolean): void {
    this.inTunnel = val;
    this.updateMixGains();
    this.tunnelListeners.forEach((fn) => fn(val));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // 3-band automotive hardware EQ chain
    const eqBass = ctx.createBiquadFilter();
    eqBass.type = "lowshelf";
    eqBass.frequency.value = 130;
    eqBass.gain.value = this.eq.bass * 1.5;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = "peaking";
    eqMid.frequency.value = 1150;
    eqMid.Q.value = 1.05;
    eqMid.gain.value = this.eq.mid * 1.4;

    const eqTreble = ctx.createBiquadFilter();
    eqTreble.type = "highshelf";
    eqTreble.frequency.value = 3800;
    eqTreble.gain.value = this.eq.treble * 1.5;

    // Real 1994 Pioneer/Alpine Fletcher-Munson LOUDNESS contour
    const loudLow = ctx.createBiquadFilter();
    loudLow.type = "lowshelf";
    loudLow.frequency.value = 95;
    loudLow.gain.value = this.loudness ? 5.5 : 0;

    const loudHigh = ctx.createBiquadFilter();
    loudHigh.type = "highshelf";
    loudHigh.frequency.value = 7400;
    loudHigh.gain.value = this.loudness ? 4.2 : 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.22;

    eqBass.connect(eqMid);
    eqMid.connect(eqTreble);
    eqTreble.connect(loudLow);
    loudLow.connect(loudHigh);
    loudHigh.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    bedGain.connect(eqBass);

    // 3-second looped FM pink/white static buffer
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const crackle = Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.55 : 0;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2) * 1.5 + white * 0.24 + crackle));
      }
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;

    const staticFilter = ctx.createBiquadFilter();
    staticFilter.type = "bandpass";
    staticFilter.frequency.value = 1900;
    staticFilter.Q.value = 0.65;

    const staticGain = ctx.createGain();
    staticGain.gain.value = 0.025;

    noiseSrc.connect(staticFilter);
    staticFilter.connect(staticGain);
    staticGain.connect(eqBass);
    noiseSrc.start();

    // Separate cozy night-drive windshield rain noise bed (active in DRIVE mode or rain-highway vibe)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buffer;
    rainSrc.loop = true;

    const rainLp = ctx.createBiquadFilter();
    rainLp.type = "lowpass";
    rainLp.frequency.value = 820;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;

    rainSrc.connect(rainLp);
    rainLp.connect(rainGain);
    rainGain.connect(eqBass);
    rainSrc.start();

    // Warm 1990s stereo FM ambient carrier hum
    const carrierOsc1 = ctx.createOscillator();
    carrierOsc1.type = "sine";
    carrierOsc1.frequency.value = 60.0;
    const carrierOsc2 = ctx.createOscillator();
    carrierOsc2.type = "triangle";
    carrierOsc2.frequency.value = 120.3;

    const carrierLp = ctx.createBiquadFilter();
    carrierLp.type = "lowpass";
    carrierLp.frequency.value = 210;

    const carrierGain = ctx.createGain();
    carrierGain.gain.value = 0.01;

    carrierOsc1.connect(carrierLp);
    carrierOsc2.connect(carrierLp);
    carrierLp.connect(carrierGain);
    carrierGain.connect(eqBass);
    carrierOsc1.start();
    carrierOsc2.start();

    // FM fringe heterodyne whistle
    const heterodyneOsc = ctx.createOscillator();
    heterodyneOsc.type = "sine";
    heterodyneOsc.frequency.value = 980;
    const heterodyneGain = ctx.createGain();
    heterodyneGain.gain.value = 0;

    heterodyneOsc.connect(heterodyneGain);
    heterodyneGain.connect(eqBass);
    heterodyneOsc.start();

    this.eqBass = eqBass;
    this.eqMid = eqMid;
    this.eqTreble = eqTreble;
    this.loudLow = loudLow;
    this.loudHigh = loudHigh;
    this.analyser = analyser;
    this.masterGain = masterGain;
    this.bedGain = bedGain;
    this.staticFilter = staticFilter;
    this.staticGain = staticGain;
    this.rainGain = rainGain;
    this.carrierGain = carrierGain;
    this.heterodyneOsc = heterodyneOsc;
    this.heterodyneGain = heterodyneGain;

    return ctx;
  }

  public async setPower(on: boolean): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (on && ctx.state === "suspended") {
      await ctx.resume();
    }

    this.powered = on;
    if (!on) {
      this.stopSpeech();
      this.stopSequencer();
    } else {
      this.startSequencer();
    }

    const now = ctx.currentTime;
    this.masterGain?.gain.cancelScheduledValues(now);
    this.masterGain?.gain.setTargetAtTime(on ? this.volume * 0.5 : 0, now, 0.04);

    if (on) {
      this.playPowerRelay();
      this.updateMixGains();
    }
    return this.powered;
  }

  public setVolume(vol01: number): void {
    this.volume = Math.max(0, Math.min(1, vol01));
    if (!this.ctx || !this.masterGain || !this.powered) return;
    this.masterGain.gain.setTargetAtTime(this.volume * 0.5, this.ctx.currentTime, 0.03);
  }

  public setEq(eq: EqSettings): void {
    this.eq = eq;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.eqBass?.gain.setTargetAtTime(eq.bass * 1.5, now, 0.04);
    this.eqMid?.gain.setTargetAtTime(eq.mid * 1.4, now, 0.04);
    this.eqTreble?.gain.setTargetAtTime(eq.treble * 1.5, now, 0.04);
  }

  public setLoudness(enabled: boolean): void {
    this.loudness = enabled;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.loudLow?.gain.setTargetAtTime(enabled ? 5.5 : 0, now, 0.04);
    this.loudHigh?.gain.setTargetAtTime(enabled ? 4.2 : 0, now, 0.04);
  }

  public setDriveMode(enabled: boolean): void {
    this.driveMode = enabled;
    if (this.tunnelTimer !== null) {
      window.clearInterval(this.tunnelTimer);
      this.tunnelTimer = null;
    }
    if (!enabled) {
      this.setInTunnel(false);
    } else if (typeof window !== "undefined") {
      // Occasional subtle 1.5s highway overpass FM multipath flutter every ~22s
      this.tunnelTimer = window.setInterval(() => {
        if (!this.powered || !this.driveMode || this.signalStrength < 0.5) return;
        this.setInTunnel(true);
        window.setTimeout(() => this.setInTunnel(false), 1550);
      }, 22_000);
    }
    this.updateMixGains();
  }

  public setTuningSignal(signalStrength: number, inHeterodyne: boolean, freqMHz: number): void {
    this.signalStrength = Math.max(0, Math.min(1, signalStrength));
    this.inHeterodyne = inHeterodyne;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const centerHz = 1350 + ((freqMHz - 87.5) / 20.5) * 1450;
    this.staticFilter?.frequency.setTargetAtTime(centerHz, now, 0.05);

    const hetHz = 620 + (1 - this.signalStrength) * 1100;
    this.heterodyneOsc?.frequency.setTargetAtTime(hetHz, now, 0.04);

    this.updateMixGains();
  }

  /**
   * Called directly by the OpenUI Lang StationAudioCue component!
   */
  public applySoundtrackCue(cue: AudioCueSpec): void {
    const clampedBpm = Math.max(58, Math.min(148, Number(cue.bpm) || 92));
    const changed =
      this.currentCue.vibe !== cue.vibe ||
      this.currentCue.bpm !== clampedBpm ||
      this.currentCue.rootNote !== cue.rootNote;

    this.currentCue = {
      vibe: cue.vibe || "midnight-synth",
      bpm: clampedBpm,
      rootNote: cue.rootNote || "A2",
      morseCallSign: cue.morseCallSign,
    };

    this.updateMixGains();
    if (this.powered && changed) {
      this.stopSequencer();
      this.startSequencer();
    }
  }

  private updateMixGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const duck = this.speaking ? 0.24 : 1;
    const effSignal = this.inTunnel ? this.signalStrength * 0.32 : this.signalStrength;

    const staticLevel = (0.012 + (1 - effSignal) * 0.25) * duck;
    this.staticGain?.gain.setTargetAtTime(staticLevel, now, 0.06);

    const carrierLevel = (0.004 + effSignal * 0.015) * duck;
    this.carrierGain?.gain.setTargetAtTime(carrierLevel, now, 0.08);

    const bedLevel = effSignal > 0.55 ? 0.22 * effSignal * duck : 0.02;
    this.bedGain?.gain.setTargetAtTime(bedLevel, now, 0.12);

    const wantRain = this.driveMode || (effSignal > 0.65 && this.currentCue.vibe === "rain-highway");
    this.rainGain?.gain.setTargetAtTime(wantRain ? 0.075 * duck : 0, now, 0.22);

    const hetLevel = this.inHeterodyne || this.inTunnel ? 0.02 * duck : 0;
    this.heterodyneGain?.gain.setTargetAtTime(hetLevel, now, 0.05);
  }

  private startSequencer(): void {
    if (typeof window === "undefined") return;
    this.stopSequencer();
    const stepMs = Math.round((60 / this.currentCue.bpm / 2) * 1000); // eighth-note pulse
    this.seqStep = 0;
    this.seqTimer = window.setInterval(() => {
      if (!this.powered || !this.ctx || !this.bedGain || this.signalStrength < 0.55) return;
      this.playSequencerStep(this.seqStep++);
    }, stepMs);
  }

  private stopSequencer(): void {
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
  }

  private playSequencerStep(step: number): void {
    if (!this.ctx || !this.bedGain) return;
    const now = this.ctx.currentTime;
    const rootHz = NOTE_HZ[this.currentCue.rootNote.toUpperCase()] ?? 110.0;
    const vibe = this.currentCue.vibe;

    if (vibe === "wire-teletype") {
      // Rhythmic BBC/NPR newsroom teletype pulse + muted low newsroom bass pulse
      if (step % 2 === 0 || step % 7 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(step % 8 === 0 ? 1180 : 880, now);
        g.gain.setValueAtTime(0.032, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(g);
        g.connect(this.bedGain);
        osc.start(now);
        osc.stop(now + 0.04);
      }
      if (step % 8 === 0) {
        this.triggerSoftTone(rootHz, 0.45, "triangle", 0.08);
      }
      return;
    }

    if (vibe === "midnight-synth") {
      // 1990s Juno nocturnal minor-9 arpeggio + warm pad bass
      const intervals = [1, 1.1892, 1.4983, 1.7818, 2.2449, 1.7818, 1.4983, 1.1892];
      const mult = intervals[step % intervals.length];
      this.triggerSoftTone(rootHz * 2 * mult, 0.26, "triangle", 0.055);
      if (step % 8 === 0) {
        this.triggerSoftTone(rootHz, 1.1, "sine", 0.09);
      }
      return;
    }

    if (vibe === "ticker-pulse") {
      // Crisp market terminal chimes every quarter beat
      const ratios = [1, 1.25, 1.5, 2.0];
      if (step % 2 === 0) {
        const r = ratios[(step / 2) % ratios.length];
        this.triggerSoftTone(rootHz * 3 * r, 0.16, "sine", 0.045);
      }
      if (step % 16 === 0) {
        this.triggerSoftTone(rootHz * 1.5, 0.6, "triangle", 0.06);
      }
      return;
    }

    if (vibe === "rain-highway") {
      // Cozy midnight lo-fi Rhodes seventh chord swells every bar
      if (step % 16 === 0 || step % 16 === 8) {
        const chord = step % 16 === 0 ? [1, 1.189, 1.498, 1.782] : [0.891, 1.122, 1.335, 1.682];
        chord.forEach((m) => this.triggerSoftTone(rootHz * 2 * m, 1.4, "sine", 0.036));
      }
      return;
    }

    if (vibe === "numbers-chime") {
      // Iconic eerie 4-note shortwave numbers station interval chime
      const motif = [1.0, 1.335, 1.189, 0.891];
      if (step % 4 === 0) {
        const idx = (step / 4) % motif.length;
        this.triggerSoftTone(520 * motif[idx], 0.34, "sine", 0.065);
      }
    }
  }

  private triggerSoftTone(
    freqHz: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (!this.ctx || !this.bedGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqHz, now);
    lp.type = "lowpass";
    lp.frequency.value = 1800;

    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.bedGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /**
   * Transmits real CW International Morse code at 740 Hz through the car stereo audio chain!
   */
  public async playMorseBeacon(message: string): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || !this.eqBass) return;
    if (!this.powered) await this.setPower(true);

    const clean = message.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 18);
    const unit = 0.068; // ~17 WPM crisp radio beacon
    let t = ctx.currentTime + 0.04;

    for (const ch of clean) {
      if (ch === " ") {
        t += unit * 4;
        continue;
      }
      const code = MORSE_TABLE[ch];
      if (!code) continue;
      for (const sym of code) {
        const dur = sym === "-" ? unit * 3 : unit;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(740, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.008);
        g.gain.setValueAtTime(0.11, t + dur - 0.008);
        g.gain.linearRampToValueAtTime(0.001, t + dur);
        osc.connect(g);
        g.connect(this.eqBass);
        osc.start(t);
        osc.stop(t + dur + 0.01);
        t += dur + unit;
      }
      t += unit * 2;
    }
  }

  /**
   * Plays a real Monid Fish Audio s3-pro MP3 clip routed through our 1994 FM radio vocal filter,
   * 3-band hardware EQ, LOUD contour, and real 16-band FFT spectrum analyzer!
   */
  public async playStudioAudioBase64(base64: string, mimeType = "audio/mpeg"): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx || !this.eqBass) return;
    if (!this.powered) await this.setPower(true);

    this.stopSpeech();

    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    // Decode into real PCM audio buffer
    const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;

    // Warm 1994 FM broadcast vocal chain: 140Hz HPF -> 6.2kHz LPF -> subtle radio boost
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 140;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6200;

    const presence = ctx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2400;
    presence.gain.value = 2.8;

    const gain = ctx.createGain();
    gain.gain.value = mimeType.includes("mpeg") ? 1.15 : 1.0;

    src.connect(hp);
    hp.connect(lp);
    lp.connect(presence);
    presence.connect(gain);
    gain.connect(this.eqBass);

    this.activeStudioSource = src;
    this.playRogerBeep();
    this.setSpeaking(true, true);

    src.onended = () => {
      if (this.activeStudioSource === src) {
        this.activeStudioSource = null;
        this.setSpeaking(false, false);
      }
    };
    src.start();
  }

  public playDetentTick(): void {
    if (!this.powered || !this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.018);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.connect(g);
    g.connect(this.eqBass);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  public playPresetClick(): void {
    if (!this.powered || !this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.032);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(g);
    g.connect(this.eqBass);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  public playFaceplateLatch(attaching: boolean): void {
    if (!this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    const freqs = attaching ? [180, 620] : [540, 140];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.eqBass) return;
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(g);
      g.connect(this.eqBass);
      osc.start(t);
      osc.stop(t + 0.045);
    });
  }

  public playPowerRelay(): void {
    if (!this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.07);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.eqBass);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playRdsLockChime(): void {
    if (!this.powered || !this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    [880, 1318.5].forEach((freq, idx) => {
      if (!this.ctx || !this.eqBass) return;
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(this.eqBass);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  public playRogerBeep(): void {
    if (!this.powered || !this.ctx || !this.eqBass) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1046.5, now);
    osc.frequency.setValueAtTime(1396.9, now + 0.055);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.eqBass);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playStaticBurst(durationMs = 240): void {
    if (!this.powered || !this.ctx || !this.staticGain) return;
    const now = this.ctx.currentTime;
    this.staticGain.gain.cancelScheduledValues(now);
    this.staticGain.gain.setValueAtTime(0.24, now);
    this.staticGain.gain.setTargetAtTime(
      0.014 + (1 - this.signalStrength) * 0.24,
      now + durationMs / 1000,
      0.07
    );
  }

  public speak(text: string, persona: BroadcastPersona, style?: string): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const clean = text.trim();
    if (!clean) return;

    this.stopSpeech();
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      const pMeta = PERSONA_META[persona];
      utter.rate =
        style === "wire"
          ? 1.12
          : style === "numbers"
            ? 0.82
            : style === "caller"
              ? 1.03
              : pMeta.speechRate;
      utter.pitch =
        style === "numbers"
          ? 0.72
          : style === "caller"
            ? 1.06
            : pMeta.speechPitch;
      utter.volume = Math.max(0.2, Math.min(1, this.volume + 0.25));

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /en/i.test(v.lang) && /(natural|google|david|aria|guy|samantha)/i.test(v.name)) ||
        voices.find((v) => /^en/i.test(v.lang));
      if (preferred) utter.voice = preferred;

      utter.onstart = () => this.setSpeaking(true, false);
      utter.onend = () => this.setSpeaking(false, false);
      utter.onerror = () => this.setSpeaking(false, false);

      this.playRogerBeep();
      window.speechSynthesis.speak(utter);
    } catch {
      this.setSpeaking(false, false);
    }
  }

  public stopSpeech(): void {
    if (this.activeStudioSource) {
      try {
        this.activeStudioSource.stop();
      } catch {
        // already stopped
      }
      this.activeStudioSource = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
    }
    this.setSpeaking(false, false);
  }

  public sampleSpectrum(bands: number): number[] {
    const out = new Array<number>(bands).fill(0);
    if (this.analyser && this.powered) {
      const bins = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(bins);
      const step = Math.max(1, Math.floor(bins.length / bands));
      for (let i = 0; i < bands; i++) {
        let sum = 0;
        for (let j = 0; j < step; j++) {
          sum += bins[Math.min(bins.length - 1, i * step + j)] ?? 0;
        }
        out[i] = Math.min(1, (sum / step / 255) * 1.95);
      }
    }

    // Only synthesize visual formant bars for browser Web Speech (Fish Audio studio MP3 already drives real FFT!)
    if (this.speaking && !this.studioVoicePlaying) {
      const t = performance.now() / 1000;
      for (let i = 0; i < bands; i++) {
        const formant = Math.exp(-Math.pow((i - bands * 0.36) / (bands * 0.28), 2));
        const pulse =
          0.35 +
          0.35 * Math.abs(Math.sin(t * 7.5 + i * 0.7)) +
          0.25 * Math.abs(Math.cos(t * 13.2 - i * 0.4));
        out[i] = Math.max(out[i], Math.min(1, formant * pulse * 1.15));
      }
    }
    return out;
  }

  public dispose(): void {
    this.stopSequencer();
    if (this.tunnelTimer !== null) {
      window.clearInterval(this.tunnelTimer);
      this.tunnelTimer = null;
    }
    this.stopSpeech();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
