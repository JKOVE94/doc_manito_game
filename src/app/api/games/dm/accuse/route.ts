import { requireParticipantId } from "@/lib/server/auth";
import { accuseDmPlayer } from "@/lib/server/games/dm";
import { handle, oneOf, readJson, str } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const accusedId = str(body, "accusedId", { min: 1, max: 60 });
  const kind = oneOf(body, "kind", ["WORD", "ACTION"] as const);
  await accuseDmPlayer(participantId, accusedId, kind);
  return { ok: true };
});
