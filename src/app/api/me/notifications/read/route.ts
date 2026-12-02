import { requireParticipantId } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { db, must } from "@/lib/server/supabase";

export const POST = handle(async () => {
  const participantId = await requireParticipantId();
  must(
    await db().from("notifications").update({ is_read: true }).eq("recipient_id", participantId).eq("is_read", false),
    "mark notifications read",
  );
  return { ok: true };
});
