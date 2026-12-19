import { z } from "zod";
import { discoverMonidBand, inspectMonidEndpoint } from "@/lib/monid-radio";

const ScannerRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("discover"),
    query: z.string().min(1).max(160),
    freeOnly: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.literal("inspect"),
    provider: z.string().min(1).max(80),
    endpoint: z.string().min(1).max(200),
  }),
]);

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const body = ScannerRequestSchema.parse(raw);

    if (body.action === "discover") {
      const tools = await discoverMonidBand(body.query, {
        freeOnly: body.freeOnly,
        limit: 12,
        signal: request.signal,
      });
      return Response.json({ tools });
    }

    const detail = await inspectMonidEndpoint(body.provider, body.endpoint, request.signal);
    return Response.json({ detail });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Monid band scanner error";
    return Response.json({ error: message }, { status: 400 });
  }
}
