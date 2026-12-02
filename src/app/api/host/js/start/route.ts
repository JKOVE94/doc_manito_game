import { requireHostOrAdmin } from "@/lib/server/auth";
import { startJsGame } from "@/lib/server/games/js";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  await requireHostOrAdmin();
  const game = await startJsGame();
  return { ok: true, gameId: game.id, gameNo: game.game_no };
});
