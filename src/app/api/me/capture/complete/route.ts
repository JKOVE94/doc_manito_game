import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { completeCaptureWithPhoto } from "@/lib/server/player";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const missionId = str(body, "missionId", { min: 1, max: 60 });
  const photoPath = str(body, "photoPath", { min: 3, max: 300 });
  return completeCaptureWithPhoto(participantId, missionId, photoPath);
});
