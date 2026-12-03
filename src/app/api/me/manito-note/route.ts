import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { sendManitoNote } from "@/lib/server/player";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const message = str(body, "message", { min: 1, max: 150 });
  return sendManitoNote(participantId, message);
});
