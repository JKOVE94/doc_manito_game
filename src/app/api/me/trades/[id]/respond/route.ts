import { requireParticipantId } from "@/lib/server/auth";
import { handle, oneOf, readJson } from "@/lib/server/http";
import { respondTrade } from "@/lib/server/trade";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const participantId = await requireParticipantId();
  const { id } = await ctx.params;
  const body = await readJson(req);
  const action = oneOf(body, "action", ["ACCEPT", "REJECT", "CANCEL"] as const);
  await respondTrade(participantId, id, action);
  return { ok: true };
});
