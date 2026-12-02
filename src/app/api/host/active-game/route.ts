import { requireHostOrAdmin } from "@/lib/server/auth";
import { setActiveGame } from "@/lib/server/host";
import { handle, oneOf, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireHostOrAdmin();
  const body = await readJson(req);
  const activeGame = oneOf(body, "activeGame", ["NONE", "DANGEROUS_MANITO", "JOSEPH_STOREHOUSE"] as const);
  await setActiveGame(activeGame);
  return { ok: true };
});
