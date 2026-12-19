import OpenAI from "openai";
import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import { z } from "zod";
import specJson from "@/generated/spec.json";
import { radioPromptOptions } from "@/lib/radio-prompt-options";
import {
  ALL_STATIONS,
  FM_MAX,
  FM_MIN,
  PERSONA_META,
  formatFrequency,
  type BroadcastPersona,
  type EqSettings,
} from "@/lib/bandplan";
import { receiveStationSignal, type SignalReceipt } from "@/lib/monid-radio";

const DEFAULT_MODEL = "google/gemini-4-hydrogen-free";

const BroadcastRequestSchema = z.object({
  frequency: z.number().min(FM_MIN).max(FM_MAX),
  stationId: z.string().max(64).optional().nullable(),
  customTopic: z.string().max(320).optional().nullable(),
  persona: z
    .enum(["late-night-dj", "wire-anchor", "numbers-station", "am-conspiracy"])
    .default("late-night-dj"),
  eq: z
    .object({
      bass: z.number().min(-6).max(6).default(0),
      mid: z.number().min(-6).max(6).default(0),
      treble: z.number().min(-6).max(6).default(0),
    })
    .default({ bass: 0, mid: 0, treble: 0 }),
  forceRefresh: z.boolean().optional().default(false),
  discoveredOverride: z
    .object({
      provider: z.string().min(1).max(80),
      endpoint: z.string().min(1).max(200),
      body: z.record(z.string(), z.unknown()).optional(),
      queryParams: z.record(z.string(), z.unknown()).optional(),
      pathParams: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

const STATIC_INSTRUCTIONS = [
  "You generate the live VFD screen and soundtrack cue of a 1994 DIN car stereo headunit (DEADAIR-9400R).",
  "Every broadcast MUST be 100% grounded in the real-time Monid wire telemetry provided in the user payload.",
  "Always emit BroadcastDeck as the root statement on line 1, with StationAudioCue as its first child so OpenUI Lang drives the Web Audio synthesizer and CW Morse code beacon.",
  "Use real URLs, real numbers, real usernames, and real headlines from the wire. Never fabricate data.",
  "Keep output tight, punchy, and fast to stream (4-5 modules total).",
  "Reflect the active persona and 3-band hardware EQ (Bass=depth/analysis, Mid=skepticism/edge, Treble=urgency/speed) directly in the broadcast tone and moodLabel.",
].join(" ");

const cachedSystemPrompt = generateSystemPrompt({
  cloud: true,
  library: specJson as unknown as LibrarySpec,
  promptOptions: radioPromptOptions,
  instructions: STATIC_INSTRUCTIONS,
});

function describeEqMood(persona: BroadcastPersona, eq: EqSettings): string {
  const parts: string[] = [PERSONA_META[persona].label];
  if (eq.bass >= 2) parts.push(`BASS +${eq.bass}dB (DEEP)`);
  else if (eq.bass <= -2) parts.push(`BASS ${eq.bass}dB (LIGHT)`);
  if (eq.mid >= 2) parts.push(`MID +${eq.mid}dB (SKEPTICAL)`);
  else if (eq.mid <= -2) parts.push(`MID ${eq.mid}dB (CHILL)`);
  if (eq.treble >= 2) parts.push(`TREB +${eq.treble}dB (URGENT)`);
  else if (eq.treble <= -2) parts.push(`TREB ${eq.treble}dB (SLOW)`);
  if (parts.length === 1) parts.push("EQ FLAT");
  return parts.join(" · ");
}

function buildBroadcastUserPayload(args: {
  callSign: string;
  frequency: number;
  stationLabel: string;
  persona: BroadcastPersona;
  eq: EqSettings;
  suggestedVibe: string;
  queryUsed: string;
  wireText: string;
  receipts: SignalReceipt[];
}): string {
  const personaInfo = PERSONA_META[args.persona];
  const moodLabel = describeEqMood(args.persona, args.eq);
  const receiptLines = args.receipts
    .map(
      (r) =>
        `- ${r.provider}${r.endpoint} (${r.status}${r.httpStatus ? ` HTTP ${r.httpStatus}` : ""}, ${r.latencyMs}ms, $${r.costUsd.toFixed(4)})`
    )
    .join("\n");

  return [
    `CARRIER: ${args.callSign} @ ${formatFrequency(args.frequency)} MHz (${args.stationLabel})`,
    `PERSONA: ${personaInfo.label} (${personaInfo.description})`,
    `SUGGESTED AUDIO CUE VIBE: ${args.suggestedVibe}`,
    `EQ DIALS: Bass=${args.eq.bass}dB, Mid=${args.eq.mid}dB, Treble=${args.eq.treble}dB | MOOD: ${moodLabel}`,
    `TARGET: ${args.queryUsed}`,
    `MONID RECEIPTS:\n${receiptLines || "- direct carrier"}`,
    `\nLIVE MONID WIRE (GROUND EVERY FACT HERE):\n${args.wireText}`,
    `\nEmit concise, high-impact OpenUI Lang starting with root = BroadcastDeck(...) now.`,
  ].join("\n");
}

function sseEncode(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 32_768) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let parsedBody: z.infer<typeof BroadcastRequestSchema>;
  try {
    const raw = await request.json();
    parsedBody = BroadcastRequestSchema.parse(raw);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid broadcast request" },
      { status: 400 }
    );
  }

  const apiKey = process.env.THESYS_API_KEY?.trim();
  if (!apiKey) {
    return Response.json(
      { error: "THESYS_API_KEY is missing from server environment." },
      { status: 500 }
    );
  }

  const matchedStation =
    (parsedBody.stationId
      ? ALL_STATIONS.find((s) => s.id === parsedBody.stationId)
      : ALL_STATIONS.find((s) => Math.abs(s.frequency - parsedBody.frequency) <= 0.25)) ?? null;

  const gateway = new OpenAI({
    apiKey,
    baseURL: "https://api.thesys.dev/v1",
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const startedAt = Date.now();
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(sseEncode(event, data));
        } catch {
          // stream already closed
        }
      };

      try {
        send("status", {
          stage: "LOCKING_MONID",
          message: parsedBody.discoveredOverride
            ? `Patching live Monid carrier ${parsedBody.discoveredOverride.provider}${parsedBody.discoveredOverride.endpoint}...`
            : parsedBody.customTopic
              ? `Scanning pirate band ${formatFrequency(parsedBody.frequency)} MHz via Monid...`
              : `Locking ${matchedStation?.callSign ?? "PIR8-FM"} via ${matchedStation?.monidBadge ?? "Monid"}...`,
        });

        const bundle = await receiveStationSignal({
          station: parsedBody.customTopic ? null : matchedStation,
          frequency: parsedBody.frequency,
          customTopic: parsedBody.customTopic ?? undefined,
          forceRefresh: parsedBody.forceRefresh,
          discoveredOverride: parsedBody.discoveredOverride,
          signal: request.signal,
          onReceipt: (receipt) => {
            send("receipt", receipt);
          },
        });

        if (request.signal.aborted) {
          controller.close();
          return;
        }

        // Immediate raw RDS teletype preview so the user sees live Monid data at ~3s with ZERO dead wait!
        send("wire_preview", {
          callSign: bundle.callSign,
          stationLabel: bundle.stationLabel,
          lines: bundle.previewLines,
          receiptCount: bundle.receipts.length,
        });

        send("status", {
          stage: "ON_AIR",
          callSign: bundle.callSign,
          stationLabel: bundle.stationLabel,
          message: `Carrier locked (${bundle.receipts.length} live Monid signal${bundle.receipts.length === 1 ? "" : "s"}). Streaming OpenUI Lang VFD program...`,
        });

        const suggestedVibe =
          parsedBody.persona === "numbers-station"
            ? "numbers-chime"
            : matchedStation?.defaultVibe ?? "midnight-synth";

        const userPrompt = buildBroadcastUserPayload({
          callSign: bundle.callSign,
          frequency: bundle.frequency,
          stationLabel: bundle.stationLabel,
          persona: parsedBody.persona,
          eq: parsedBody.eq,
          suggestedVibe,
          queryUsed: bundle.queryUsed,
          wireText: bundle.formattedWireText,
          receipts: bundle.receipts,
        });

        const completion = await gateway.chat.completions.create(
          {
            model: DEFAULT_MODEL,
            messages: [
              { role: "system", content: cachedSystemPrompt },
              { role: "user", content: userPrompt },
            ],
            stream: true,
          },
          { signal: request.signal }
        );

        let fullResponse = "";
        for await (const chunk of completion) {
          const rawChunk = chunk as unknown as Record<string, unknown>;
          if (rawChunk.error && typeof rawChunk.error === "object") {
            const errObj = rawChunk.error as Record<string, unknown>;
            send("error", {
              type: String(errObj.type ?? "gateway_error"),
              message: String(errObj.message ?? "OpenUI Gateway refused the stream."),
            });
            controller.close();
            return;
          }

          const delta = chunk.choices?.[0]?.delta?.content ?? "";
          if (delta) {
            fullResponse += delta;
            send("delta", { text: delta });
          }
        }

        const totalCostUsd = bundle.receipts.reduce((sum, r) => sum + r.costUsd, 0);
        send("done", {
          callSign: bundle.callSign,
          stationLabel: bundle.stationLabel,
          frequency: bundle.frequency,
          model: DEFAULT_MODEL,
          totalLatencyMs: Date.now() - startedAt,
          totalCostUsd,
          receiptCount: bundle.receipts.length,
          lineCount: fullResponse.split("\n").filter(Boolean).length,
        });
        controller.close();
      } catch (err) {
        if (request.signal.aborted) {
          try {
            controller.close();
          } catch {
            // noop
          }
          return;
        }
        const errRecord = err as { error?: { message?: string; type?: string }; message?: string };
        const message =
          errRecord?.error?.message ??
          (err instanceof Error ? err.message : "Broadcast carrier dropped unexpectedly.");
        const type = errRecord?.error?.type ?? "broadcast_error";
        send("error", { type, message });
        try {
          controller.close();
        } catch {
          // noop
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
