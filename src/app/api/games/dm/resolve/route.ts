import { requireParticipantId } from "@/lib/server/auth";
import { resolveDmVoteIfExpired } from "@/lib/server/games/dm";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  await requireParticipantId();
  await resolveDmVoteIfExpired();
  return { ok: true };
});
