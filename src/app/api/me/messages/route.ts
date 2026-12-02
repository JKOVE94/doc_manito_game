import { requireParticipantId } from "@/lib/server/auth";
import { handle, readJson, str } from "@/lib/server/http";
import { sendDirectMessage } from "@/lib/server/trade";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const toId = str(body, "toId", { min: 1, max: 60 });
  const text = str(body, "body", { min: 1, max: 300 });
  await sendDirectMessage(participantId, toId, text);
  return { ok: true };
});
