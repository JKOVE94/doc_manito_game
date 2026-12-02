import { requireAdmin } from "@/lib/server/auth";
import { finishGame } from "@/lib/server/admin";
import { handle } from "@/lib/server/http";

export const POST = handle(async () => {
  await requireAdmin();
  await finishGame();
  return { ok: true };
});
