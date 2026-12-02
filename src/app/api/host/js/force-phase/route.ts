import { requireHostOrAdmin } from "@/lib/server/auth";
import { advanceJsPhase } from "@/lib/server/games/js";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  await requireHostOrAdmin();
  await advanceJsPhase(true);
  return { ok: true };
});
