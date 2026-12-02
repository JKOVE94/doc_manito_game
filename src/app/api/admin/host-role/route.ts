import { requireAdmin } from "@/lib/server/auth";
import { setHostRole } from "@/lib/server/admin";
import { badRequest, handle, readJson, str } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  const participantId = str(body, "participantId", { min: 1, max: 60 });
  if (typeof body.isHost !== "boolean") throw badRequest("isHost 값이 필요해요.");
  await setHostRole(participantId, body.isHost);
  return { ok: true };
});
