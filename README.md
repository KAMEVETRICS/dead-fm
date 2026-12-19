# DeadAir FM (`DEADAIR-9400R`)

**Live Demo:** [https://dead-fm.vercel.app/](https://dead-fm.vercel.app/)

**A minimalist Light & Dark FM radio tuner where OpenUI Lang renders live broadcast interfaces AND programs a real Web Audio synthesizer & CW Morse beacon, powered by 4 live Monid providers.**

Built from scratch for the **Burn The Chat · OpenUI Buildathon** (**Track 3: Wildcard / Playing with Fire** + **Best Use of Monid** bonus award).

## Why This Exists

Chat windows are silent, flat boxes of prose. **DeadAir FM** replaces the chat box with a Braun / Swiss minimalist FM radio tuner in both **Light Mode** and **Dark Mode**:

- **Drag or click the tall vertical FM ruler (`87.5` - `108.0 MHz`)** with its signal-red bullseye needle (or tap the circular **`⏪`** / **`▶`** / **`⏩`** transport controls and `←`/`→` arrow keys) through **real Web Audio API FM static hiss and carrier heterodyne whistle**.
- **Lock onto 6 licensed FM presets + 6 hidden `DX` ionospheric skip stations** powered by **4 live Monid providers** (`tinyfish`, `defillama`, `sft`, and opt-in `fishaudio` studio DJ voices).
- **OpenUI Lang drives both the broadcast stage AND the live Web Audio synthesizer**: every station emits a custom `StationAudioCue` module that programs a live Web Audio soundtrack bed (`wire-teletype`, `midnight-synth`, `ticker-pulse`, `rain-highway`, `numbers-chime`) plus a real `740 Hz` CW International Morse code beacon, sculpted in real time by your **`VOL` / `BASS` / `MID` / `TREB`** rotary knobs (`⋮`) and **`LOUD`** Fletcher-Munson contour switch.
- **Zero dead wait**: the millisecond Monid locks (~3s), a live **RDS Wire Intercept Teletype** streams real incoming headlines, quotes, or callers while OpenUI Lang compiles the interactive broadcast cards.
- **Record physical C-90 mixtapes (`● REC`)**: save any live OpenUI Lang + Monid broadcast to the **C-90 Tape Rack** (`☰`, `localStorage` using `@openuidev/react-lang`'s `buildMessage` format) for instant zero-cost offline replay or `.openui` tape export.
- **Search any frequency, topic, `r/subreddit`, or URL right in the top bar** to spin onto a live Pirate Frequency (`PIR8-FM`), or open **`⋮`** for **`LOUD`**, **`DRIVE`** (windshield rain + highway overpass tunnel FM multipath fade), **`AUTO`** (hands-free DJ announcements), Persona switcher (`DJ` / `WIRE` / `NUM` / `AM`), and **`REL`** (anti-theft detachable faceplate revealing the bare DIN cage and blinking red security LED).

## Station Bandplan (Live Monid Carriers)

### Local Presets (`1` - `6`, `$0.00/call`)

| Preset | Frequency | Call Sign | Format | Live Monid Provider & Endpoint |
| :---: | :---: | :--- | :--- | :--- |
| `1` | `88.5 MHz` | `WIRE-FM` | Midnight World Wire | `tinyfish /free/search` (`domain_type: "news"`) |
| `2` | `91.3 MHz` | `KHNP-FM` | Signal & Papers | `tinyfish /free/search` (HN, GitHub & `research_paper`) |
| `3` | `94.7 MHz` | `KTAP-FM` | Tape & Tickers | `defillama /free/prices/current/{coins}` + `/free/chart/{coins}` |
| `4` | `98.1 MHz` | `KLAT-FM` | 2 AM Call-In Line | `sft /free/reddit/subreddit-posts` (`r/AskReddit`) |
| `5` | `101.9 MHz` | `KXTR-FM` | Chatter Scanner | `sft /free/x/search` |
| `6` | `105.5 MHz` | `KPUL-FM` | Midnight Viral Radar | `sft /free/tiktok/search` |

### DX Ionospheric Skip Band (`DX` switch, `$0.00/call`) & Pirate / Studio Carriers

- **`89.9 DX-ORBT`** (Deep Space & Astronomy), **`92.9 DX-CODE`** (Show HN / Indie Drops), **`96.3 DX-FACT`** (`r/todayilearned`), **`99.7 DX-SHWR`** (`r/Showerthoughts`), **`103.5 DX-SILC`** (`r/hardware`), and **`107.1 UVB-76X`** (Cryptography & Quantum Numbers Station).
- **`CB CALL-IN` (`PIR8-FM`)**: Punch in any topic, `r/<subreddit>`, or URL (`tinyfish /free/fetch`), or patch any live endpoint discovered inside the **Monid Band Scanner (`/v1/discover` + `/v1/inspect`)**.
- **`STUDIO DJ · MONID` (Opt-in)**: Synthesizes a lifelike studio DJ voice clip via `fishaudio /text-to-speech` (`s3-pro`, ~$0.002-$0.003/clip, 45-min cache) and routes the MP3 directly through the car stereo's real Web Audio FM vocal filter, 3-band EQ, `LOUD` contour, and live 16-band FFT spectrum analyzer.

## Custom OpenUI Lang Library (`deadair-fm`)

Standalone OpenUI Lang library defined in [`src/lib/radio-library.tsx`](src/lib/radio-library.tsx) and compiled to [`src/generated/spec.json`](src/generated/spec.json) via `@openuidev/cli`:

- **12 custom VFD + hardware components:** `BroadcastDeck` (root), `StationAudioCue` (live Web Audio soundtrack & CW Morse controller), `OnAirBulletin`, `CallerLine`, `TickerTape`, `TickerReading` (SVG oscilloscope sparklines), `SignalAnalyzer`, `SignalBar`, `CallInPoll`, `PirateDispatch`, `DialJumpStrip`, and `DialJump`.
- **7 custom OpenUI actions:** `ApplyAudioCue`, `PlayMorse`, `SpeakSegment`, `SpeakStudioVoice`, `TuneTopic`, `HopFrequency`, and `OpenDispatch`.
- **OpenUI Cloud Gateway:** Streams through `https://api.thesys.dev/v1` (`google/gemini-4-hydrogen-free`) with `generateSystemPrompt({ cloud: true, library, promptOptions, instructions })` for real-time streaming error correction.

## Verified Live Test Examples

All end-to-end flows below were verified live in Light and Dark mode with zero console, hydration, or OpenUI parse errors:

1. **Preset 1 (`88.5 MHz WIRE-FM`)**: Locked via `tinyfish /free/search` (`HTTP 200`, `$0.0000`), displayed live RDS Wire Intercept Teletype preview mid-stream, and rendered interactive news dispatches with `StationAudioCue` (`CW MORSE`).
2. **Preset 3 (`94.7 MHz KTAP-FM`)**: Locked via `defillama /free/prices/current/{coins}` + `defillama /free/chart/{coins}` (`HTTP 200`, `$0.0000`) in `12.0s`, streaming a symmetric 3x2 live oscilloscope grid (`BTC`, `ETH`, `SOL`, `DOGE`, `SUI`, `AVAX`), segmented intensity bars, and an interactive Call-In Poll.
3. **Studio DJ Voice (`STUDIO DJ · MONID`)**: Executed `fishaudio /text-to-speech` (`s3-pro` MP3, `165 KB`, `HTTP 200`, `5.9s`, `$0.0018`), piped through the Web Audio FM vocal filter, 3-band EQ, and live level visualizer, and logged directly into Monid Receipts.
4. **DX Skip (`107.1 MHz UVB-76X`) & Pirate Call-In (`r/Showerthoughts`)**: Unlocked 6 hidden DX stations via `DX` (`tinyfish` & `sft`, `$0.0000`) and verified offline C-90 tape recording (`REC`), C-90 Tape Rack replay, and `REL` anti-theft faceplate detach.

## Controls & Keyboard Shortcuts

- **`1` - `6`**: Jump to FM presets 1 through 6
- **`ArrowLeft` / `ArrowRight`** (or drag/click the vertical FM ruler): Sweep the dial in `0.2 MHz` steps through live static
- **`S`**: Auto-seek to the next station carrier (scans all 12 stations when `DX` is enabled)
- **`D`**: Toggle `DX` Ionospheric Skip band (+6 distant stations)
- **`L`**: Toggle `LOUD` Fletcher-Munson analog loudness contour
- **`M`** (or tap the center circular Play/Pause button): Toggle real Web Audio API FM static, OpenUI synth bed, and audio power
- **`E`** (or tap `☰`): Open the Cassette & Monid Drawer (`Monid Receipts`, `C-90 Tape Rack`, `Band Scanner`, `OpenUI Lang Tape`)
- **`⋮`**: Open the Tone & Hardware Console (`VOL`, `BASS`, `MID`, `TREB` rotary knobs, Persona, `LOUD`, `DRIVE`, `AUTO`, and `REL` anti-theft detach)

## Quick Start

```bash
git clone https://github.com/KAMEVETRICS/dead-fm.git
cd dead-fm
npm install
cp .env.example .env
# Add THESYS_API_KEY and MONID_API_KEY to .env
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or try it live at [https://dead-fm.vercel.app/](https://dead-fm.vercel.app/)), tap the center circular **Play** button (or press `M`), flip **Light / Dark mode**, and drag the red needle across the FM dial.

## Architecture

- [`src/lib/bandplan.ts`](src/lib/bandplan.ts): Local + DX FM bandplan (`87.5` - `108.0 MHz`), carrier lock physics, persona profiles, and pirate frequency allocator
- [`src/lib/monid-radio.ts`](src/lib/monid-radio.ts): Server-only Monid REST client (`/v1/discover`, `/v1/inspect`, `/v1/run`, `/v1/runs/:id`), multi-provider station receivers, wire previews, and Fish Audio `s3-pro` TTS helper
- [`src/lib/radio-library.tsx`](src/lib/radio-library.tsx): Custom OpenUI Lang broadcast + hardware audio component library and ActionPlan dispatchers
- [`src/lib/tape-rack.ts`](src/lib/tape-rack.ts): Local C-90 mixtape persistence store for offline OpenUI Lang playback
- [`src/app/api/broadcast/route.ts`](src/app/api/broadcast/route.ts): SSE streaming route pairing Monid pre-ingestion + instant `wire_preview` with OpenUI Cloud Gateway
- [`src/app/api/studio-voice/route.ts`](src/app/api/studio-voice/route.ts): Opt-in Monid Fish Audio `s3-pro` studio voice endpoint with 240-char safety cap and 45-min cache
- [`src/app/api/scanner/route.ts`](src/app/api/scanner/route.ts): Live Monid catalog discovery and schema inspection route
- [`src/lib/fm-audio.ts`](src/lib/fm-audio.ts): Real-time Web Audio FM static/heterodyne/EQ/LOUD/DRIVE synthesizer, OpenUI `StationAudioCue` step sequencer, CW Morse keyer, FFT analyser, and radio-filtered MP3 playback
- [`src/components/car-stereo.tsx`](src/components/car-stereo.tsx): Minimalist Light & Dark Swiss FM radio tuner UI, collapsible Tone/Hardware console, anti-theft DIN cage, and OpenUI `<Renderer />` host
