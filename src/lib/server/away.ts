import "server-only";
import { AWAY_RETURN_BUFFER_MIN, QUIZ_FIRST_DELAY_MIN } from "@/lib/config";
import { type AwayPeriod, personalDeadline } from "@/lib/game/away";
import { conflict } from "./http";
import { bump, getSession, randInt, type PhotoMissionRow } from "./repo";
import { db, must } from "./supabase";

interface AwayRow {
  participant_id: string;
  started_at: string;
  ended_at: string | null;
}

export function firstQuizAt(now = Date.now()): string {
  const [min, max] = QUIZ_FIRST_DELAY_MIN;
  return new Date(now + randInt(min, max) * 60_000).toISOString();
}

export async function listAwayPeriods(sessionId: string, participantId?: string): Promise<Map<string, AwayPeriod[]>> {
  let q = db().from("away_periods").select("participant_id, started_at, ended_at").eq("session_id", sessionId);
  if (participantId) q = q.eq("participant_id", participantId);
  const rows = must(await q, "list away") as AwayRow[];
  const map = new Map<string, AwayPeriod[]>();
  for (const r of rows) {
    const list = map.get(r.participant_id) ?? [];
    list.push({ startedAt: Date.parse(r.started_at), endedAt: r.ended_at ? Date.parse(r.ended_at) : null });
    map.set(r.participant_id, list);
  }
  return map;
}

export function awaySince(periods: AwayPeriod[] | undefined): string | null {
  const open = periods?.find((p) => p.endedAt === null);
  return open ? new Date(open.startedAt).toISOString() : null;
}

export function photoMissionDeadlineFor(
  m: Pick<PhotoMissionRow, "opened_at" | "deadline_at">,
  periods: AwayPeriod[] | undefined,
  now = Date.now(),
) {
  const r = personalDeadline(
    Date.parse(m.opened_at),
    Date.parse(m.deadline_at),
    periods ?? [],
    now,
    AWAY_RETURN_BUFFER_MIN * 60_000,
  );
  return { deadline: new Date(r.deadline).toISOString(), graceSec: Math.round(r.graceMs / 1000) };
}

export async function setAway(participantId: string, away: boolean, setBy: "SELF" | "ADMIN"): Promise<void> {
  const session = await getSession();
  if (session.status !== "ACTIVE") {
    throw conflict("자리비움은 게임 진행 중에만 설정할 수 있어요.");
  }
  const exists = must(
    await db().from("participants").select("id").eq("id", participantId).eq("session_id", session.id).maybeSingle(),
    "load participant",
  );
  if (!exists) throw conflict("참가자를 찾을 수 없어요.");

  if (away) {
    const { error } = await db()
      .from("away_periods")
      .insert({ session_id: session.id, participant_id: participantId, set_by: setBy });
    if (error?.code === "23505") return;
    if (error) throw new Error(`[db] set away: ${error.message}`);
    must(
      await db().from("general_quizzes").delete().eq("participant_id", participantId).is("answered_at", null),
      "cancel pending quiz",
    );
  } else {
    must(
      await db()
        .from("away_periods")
        .update({ ended_at: new Date().toISOString() })
        .eq("participant_id", participantId)
        .is("ended_at", null),
      "end away",
    );
    must(
      await db().from("participants").update({ next_quiz_at: firstQuizAt() }).eq("id", participantId),
      "reschedule quiz",
    );
  }
  await bump(session.id);
}
