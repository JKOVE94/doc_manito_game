import "server-only";
import {
  AGE_OPTIONS,
  AI_BASE_CREDITS,
  CAPTURE_BASE_COOLDOWN_MIN,
  CAPTURE_KEEP_RATIO,
  CAPTURE_MAX_REQUIRED_HINTS,
  CAPTURE_REQUIRED_HINTS,
  CAPTURE_SUCCESS_COOLDOWN_MIN,
  MAX_PARTICIPANTS,
  PROFILE_QUESTIONS,
} from "@/lib/config";
import { hashPin, setParticipantCookie, verifyPin } from "./auth";
import { badRequest, conflict, forbidden, unauthorized } from "./http";
import {
  bump,
  getParticipant,
  getSession,
  grantReward,
  leaderOf,
  listParticipants,
  notify,
  originalTargetIdOf,
  shuffle,
  teamMemberIds,
  type ManitoLinkRow,
  type ParticipantRow,
  type PhotoMissionRow,
} from "./repo";
import { downloadPhotoBase64, missionPhotoPrefix, selfiePrefix } from "./storage";
import { generateJson } from "./gemini";
import { db, must, mustOne } from "./supabase";

const PIN_RE = /^\d{4}$/;

export async function joinOrLogin(rawName: string, pin: string) {
  const name = rawName.trim();
  if (name.length < 1 || name.length > 20) throw badRequest("이름은 1~20자로 입력해 주세요.");
  if (!PIN_RE.test(pin)) throw badRequest("PIN은 숫자 4자리여야 해요.");

  const session = await getSession();
  const existing = must(
    await db().from("participants").select("*").eq("session_id", session.id).eq("name", name).maybeSingle(),
    "find participant",
  ) as ParticipantRow | null;

  if (existing) {
    if (existing.locked_until && Date.parse(existing.locked_until) > Date.now()) {
      const remainMin = Math.ceil((Date.parse(existing.locked_until) - Date.now()) / 60_000);
      throw unauthorized(`PIN 입력 실패가 많아 ${remainMin}분간 잠겼어요.`);
    }
    const ok = await verifyPin(pin, existing.pin_hash);
    if (!ok) {
      const fails = existing.failed_pin_attempts + 1;
      const lockedUntil = fails >= 5 ? new Date(Date.now() + 5 * 60_000).toISOString() : null;
      must(
        await db()
          .from("participants")
          .update({ failed_pin_attempts: fails >= 5 ? 0 : fails, locked_until: lockedUntil })
          .eq("id", existing.id),
        "update pin fails",
      );
      throw unauthorized(fails >= 5 ? "PIN을 5번 틀려 5분간 잠겼어요." : `PIN이 올바르지 않아요. (${fails}/5)`);
    }
    if (existing.failed_pin_attempts > 0 || existing.locked_until) {
      must(
        await db()
          .from("participants")
          .update({ failed_pin_attempts: 0, locked_until: null })
          .eq("id", existing.id),
        "clear pin fails",
      );
    }
    await setParticipantCookie(existing.id);
    return { id: existing.id, name: existing.name, isNew: false };
  }

  if (session.status !== "READY") {
    throw forbidden("이미 게임이 시작되어 새로 입장할 수 없어요. 기존 이름+PIN으로 재입장해 주세요.");
  }

  const all = await listParticipants(session.id);
  if (all.length >= MAX_PARTICIPANTS) {
    throw conflict(`최대 인원(${MAX_PARTICIPANTS}명)이 가득 찼어요.`);
  }

  const created = mustOne(
    await db()
      .from("participants")
      .insert({
        session_id: session.id,
        name,
        pin_hash: await hashPin(pin),
        ai_credits: AI_BASE_CREDITS,
      })
      .select("id, name")
      .single(),
    "create participant",
  ) as { id: string; name: string };

  await setParticipantCookie(created.id);
  await bump(session.id);
  return { id: created.id, name: created.name, isNew: true };
}

export async function saveProfile(
  participantId: string,
  answers: Record<number, string>,
  selfiePath?: string | null,
) {
  const session = await getSession();
  if (session.status !== "READY") throw conflict("게임 시작 후에는 프로필을 수정할 수 없어요.");
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  const rows: Array<{ session_id: string; participant_id: string; question_index: number; answer: string }> = [];
  for (const q of PROFILE_QUESTIONS) {
    const val = (answers[q.index] ?? "").trim();
    if (!val) continue;
    if (val.length > 100) throw badRequest(`${q.label} 답변은 100자 이내로 입력해 주세요.`);
    if (q.index === 0 && !(AGE_OPTIONS as readonly string[]).includes(val)) {
      throw badRequest("나이대는 제공된 선택지 중에서 골라 주세요.");
    }
    rows.push({
      session_id: session.id,
      participant_id: me.id,
      question_index: q.index,
      answer: val,
    });
  }

  if (rows.length > 0) {
    must(
      await db()
        .from("profile_answers")
        .upsert(rows, { onConflict: "participant_id,question_index" }),
      "upsert profile answers",
    );
  }

  if (selfiePath !== undefined && selfiePath !== null) {
    const prefix = selfiePrefix(session.id, me.id);
    if (!selfiePath.startsWith(prefix)) throw badRequest("올바르지 않은 셀카 경로예요.");
    must(await db().from("participants").update({ selfie_path: selfiePath }).eq("id", me.id), "save selfie path");
  }

  await bump(session.id);
}

export async function setReady(participantId: string, ready: boolean) {
  const session = await getSession();
  if (session.status !== "READY") throw conflict("이미 게임이 시작되었어요.");
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  if (ready) {
    if (!me.selfie_path && !me.is_bot) {
      throw badRequest("먼저 본인 셀카를 촬영해 등록해 주세요!");
    }
    const ans = must(
      await db().from("profile_answers").select("question_index").eq("participant_id", me.id),
      "check profile answers",
    ) as { question_index: number }[];
    if (ans.length < PROFILE_QUESTIONS.length) {
      throw badRequest(`11개 프로필 문항을 모두 작성해 주세요. (${ans.length}/${PROFILE_QUESTIONS.length})`);
    }
  }

  must(await db().from("participants").update({ is_ready: ready }).eq("id", me.id), "set ready");
  await bump(session.id);
}

/**
 * 꼬리잡기 지목(검거) 시도 (사진 선촬영 후 결과 공개):
 * - 내 팀이 보유한 [지목 대상]에 대한 힌트 카드가 (3 + 팀규모/아이템 보정)장 이상이어야 가능
 * - 반드시 지목 대상과 함께 찍은 투샷 인증 사진을 올려야 결과가 판정됨
 * - 오답/면역 시 선형 쿨타임 (1 → 2 → 3 → 4분...) + 내 비밀 마니또에게 알림 (겨자씨 방패 시 차단)
 * - 성공 시: 사진 앨범 기록 + 잡힌 팀 힌트 50% 양도(50% 반납) + 보상/아이템 양도 + 한 팀 결성 + 고리 재연결
 */
export async function attemptCapture(participantId: string, guessedId: string, photoPath: string) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 꼬리잡기를 시도할 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const myLeaderId = leaderOf(me);
  if (me.id !== myLeaderId) {
    const leaderName = all.find((p) => p.id === myLeaderId)?.name ?? "팀 머리";
    throw forbidden(`꼬리잡기(투샷 촬영·지목)는 우리 팀 머리(${leaderName}님)만 시도할 수 있어요!`);
  }
  const myTeamIds = teamMemberIds(all, me.id);
  if (myTeamIds.includes(guessedId)) throw badRequest("나 자신이나 같은 팀원은 지목할 수 없어요.");
  const guessed = all.find((p) => p.id === guessedId);
  if (!guessed) throw badRequest("지목한 참가자를 찾을 수 없어요.");

  const prefix = missionPhotoPrefix(session.id, me.id);
  if (!photoPath.startsWith(prefix)) throw badRequest("올바르지 않은 사진 경로예요.");

  const now = Date.now();
  if (me.guess_cooldown_until && Date.parse(me.guess_cooldown_until) > now) {
    const remainMin = Math.ceil((Date.parse(me.guess_cooldown_until) - now) / 60_000);
    throw conflict(`꼬리잡기 쿨타임 중이에요. ${remainMin}분 후 다시 시도해 주세요.`);
  }

  // 내 팀(리더 기준)을 현재 섬기는 활성 비밀 마니또 찾기
  const activeLinks = must(
    await db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE"),
    "load active links",
  ) as ManitoLinkRow[];

  const recvLink = activeLinks.find((l) => l.receiver_id === myLeaderId);
  if (!recvLink) throw conflict("현재 나를 섬기는 비밀 마니또가 없어요.");
  const actualManito = all.find((p) => p.id === recvLink.giver_id);
  if (!actualManito) throw conflict("비밀 마니또 정보를 찾을 수 없어요.");

  // 필요 힌트 수 검사 (내 팀이 보유한 [지목한 대상]에 대한 카드 수)
  const guessedCards = must(
    await db()
      .from("hint_cards")
      .select("id")
      .eq("session_id", session.id)
      .in("owner_id", myTeamIds)
      .eq("subject_id", guessedId),
    "count guessed hints",
  ) as { id: string }[];

  const baseRequired = Math.min(CAPTURE_MAX_REQUIRED_HINTS, CAPTURE_REQUIRED_HINTS + (myTeamIds.length - 1));
  const required = Math.max(1, baseRequired + me.required_hints_delta);
  if (guessedCards.length < required) {
    throw badRequest(`${guessed.name}님의 힌트 카드가 최소 ${required}장 필요해요! (현재 ${guessedCards.length}장)`);
  }

  // 가벼운 AI 투샷 확인 (2명 이상 함께 찍힌 정상 사진인지 체크; AI 장애 시 현장 진행 막힘 방지를 위해 통과 허용)
  let aiComment = `🤝 ${me.name}님과 ${guessed.name}님이 한 팀(동역자)이 된 순간!`;
  try {
    const img = await downloadPhotoBase64(photoPath);
    if (img) {
      const check = await generateJson<{ pass: boolean; reason: string; comment: string }>({
        system:
          "두 사람이 만나 함께 찍은 즐거운 인증 사진인지 확인하세요. 2명 이상의 사람이 함께 나오면 너그럽게 pass: true로 통과시키고 따뜻한 한 줄 코멘트를 적어 주세요. 완전히 검은 화면이거나 혼자 찍은 사진, 사람 없는 사진만 pass: false로 반려하세요.",
        user: "두 사람이 함께 찍은 꼬리잡기 인증 사진인지 확인해 주세요.",
        images: [{ label: "함께 찍은 인증 사진", mimeType: img.mimeType, data: img.data }],
        schema: {
          type: "object",
          properties: { pass: { type: "boolean" }, reason: { type: "string" }, comment: { type: "string" } },
          required: ["pass", "reason", "comment"],
        },
      });
      if (!check.pass) {
        throw badRequest(`함께 찍은 사진이 아니에요! (${check.reason})`);
      }
      if (check.comment) aiComment = check.comment.slice(0, 200);
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("함께 찍은 사진이 아니에요")) throw e;
    // Gemini 일시 오류 시 현장 진행을 막지 않고 그대로 통과
  }

  // 정답 여부 및 기름부음(면역) 체크
  const isCorrect = guessedId === actualManito.id;
  const isImmune = isCorrect && !!actualManito.immune_until && Date.parse(actualManito.immune_until) > now;

  if (!isCorrect || isImmune) {
    const nextFail = me.fail_count + 1;
    const cooldownMin = CAPTURE_BASE_COOLDOWN_MIN * nextFail + me.extra_cooldown_penalty_min;
    const cooldownUntil = new Date(now + cooldownMin * 60_000).toISOString();

    must(
      await db()
        .from("participants")
        .update({
          fail_count: nextFail,
          guess_cooldown_until: cooldownUntil,
          extra_cooldown_penalty_min: 0,
          hide_fail_alert_once: false,
        })
        .eq("id", me.id),
      "apply capture cooldown",
    );

    const result = isImmune ? "IMMUNE_BLOCKED" : "WRONG";
    must(
      await db().from("capture_logs").insert({
        session_id: session.id,
        catcher_id: me.id,
        guessed_id: guessedId,
        actual_manito_id: actualManito.id,
        result,
        cooldown_min: cooldownMin,
      }),
      "log failed capture",
    );

    if (isImmune) {
      await notify(
        session.id,
        actualManito.id,
        "IMMUNE_DEFENSE",
        `🕊️ 기름부음 효과로 ${me.name}님의 꼬리잡기 지목을 완벽히 방어했습니다!`,
      );
      await bump(session.id);
      return {
        result: "IMMUNE_BLOCKED" as const,
        cooldownMin,
        message: `지목에 실패했어요! (${cooldownMin}분 쿨타임)`,
      };
    }

    if (!me.hide_fail_alert_once) {
      await notify(
        session.id,
        actualManito.id,
        "CAPTURE_MISS_ALERT",
        `⚠️ ${me.name}님이 당신을 추리했지만 빗나갔습니다!`,
      );
    }

    await bump(session.id);
    return {
      result: "WRONG" as const,
      cooldownMin,
      message: `😅 아쉽지만 ${guessed.name}님은 나를 섬기는 마니또가 아니었어요! (${cooldownMin}분 쿨타임)`,
    };
  }

  // ================= 정답! 인증 사진 기록 + 즉시 한 팀 결성 =================
  must(
    await db().from("photo_missions").insert({
      session_id: session.id,
      participant_id: me.id,
      mission_code: `CAPTURE_TOGETHER:${actualManito.id}`,
      requires_target: false,
      opened_at: new Date(now).toISOString(),
      deadline_at: new Date(now + 60 * 60_000).toISOString(),
      photo_path: photoPath,
      status: "PASSED",
      ai_comment: aiComment,
      submitted_at: new Date(now).toISOString(),
    }),
    "record capture together photo",
  );

  const caughtLeaderId = leaderOf(actualManito);
  const caughtTeamIds = teamMemberIds(all, caughtLeaderId);

  // 1. 잡힌 팀의 힌트 카드 중 50%(올림) 양도, 나머지 50% 공용 덱 반납
  const caughtCards = must(
    await db()
      .from("hint_cards")
      .select("id")
      .eq("session_id", session.id)
      .in("owner_id", caughtTeamIds),
    "load caught team hint cards",
  ) as { id: string }[];

  const shuffledCaught = shuffle(caughtCards);
  const keepCount = Math.ceil(shuffledCaught.length * CAPTURE_KEEP_RATIO);
  const keepIds = shuffledCaught.slice(0, keepCount).map((c) => c.id);
  const returnIds = shuffledCaught.slice(keepCount).map((c) => c.id);

  if (keepIds.length > 0) {
    must(
      await db()
        .from("hint_cards")
        .update({ owner_id: myLeaderId, acquired_via: "CAPTURE", is_team_badge: true, updated_at: new Date(now).toISOString() })
        .in("id", keepIds),
      "transfer kept hint cards",
    );
  }
  if (returnIds.length > 0) {
    must(
      await db()
        .from("hint_cards")
        .update({ owner_id: null, acquired_via: "DECK", is_team_badge: false, updated_at: new Date(now).toISOString() })
        .in("id", returnIds),
      "return half hint cards to deck",
    );
  }

  // 2. 미수령 보상 선택권 & 미사용 아이템 전량 양도
  must(
    await db()
      .from("pending_rewards")
      .update({ participant_id: myLeaderId })
      .eq("session_id", session.id)
      .in("participant_id", caughtTeamIds)
      .is("claimed_at", null),
    "transfer pending rewards",
  );
  must(
    await db()
      .from("player_items")
      .update({ owner_id: myLeaderId })
      .eq("session_id", session.id)
      .in("owner_id", caughtTeamIds)
      .is("used_at", null),
    "transfer items",
  );

  // 3. 한 팀 결성 + 짧은 3분 숨고르기 쿨타임
  must(
    await db().from("participants").update({ team_leader_id: myLeaderId }).in("id", caughtTeamIds),
    "merge team",
  );
  const successCooldown = new Date(now + CAPTURE_SUCCESS_COOLDOWN_MIN * 60_000).toISOString();
  must(
    await db()
      .from("participants")
      .update({
        guess_cooldown_until: successCooldown,
        ...(me.required_hints_delta < 0 ? { required_hints_delta: 0 } : {}),
      })
      .in("id", [...myTeamIds, ...caughtTeamIds]),
    "apply brief success cooldown",
  );

  // 4. 고리 재연결
  must(
    await db()
      .from("manito_links")
      .update({ status: "CAPTURED", updated_at: new Date(now).toISOString() })
      .eq("id", recvLink.id),
    "mark captured link",
  );

  const prevLink = activeLinks.find((l) => l.receiver_id === caughtLeaderId && l.id !== recvLink.id);
  let gameFinished = false;
  if (prevLink) {
    must(
      await db()
        .from("manito_links")
        .update({ status: "REASSIGNED", updated_at: new Date(now).toISOString() })
        .eq("id", prevLink.id),
      "mark reassigned link",
    );
    const prevGiver = all.find((p) => p.id === prevLink.giver_id);
    const prevGiverLeader = prevGiver ? leaderOf(prevGiver) : null;
    if (!prevGiver || prevGiverLeader === myLeaderId || caughtTeamIds.includes(prevGiver.id)) {
      gameFinished = true;
    } else {
      must(
        await db().from("manito_links").insert({
          session_id: session.id,
          position: prevLink.position,
          giver_id: prevLink.giver_id,
          receiver_id: myLeaderId,
          status: "ACTIVE",
        }),
        "insert relinked manito",
      );
    }
  } else {
    gameFinished = true;
  }

  must(
    await db().from("capture_logs").insert({
      session_id: session.id,
      catcher_id: me.id,
      guessed_id: actualManito.id,
      actual_manito_id: actualManito.id,
      result: "SUCCESS",
      cooldown_min: CAPTURE_SUCCESS_COOLDOWN_MIN,
    }),
    "log success capture",
  );

  const leaderName = all.find((p) => p.id === myLeaderId)?.name ?? me.name;
  await notify(
    session.id,
    null,
    "CAPTURE_SUCCESS",
    `🎉 동역자 합류 완료! ${me.name}님이 비밀 마니또 ${actualManito.name}님과 인증샷을 찍고 [${leaderName} 팀]으로 하나가 되었습니다!`,
  );

  if (gameFinished) {
    must(await db().from("game_sessions").update({ status: "FINISHED" }).eq("id", session.id), "finish on full capture");
    await notify(session.id, null, "GAME_FINISHED", `🏆 전원 합류 완료! [${leaderName} 팀]이 최종 우승했습니다!`);
  }

  await bump(session.id);
  return {
    result: "SUCCESS" as const,
    caughtName: actualManito.name,
    gameFinished,
    message: `🎉 정답! ${actualManito.name}님이 나를 섬겨준 비밀 마니또입니다! 한 팀(동역자)이 되었습니다! (힌트 ${keepIds.length}장 양도 · ${returnIds.length}장 공용 덱 반납)`,
  };
}

/** 꼬리잡기 2단계: 정체를 알아본 비밀 마니또와 함께 인증 사진을 찍어 올려 최종 팀 결성 */
export async function completeCaptureWithPhoto(participantId: string, missionId: string, photoPath: string) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 팀 결성을 완료할 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const prefix = missionPhotoPrefix(session.id, me.id);
  if (!photoPath.startsWith(prefix)) throw badRequest("올바르지 않은 사진 경로예요.");

  const pm = must(
    await db()
      .from("photo_missions")
      .select("*")
      .eq("id", missionId)
      .eq("participant_id", me.id)
      .eq("status", "OPEN")
      .maybeSingle(),
    "load pending capture mission",
  ) as PhotoMissionRow | null;
  if (!pm || !pm.mission_code.startsWith("CAPTURE_TOGETHER:")) {
    throw conflict("진행 중인 동역자 인증샷 요청을 찾을 수 없어요.");
  }

  const caughtId = pm.mission_code.slice("CAPTURE_TOGETHER:".length);
  const actualManito = all.find((p) => p.id === caughtId);
  if (!actualManito) throw conflict("대상 참가자를 찾을 수 없어요.");

  // 가벼운 AI 투샷 확인 (2명 이상 함께 찍힌 정상 사진인지 체크; AI 장애 시 현장 진행 막힘 방지를 위해 통과 허용)
  let aiComment = `🤝 ${me.name}님과 ${actualManito.name}님이 한 팀(동역자)이 된 순간!`;
  try {
    const img = await downloadPhotoBase64(photoPath);
    if (img) {
      const check = await generateJson<{ pass: boolean; reason: string; comment: string }>({
        system:
          "두 사람이 만나 함께 찍은 즐거운 인증 사진인지 확인하세요. 2명 이상의 사람이 함께 나오면 너그럽게 pass: true로 통과시키고 따뜻한 한 줄 코멘트를 적어 주세요. 완전히 검은 화면이거나 혼자 찍은 사진, 사람 없는 사진만 pass: false로 반려하세요.",
        user: "두 사람이 함께 찍은 동역자 합류 인증 사진인지 확인해 주세요.",
        images: [{ label: "함께 찍은 인증 사진", mimeType: img.mimeType, data: img.data }],
        schema: {
          type: "object",
          properties: { pass: { type: "boolean" }, reason: { type: "string" }, comment: { type: "string" } },
          required: ["pass", "reason", "comment"],
        },
      });
      if (!check.pass) {
        throw badRequest(`함께 찍은 사진이 아니에요! (${check.reason})`);
      }
      if (check.comment) aiComment = check.comment.slice(0, 200);
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("함께 찍은 사진이 아니에요")) throw e;
    // Gemini 일시 오류 시 현장 진행을 막지 않고 그대로 통과
  }

  const now = Date.now();
  const myLeaderId = leaderOf(me);
  if (me.id !== myLeaderId) {
    const leaderName = all.find((p) => p.id === myLeaderId)?.name ?? "팀 머리";
    throw forbidden(`꼬리잡기(투샷 촬영·지목)는 우리 팀 머리(${leaderName}님)만 시도할 수 있어요!`);
  }
  const myTeamIds = teamMemberIds(all, me.id);
  const caughtLeaderId = leaderOf(actualManito);
  const caughtTeamIds = teamMemberIds(all, caughtLeaderId);

  const activeLinks = must(
    await db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE"),
    "load active links for complete",
  ) as ManitoLinkRow[];
  const recvLink = activeLinks.find((l) => l.receiver_id === myLeaderId && l.giver_id === actualManito.id);

  // 인증 사진 통과 & 포토 앨범 기록
  must(
    await db()
      .from("photo_missions")
      .update({
        photo_path: photoPath,
        status: "PASSED",
        ai_comment: aiComment,
        submitted_at: new Date(now).toISOString(),
      })
      .eq("id", pm.id),
    "pass capture photo mission",
  );

  // 1. 잡힌 팀의 힌트 카드 중 50%(올림) 양도, 나머지 50% 공용 덱 반납
  const caughtCards = must(
    await db()
      .from("hint_cards")
      .select("id")
      .eq("session_id", session.id)
      .in("owner_id", caughtTeamIds),
    "load caught team hint cards",
  ) as { id: string }[];

  const shuffledCaught = shuffle(caughtCards);
  const keepCount = Math.ceil(shuffledCaught.length * CAPTURE_KEEP_RATIO);
  const keepIds = shuffledCaught.slice(0, keepCount).map((c) => c.id);
  const returnIds = shuffledCaught.slice(keepCount).map((c) => c.id);

  if (keepIds.length > 0) {
    must(
      await db()
        .from("hint_cards")
        .update({ owner_id: myLeaderId, acquired_via: "CAPTURE", is_team_badge: true, updated_at: new Date(now).toISOString() })
        .in("id", keepIds),
      "transfer kept hint cards",
    );
  }
  if (returnIds.length > 0) {
    must(
      await db()
        .from("hint_cards")
        .update({ owner_id: null, acquired_via: "DECK", is_team_badge: false, updated_at: new Date(now).toISOString() })
        .in("id", returnIds),
      "return half hint cards to deck",
    );
  }

  // 2. 미수령 보상 선택권 & 미사용 아이템 전량 양도
  must(
    await db()
      .from("pending_rewards")
      .update({ participant_id: myLeaderId })
      .eq("session_id", session.id)
      .in("participant_id", caughtTeamIds)
      .is("claimed_at", null),
    "transfer pending rewards",
  );
  must(
    await db()
      .from("player_items")
      .update({ owner_id: myLeaderId })
      .eq("session_id", session.id)
      .in("owner_id", caughtTeamIds)
      .is("used_at", null),
    "transfer items",
  );

  // 3. 한 팀 결성 + 짧은 3분 숨고르기 쿨타임
  must(
    await db().from("participants").update({ team_leader_id: myLeaderId }).in("id", caughtTeamIds),
    "merge team",
  );
  const successCooldown = new Date(now + CAPTURE_SUCCESS_COOLDOWN_MIN * 60_000).toISOString();
  must(
    await db()
      .from("participants")
      .update({
        guess_cooldown_until: successCooldown,
        ...(me.required_hints_delta < 0 ? { required_hints_delta: 0 } : {}),
      })
      .in("id", [...myTeamIds, ...caughtTeamIds]),
    "apply brief success cooldown",
  );

  // 4. 고리 재연결
  if (recvLink) {
    must(
      await db()
        .from("manito_links")
        .update({ status: "CAPTURED", updated_at: new Date(now).toISOString() })
        .eq("id", recvLink.id),
      "mark captured link",
    );
  }

  const prevLink = activeLinks.find((l) => l.receiver_id === caughtLeaderId && l.id !== recvLink?.id);
  let gameFinished = false;
  if (prevLink) {
    must(
      await db()
        .from("manito_links")
        .update({ status: "REASSIGNED", updated_at: new Date(now).toISOString() })
        .eq("id", prevLink.id),
      "mark reassigned link",
    );
    const prevGiver = all.find((p) => p.id === prevLink.giver_id);
    const prevGiverLeader = prevGiver ? leaderOf(prevGiver) : null;
    if (!prevGiver || prevGiverLeader === myLeaderId || caughtTeamIds.includes(prevGiver.id)) {
      gameFinished = true;
    } else {
      must(
        await db().from("manito_links").insert({
          session_id: session.id,
          position: prevLink.position,
          giver_id: prevLink.giver_id,
          receiver_id: myLeaderId,
          status: "ACTIVE",
        }),
        "insert relinked manito",
      );
    }
  } else {
    gameFinished = true;
  }

  must(
    await db().from("capture_logs").insert({
      session_id: session.id,
      catcher_id: me.id,
      guessed_id: actualManito.id,
      actual_manito_id: actualManito.id,
      result: "SUCCESS",
      cooldown_min: CAPTURE_SUCCESS_COOLDOWN_MIN,
    }),
    "log success capture",
  );

  const leaderName = all.find((p) => p.id === myLeaderId)?.name ?? me.name;
  await notify(
    session.id,
    null,
    "CAPTURE_SUCCESS",
    `🎉 동역자 합류 완료! ${me.name}님이 비밀 마니또 ${actualManito.name}님과 인증샷을 찍고 [${leaderName} 팀]으로 하나가 되었습니다!`,
  );

  if (gameFinished) {
    must(await db().from("game_sessions").update({ status: "FINISHED" }).eq("id", session.id), "finish on full capture");
    await notify(session.id, null, "GAME_FINISHED", `🏆 전원 합류 완료! [${leaderName} 팀]이 최종 우승했습니다!`);
  }

  await bump(session.id);
  return {
    result: "SUCCESS" as const,
    caughtName: actualManito.name,
    gameFinished,
    message: `🎉 ${actualManito.name}님과 함께 인증샷 완료! 한 팀이 되었습니다! (힌트 ${keepIds.length}장 양도 · ${returnIds.length}장 공용 덱 반납)`,
  };
}

/** 마니또 메시지 발송 (TO_TARGET: 내가 섬기는 친구에게 익명 응원 / TO_MANITO: 나를 섬기는 비밀 마니또에게 메시지) */
export async function sendManitoNote(
  participantId: string,
  rawMessage: string,
  direction: "TO_TARGET" | "TO_MANITO" = "TO_TARGET",
) {
  const text = rawMessage.trim();
  if (!text || text.length > 150) throw badRequest("메시지는 1~150자로 입력해 주세요.");

  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 메시지를 보낼 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const myLeaderId = leaderOf(me);
  const allLinks = must(
    await db().from("manito_links").select("*").eq("session_id", session.id),
    "load links for note",
  ) as ManitoLinkRow[];
  const activeLinks = allLinks.filter((l) => l.status === "ACTIVE");

  if (direction === "TO_MANITO") {
    const recvLink = activeLinks.find((l) => l.receiver_id === myLeaderId);
    const myManito = recvLink ? all.find((p) => p.id === recvLink.giver_id) : null;
    if (!myManito) throw conflict("현재 나를 섬기는 비밀 마니또가 없어요.");

    await notify(session.id, myManito.id, "MANITO_NOTE", `💬 내가 섬기는 친구(${me.name})의 메시지: "${text}"`);
    await notify(session.id, me.id, "MANITO_MSG_SENT", `🎭 내 비밀 마니또에게 보낸 메시지: "${text}"`);
    await bump(session.id);
    return {
      sentCount: 0,
      rewardGranted: false,
      message: "🎭 나를 섬기는 비밀 마니또에게 메시지를 보냈어요!",
    };
  }

  const targetId = originalTargetIdOf(allLinks, me.id);
  const target = targetId ? all.find((p) => p.id === targetId) : null;
  if (!target) throw conflict("현재 섬기는 대상이 없어요.");

  const sentRows = must(
    await db()
      .from("notifications")
      .select("id")
      .eq("session_id", session.id)
      .eq("recipient_id", me.id)
      .eq("kind", "MANITO_NOTE_SENT"),
    "count sent manito notes",
  ) as { id: string }[];

  if (sentRows.length >= 5) {
    throw conflict("익명 응원 쪽지는 게임당 최대 5회까지 보낼 수 있어요.");
  }

  await notify(session.id, target.id, "MANITO_NOTE", `🎭 비밀 마니또의 응원 쪽지: "${text}"`);
  await notify(session.id, me.id, "MANITO_NOTE_SENT", `💌 ${target.name}님에게 익명 응원 쪽지를 보냈어요: "${text}"`);

  const rewardGranted = sentRows.length < 2;
  if (rewardGranted) {
    await grantReward(session.id, me.id, "GENERAL", `마니또 응원 쪽지 보너스 (${sentRows.length + 1}/2)`);
  }

  await bump(session.id);
  return {
    sentCount: sentRows.length + 1,
    rewardGranted,
    message: rewardGranted
      ? `💌 ${target.name}님에게 익명 응원 쪽지를 보냈어요! (보너스 보상 선택권 지급!)`
      : `💌 ${target.name}님에게 익명 응원 쪽지를 보냈어요!`,
  };
}
