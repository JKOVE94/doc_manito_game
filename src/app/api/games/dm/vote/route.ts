import { requireParticipantId } from "@/lib/server/auth";
import { voteDm } from "@/lib/server/games/dm";
import { badRequest, handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  if (typeof body.approve !== "boolean") throw badRequest("찬성/반대 값이 필요해요.");
  await voteDm(participantId, body.approve);
  return { ok: true };
});
