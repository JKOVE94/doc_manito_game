import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { attemptCapture } from "@/lib/server/player";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const guessedId = str(body, "guessedId", { min: 1, max: 60 });
  const photoPath = str(body, "photoPath", { min: 1, max: 300 });
  return attemptCapture(participantId, guessedId, photoPath);
});
