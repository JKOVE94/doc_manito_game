import { requireParticipantId } from "@/lib/server/auth";
import { saveJsMemo } from "@/lib/server/games/js";
import { handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  const participantId = await requireParticipantId();
  const body = await readJson(req);
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === "string") : [];
  const text = typeof body.body === "string" ? body.body : "";
  const isShared = Boolean(body.isShared);
  await saveJsMemo(participantId, tags, text, isShared);
  return { ok: true };
});
