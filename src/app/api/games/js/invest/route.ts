import { requireParticipantId } from "@/lib/server/auth";
import { updateJsAllocations } from "@/lib/server/games/js";
import { handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  await updateJsAllocations(participantId, {
    wheat: Number(body.wheat ?? 0),
    livestock: Number(body.livestock ?? 0),
    oil: Number(body.oil ?? 0),
    wine: Number(body.wine ?? 0),
  });
  return { ok: true };
});
