import { requireAdmin } from "@/lib/server/auth";
import { grantManitoHintsForTest, grantTestWinnerReward, runBotTestActions } from "@/lib/server/admin";
import { handle, oneOf, readJson, str } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  const action = oneOf(body, "action", ["BOTS_ACT", "GRANT_MANITO_HINTS", "GRANT_WINNER_REWARD"] as const);
  if (action === "BOTS_ACT") {
    return runBotTestActions();
  }
  const participantId = str(body, "participantId", { min: 1, max: 60 });
  if (action === "GRANT_MANITO_HINTS") {
    return grantManitoHintsForTest(participantId);
  }
  return grantTestWinnerReward(participantId);
});
