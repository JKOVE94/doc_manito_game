import { requireParticipantId } from "@/lib/server/auth";
import { handle, int, readJson, str } from "@/lib/server/http";
import { answerGeneralQuiz } from "@/lib/server/missions";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const quizId = str(body, "quizId", { min: 1, max: 60 });
  const chosenIndex = int(body, "chosenIndex", 0, 3);
  return answerGeneralQuiz(participantId, quizId, chosenIndex);
});
