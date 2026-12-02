import { requireParticipantId } from "@/lib/server/auth";
import { handle, oneOf, readJson, str } from "@/lib/server/http";
import { claimReward } from "@/lib/server/rewards";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const rewardId = str(body, "rewardId", { min: 1, max: 60 });
  const choice = oneOf(body, "choice", ["ITEM", "HINT"] as const);
  return claimReward(participantId, rewardId, choice);
});
