import { requireParticipantId } from "@/lib/server/auth";
import { submitDmSetup } from "@/lib/server/games/dm";
import { handle, readJson, str } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const word = str(body, "forbiddenWord", { min: 1, max: 30 });
  const action = str(body, "forbiddenAction", { min: 1, max: 40 });
  await submitDmSetup(participantId, word, action);
  return { ok: true };
});
