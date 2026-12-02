import { requireAdmin } from "@/lib/server/auth";
import { resetGame } from "@/lib/server/admin";
import { badRequest, handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const body = await readJson(req);
  if (body.confirm !== "RESET") throw badRequest("확인 문구 'RESET'을 입력해 주세요.");
  await resetGame(Boolean(body.keepParticipants));
  return { ok: true };
});
