import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { useItem } from "@/lib/server/rewards";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const itemId = str(body, "itemId", { min: 1, max: 60 });
  const targetId = typeof body.targetId === "string" ? body.targetId : undefined;
  const returnCardId = typeof body.returnCardId === "string" ? body.returnCardId : undefined;
  return useItem(participantId, itemId, { targetId, returnCardId });
});
