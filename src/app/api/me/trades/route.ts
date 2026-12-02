import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { createTradeOffer } from "@/lib/server/trade";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const toId = str(body, "toId", { min: 1, max: 60 });
  const offeredCardId = str(body, "offeredCardId", { min: 1, max: 60 });
  const requestedCardId = str(body, "requestedCardId", { min: 1, max: 60 });
  await createTradeOffer(participantId, toId, offeredCardId, requestedCardId);
  return { ok: true };
});
