import { requireAdmin } from "@/lib/server/auth";
import { startGame } from "@/lib/server/admin";
import { handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req).catch(() => ({}));
  await startGame(Boolean((body as Record<string, unknown>).force));
  return { ok: true };
});
