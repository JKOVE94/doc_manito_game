import { MAX_PARTICIPANTS } from "@/lib/config";
import { requireAdmin } from "@/lib/server/auth";
import { createBots } from "@/lib/server/admin";
import { handle, int, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  const count = int(body, "count", 1, MAX_PARTICIPANTS);
  await createBots(count);
  return { ok: true };
});
