import { requireParticipantId } from "@/lib/server/auth";
import { askAi } from "@/lib/server/ask";
import { handle, oneOf, readJson, str } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const mode = oneOf(body, "mode", ["DEDUCTION", "COMPARE", "DEFENSE"] as const);
  const question = str(body, "question", { min: 1, max: 120 });
  const compareTargetId = typeof body.compareTargetId === "string" ? body.compareTargetId : null;
  return askAi(participantId, mode, question, compareTargetId);
});
