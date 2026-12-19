import { z } from "zod";
import { synthesizeStudioVoiceViaMonid } from "@/lib/monid-radio";

const StudioVoiceSchema = z.object({
  text: z.string().min(1).max(260),
  persona: z
    .enum(["late-night-dj", "wire-anchor", "numbers-station", "am-conspiracy"])
    .default("late-night-dj"),
});

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const body = StudioVoiceSchema.parse(raw);

    const result = await synthesizeStudioVoiceViaMonid({
      text: body.text,
      persona: body.persona,
      signal: request.signal,
    });

    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to synthesize Monid studio voice.";
    return Response.json({ error: message }, { status: 400 });
  }
}
