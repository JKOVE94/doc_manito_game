import { requireParticipantId } from "@/lib/server/auth";
import { confirmJsInvestment } from "@/lib/server/games/js";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  const participantId = await requireParticipantId();
  await confirmJsInvestment(participantId);
  return { ok: true };
});
