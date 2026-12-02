import { requireHostOrAdmin } from "@/lib/server/auth";
import { startDmRound } from "@/lib/server/games/dm";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  await requireHostOrAdmin();
  const round = await startDmRound();
  return { ok: true, roundId: round.id, roundNo: round.round_no };
});
