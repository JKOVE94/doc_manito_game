import { requireParticipantId } from "@/lib/server/auth";
import { badRequest, handle, readJson } from "@/lib/server/http";
import { saveProfile } from "@/lib/server/player";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  if (!body.answers || typeof body.answers !== "object") {
    throw badRequest("프로필 답변 형식이 올바르지 않아요.");
  }
  const answers: Record<number, string> = {};
  for (const [k, v] of Object.entries(body.answers as Record<string, unknown>)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && typeof v === "string") answers[idx] = v;
  }
  const selfiePath = typeof body.selfiePath === "string" ? body.selfiePath : undefined;
  await saveProfile(participantId, answers, selfiePath);
  return { ok: true };
});
