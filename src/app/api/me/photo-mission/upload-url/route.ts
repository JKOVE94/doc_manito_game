import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { getSession } from "@/lib/server/repo";
import { createMissionPhotoUpload } from "@/lib/server/storage";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const contentType = str(body, "contentType", { min: 3, max: 60 });
  const session = await getSession();
  return createMissionPhotoUpload(session.id, participantId, contentType);
});
