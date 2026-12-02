import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { appealPhotoMission } from "@/lib/server/missions";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const missionId = str(body, "missionId", { min: 1, max: 60 });
  await appealPhotoMission(participantId, missionId);
  return { ok: true };
});
