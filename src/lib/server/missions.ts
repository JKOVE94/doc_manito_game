import "server-only";
import {
  GENERAL_QUIZ_BANK,
  PHOTO_MISSIONS,
  PHOTO_MISSION_BREAK_INTERVAL_MIN,
  PHOTO_MISSION_DURATION_MIN,
  PHOTO_MISSION_NORMAL_INTERVAL_MIN,
  QUIZ_ANSWER_SEC,
  QUIZ_INTERVAL_MIN,
} from "@/lib/config";
import { badRequest, conflict, unauthorized } from "./http";
import { generateJson } from "./gemini";
import {
  bump,
  getParticipant,
  getSession,
  grantReward,
  leaderOf,
  listParticipants,
  notify,
  randInt,
  shuffle,
  type GeneralQuizRow,
  type ManitoLinkRow,
  type ParticipantRow,
  type PhotoMissionRow,
  type SessionRow,
} from "./repo";
import { downloadPhotoBase64, missionPhotoPrefix } from "./storage";
import { db, must } from "./supabase";

function nextQuizAt(now = Date.now()): string {
  const [min, max] = QUIZ_INTERVAL_MIN;
  return new Date(now + randInt(min, max) * 60_000).toISOString();
}

export function nextPhotoMissionAt(isBreakTime: boolean, now = Date.now()): string {
  const [min, max] = isBreakTime ? PHOTO_MISSION_BREAK_INTERVAL_MIN : PHOTO_MISSION_NORMAL_INTERVAL_MIN;
  return new Date(now + randInt(min, max) * 60_000).toISOString();
}

/** Lazy 스케줄러: 일반 미션(상식·성경 OX/객관식) 출제 및 만료 처리. 쉬는시간엔 중지. */
export async function ensureGeneralQuiz(
  session: SessionRow,
  me: ParticipantRow,
  isAway: boolean,
): Promise<GeneralQuizRow | null> {
  if (session.status !== "ACTIVE" || isAway) return null;

  const pending = must(
    await db()
      .from("general_quizzes")
      .select("*")
      .eq("participant_id", me.id)
      .is("answered_at", null)
      .maybeSingle(),
    "load pending quiz",
  ) as GeneralQuizRow | null;

  const now = Date.now();
  if (pending) {
    if (Date.parse(pending.expires_at) + 5_000 > now) return pending;
    // 만료 처리
    must(
      await db()
        .from("general_quizzes")
        .update({ answered_at: new Date(now).toISOString(), is_correct: false })
        .eq("id", pending.id)
        .is("answered_at", null),
      "expire quiz",
    );
    must(
      await db().from("participants").update({ next_quiz_at: nextQuizAt(now) }).eq("id", me.id),
      "schedule next quiz after expire",
    );
    return null;
  }

  // 쉬는시간에는 일반 미션을 출제하지 않음 (사진 미션 집중!)
  if (session.is_break_time) return null;
  if (!me.next_quiz_at || Date.parse(me.next_quiz_at) > now) return null;

  const seenRows = must(
    await db().from("general_quizzes").select("quiz_key").eq("participant_id", me.id),
    "load seen quizzes",
  ) as { quiz_key: string }[];
  const seen = new Set(seenRows.map((r) => r.quiz_key));
  const pool = GENERAL_QUIZ_BANK.filter((q) => !seen.has(q.key));
  const picked = pool.length > 0 ? shuffle(pool)[0]! : shuffle(GENERAL_QUIZ_BANK)[0]!;

  const { data, error } = await db()
    .from("general_quizzes")
    .insert({
      session_id: session.id,
      participant_id: me.id,
      quiz_key: picked.key,
      category: picked.category,
      kind: picked.kind,
      question: picked.question,
      options: picked.options,
      answer_index: picked.answerIndex,
      expires_at: new Date(now + QUIZ_ANSWER_SEC * 1000).toISOString(),
    })
    .select("*")
    .single();

  if (error?.code === "23505") return null; // 동시 요청 중복 무시
  if (error) throw new Error(`[db] create general quiz: ${error.message}`);
  return data as GeneralQuizRow;
}

export async function answerGeneralQuiz(participantId: string, quizId: string, chosenIndex: number) {
  const session = await getSession();
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  const quiz = must(
    await db()
      .from("general_quizzes")
      .select("*")
      .eq("id", quizId)
      .eq("participant_id", me.id)
      .maybeSingle(),
    "load quiz",
  ) as GeneralQuizRow | null;
  if (!quiz) throw badRequest("퀴즈를 찾을 수 없어요.");
  if (quiz.answered_at) throw conflict("이미 답을 제출한 퀴즈예요.");

  const now = Date.now();
  const expired = Date.parse(quiz.expires_at) + 5_000 < now;
  const correct = !expired && chosenIndex === quiz.answer_index;

  const { data, error } = await db()
    .from("general_quizzes")
    .update({
      answered_at: new Date(now).toISOString(),
      chosen_index: chosenIndex,
      is_correct: correct,
    })
    .eq("id", quiz.id)
    .is("answered_at", null)
    .select("id");
  if (error) throw new Error(`[db] answer quiz: ${error.message}`);
  if (!data || data.length === 0) throw conflict("이미 처리된 퀴즈예요.");

  must(
    await db().from("participants").update({ next_quiz_at: nextQuizAt(now) }).eq("id", me.id),
    "schedule next quiz",
  );

  if (correct) {
    await grantReward(session.id, me.id, "GENERAL", "일반 미션 정답 보상");
    if (me.mission_boost_until && Date.parse(me.mission_boost_until) > now) {
      await grantReward(session.id, me.id, "GENERAL", "축복의 나팔 보너스");
    }
  }

  await bump(session.id);
  return {
    correct,
    expired,
    correctAnswer: quiz.options[quiz.answer_index] ?? "",
  };
}

/** Lazy 스케줄러: 개인별 랜덤 사진 미션 오픈 (쉬는시간엔 집중 오픈!) */
export async function ensurePhotoMission(session: SessionRow, me: ParticipantRow, isAway: boolean): Promise<void> {
  if (session.status !== "ACTIVE" || !session.mission_auto || isAway) return;
  const now = Date.now();
  if (!me.next_photo_mission_at || Date.parse(me.next_photo_mission_at) > now) return;

  const existing = must(
    await db()
      .from("photo_missions")
      .select("mission_code, status, deadline_at")
      .eq("session_id", session.id)
      .eq("participant_id", me.id),
    "list my photo missions",
  ) as Pick<PhotoMissionRow, "mission_code" | "status" | "deadline_at">[];

  // 현재 열려 있는 미션이 이미 2개 이상이면 대기 후 재예약
  const activeOpen = existing.filter((m) => m.status === "OPEN" && Date.parse(m.deadline_at) > now);
  if (activeOpen.length >= 2) {
    must(
      await db()
        .from("participants")
        .update({ next_photo_mission_at: nextPhotoMissionAt(session.is_break_time, now) })
        .eq("id", me.id)
        .eq("next_photo_mission_at", me.next_photo_mission_at),
      "defer photo mission",
    );
    return;
  }

  // 원자적 선점
  const { data: claimed, error } = await db()
    .from("participants")
    .update({ next_photo_mission_at: nextPhotoMissionAt(session.is_break_time, now) })
    .eq("id", me.id)
    .eq("next_photo_mission_at", me.next_photo_mission_at)
    .select("id");
  if (error || !claimed || claimed.length === 0) return;

  const usedCodes = new Set(existing.map((m) => m.mission_code));
  const unseen = PHOTO_MISSIONS.filter((m) => !usedCodes.has(m.code));
  const picked = unseen.length > 0 ? shuffle(unseen)[0]! : shuffle(PHOTO_MISSIONS)[0]!;

  must(
    await db().from("photo_missions").insert({
      session_id: session.id,
      participant_id: me.id,
      mission_code: picked.code,
      requires_target: picked.requiresTarget,
      opened_at: new Date(now).toISOString(),
      deadline_at: new Date(now + PHOTO_MISSION_DURATION_MIN * 60_000).toISOString(),
      status: "OPEN",
    }),
    "open photo mission",
  );
}

/** 사진 미션 제출 + Gemini Vision 기준 셀카 대조 자동 판정 */
export async function submitPhotoMission(participantId: string, missionId: string, photoPath: string) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 미션을 제출할 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const prefix = missionPhotoPrefix(session.id, me.id);
  if (!photoPath.startsWith(prefix)) throw badRequest("올바르지 않은 사진 경로예요.");

  const mission = must(
    await db()
      .from("photo_missions")
      .select("*")
      .eq("id", missionId)
      .eq("participant_id", me.id)
      .maybeSingle(),
    "load photo mission",
  ) as PhotoMissionRow | null;
  if (!mission) throw badRequest("미션을 찾을 수 없어요.");
  if (mission.status === "PASSED") throw conflict("이미 통과한 미션이에요.");

  const def = PHOTO_MISSIONS.find((m) => m.code === mission.mission_code);
  if (!def) throw badRequest("미션 정보를 찾을 수 없어요.");

  // 기준 셀카 & 제출 사진 다운로드
  const submittedImg = await downloadPhotoBase64(photoPath);
  if (!submittedImg) throw badRequest("업로드된 사진을 불러오지 못했어요. 다시 올려 주세요.");

  const images: Array<{ label: string; mimeType: string; data: string }> = [
    { label: "제출된 미션 사진", mimeType: submittedImg.mimeType, data: submittedImg.data },
  ];

  if (me.selfie_path) {
    const selfImg = await downloadPhotoBase64(me.selfie_path);
    if (selfImg) images.push({ label: "기준 인물 A (제출자 본인)", mimeType: selfImg.mimeType, data: selfImg.data });
  }

  if (def.requiresTarget) {
    const activeLinks = must(
      await db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE"),
      "load links for photo",
    ) as ManitoLinkRow[];
    const giveLink = activeLinks.find((l) => l.giver_id === me.id || l.giver_id === leaderOf(me));
    const target = giveLink ? all.find((p) => p.id === giveLink.receiver_id) : null;
    if (target?.selfie_path) {
      const targetImg = await downloadPhotoBase64(target.selfie_path);
      if (targetImg) images.push({ label: "기준 인물 B (섬기는 대상)", mimeType: targetImg.mimeType, data: targetImg.data });
    }
  }

  const aiResult = await generateJson<{ pass: boolean; reason: string; comment: string }>({
    system: [
      "당신은 즐거운 교회 공동체 파티 게임의 사진 미션 심판 AI입니다.",
      "참가자가 제출한 사진이 미션 조건을 만족하는지 판정하세요.",
      "같은 날 비슷한 복장·헤어스타일로 찍은 기준 셀카가 함께 주어질 수 있습니다.",
      "각도·조명·옆모습 때문에 얼굴이 100% 선명하지 않아도 합리적으로 유사하면 너그럽게 통과(pass: true)시켜 주세요.",
      "단, 완전히 검은 화면·무관한 사진·명백히 조건을 어긴 경우만 반려(pass: false)하고 친절한 이유를 적어 주세요.",
      "comment에는 파티 앨범에 남길 재치 있고 따뜻한 한국어 한 줄 감상평을 적어 주세요.",
    ].join("\n"),
    user: `미션 제목: ${def.title}\n미션 설명: ${def.description}\n판정 기준: ${def.aiCriteria}`,
    images,
    schema: {
      type: "object",
      properties: {
        pass: { type: "boolean" },
        reason: { type: "string" },
        comment: { type: "string" },
      },
      required: ["pass", "reason", "comment"],
    },
  });

  const now = Date.now();
  const nextStatus = aiResult.pass ? "PASSED" : "REJECTED";
  must(
    await db()
      .from("photo_missions")
      .update({
        photo_path: photoPath,
        status: nextStatus,
        ai_reason: aiResult.reason.slice(0, 200),
        ai_comment: aiResult.comment.slice(0, 200),
        submitted_at: new Date(now).toISOString(),
      })
      .eq("id", mission.id),
    "update photo mission result",
  );

  if (aiResult.pass) {
    await grantReward(session.id, me.id, "SPECIAL", `사진 미션 통과: ${def.title}`);
    if (me.mission_boost_until && Date.parse(me.mission_boost_until) > now) {
      await grantReward(session.id, me.id, "GENERAL", "축복의 나팔 보너스");
    }
  }

  await bump(session.id);
  return { pass: aiResult.pass, reason: aiResult.reason, comment: aiResult.comment };
}

/** AI 오판 시 관리자 이의제기 */
export async function appealPhotoMission(participantId: string, missionId: string) {
  const session = await getSession();
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  const { data, error } = await db()
    .from("photo_missions")
    .update({ status: "APPEALED" })
    .eq("id", missionId)
    .eq("participant_id", me.id)
    .eq("status", "REJECTED")
    .select("id");
  if (error) throw new Error(`[db] appeal mission: ${error.message}`);
  if (!data || data.length === 0) throw conflict("반려된 미션만 이의제기할 수 있어요.");

  await notify(session.id, me.id, "APPEAL_SENT", "사진 미션 이의제기가 관리자에게 접수되었습니다.");
  await bump(session.id);
}
