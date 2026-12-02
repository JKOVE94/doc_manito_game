import { requireParticipantId } from "@/lib/server/auth";
import { buyJsInfo } from "@/lib/server/games/js";
import { handle, int, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const level = int(body, "level", 1, 3) as 1 | 2 | 3;
  return buyJsInfo(participantId, level);
});
