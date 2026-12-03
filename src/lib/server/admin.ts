import "server-only";
import {
  AI_BASE_CREDITS,
  BOT_ANSWER_POOLS,
  HINT_QUESTION_INDICES,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  PROFILE_QUESTIONS,
} from "@/lib/config";
import { buildSingleCycle } from "@/lib/game/cycle";
import { firstQuizAt } from "./away";
import { hashPin } from "./auth";
import { badRequest, conflict } from "./http";
import { nextPhotoMissionAt } from "./missions";
import {
  bump,
  getSession,
  grantReward,
  leaderOf,
  listParticipants,
  notify,
  randInt,
  shuffle,
  type HintCardRow,
  type ManitoLinkRow,
  type ParticipantRow,
  type TradeOfferRow,
} from "./repo";
import { deleteSessionPhotos } from "./storage";
import { db, must } from "./supabase";

/** 게임 시작: READY → ACTIVE 원자적 선점, 순환 고리 + 유한 150장 덱 생성 */
export async function startGame(force = false) {
  const session = await getSession();
  if (session.status !== "READY") throw conflict("이미 게임이 시작되었어요.");

  const all = await listParticipants(session.id);
  if (all.length < MIN_PARTICIPANTS) {
    throw badRequest(`최소 ${MIN_PARTICIPANTS}명 이상이 입장해야 시작할 수 있어요. (현재 ${all.length}명)`);
  }
  if (all.length > MAX_PARTICIPANTS) {
    throw badRequest(`최대 ${MAX_PARTICIPANTS}명까지만 참여할 수 있어요.`);
  }

  const notReady = all.filter((p) => !p.is_ready);
  if (notReady.length > 0 && !force) {
    throw conflict(`아직 준비하지 않은 참가자: ${notReady.map((p) => p.name).join(", ")}`);
  }

  const nowIso = new Date().toISOString();
  const { data: claimed, error } = await db()
    .from("game_sessions")
    .update({ status: "ACTIVE", started_at: nowIso, active_game: "NONE", is_break_time: false })
    .eq("id", session.id)
    .eq("status", "READY")
    .select("id");
  if (error || !claimed || claimed.length === 0) throw conflict("이미 다른 요청이 게임을 시작했어요.");

  try {
    // 1. 단일 순환 매칭 고리 생성
    const pairs = buildSingleCycle(all.map((p) => p.id));
    must(
      await db().from("manito_links").insert(
        pairs.map((p, idx) => ({
          session_id: session.id,
          position: idx + 1,
          giver_id: p.giver,
          receiver_id: p.receiver,
          status: "ACTIVE",
        })),
      ),
      "insert manito links",
    );

    // 2. 유한 덱 힌트 카드 생성 (참가자 수 × 10문항 = 최대 150장, owner_id = NULL)
    const deckRows = all.flatMap((p) =>
      HINT_QUESTION_INDICES.map((qIdx) => ({
        session_id: session.id,
        subject_id: p.id,
        question_index: qIdx,
        owner_id: null,
        acquired_via: "DECK",
        is_team_badge: false,
      })),
    );
    must(
      await db().from("hint_cards").upsert(deckRows, { onConflict: "session_id,subject_id,question_index" }),
      "seed finite deck",
    );

    // 3. 참가자별 초기 미션/퀴즈 스케줄 + 기본 AI 질문권 초기화
    for (const p of all) {
      must(
        await db()
          .from("participants")
          .update({
            ai_credits: AI_BASE_CREDITS,
            next_quiz_at: firstQuizAt(),
            next_photo_mission_at: nextPhotoMissionAt(false),
          })
          .eq("id", p.id),
        "init participant schedule",
      );
    }

    // 4. 전원에게 기본 아이템 '작은 기름부음(하급)' 1개 지급 (전체 가챠 수량에 영향 없음)
    must(
      await db().from("player_items").insert(
        all.map((p) => ({
          session_id: session.id,
          owner_id: p.id,
          item_code: "ANOINTING_R",
          grade: "R",
        })),
      ),
      "grant starter anointing_r",
    );

    await notify(
      session.id,
      null,
      "GAME_STARTED",
      `🎉 마니또 × 꼬리잡기 시작! 총 ${deckRows.length}장의 유일 힌트 카드가 덱에 채워졌고, 전원에게 기본 아이템 🕊️ '작은 기름부음' 1개가 지급되었어요!`,
    );
    await bump(session.id);
  } catch (e) {
    // 롤백
    await db().from("game_sessions").update({ status: "READY", started_at: null }).eq("id", session.id);
    throw e;
  }
}

export async function finishGame() {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("진행 중인 게임만 종료할 수 있어요.");
  must(
    await db().from("game_sessions").update({ status: "FINISHED", active_game: "NONE" }).eq("id", session.id),
    "finish game",
  );
  await notify(session.id, null, "GAME_FINISHED", "🏁 게임이 종료되었습니다! 최종 팀과 포토 앨범을 확인해 보세요!");
  await bump(session.id);
}

/** 리셋 (Storage 사진 정리 포함 — P0-2 해결) */
export async function resetGame(keepParticipants: boolean) {
  const session = await getSession();
  const all = await listParticipants(session.id);
  const photoRows = must(
    await db().from("photo_missions").select("photo_path").eq("session_id", session.id),
    "load photo paths for reset",
  ) as { photo_path: string | null }[];

  const pathsToDelete: (string | null)[] = photoRows.map((r) => r.photo_path);
  if (!keepParticipants) {
    for (const p of all) pathsToDelete.push(p.selfie_path);
  } else {
    for (const p of all.filter((x) => x.is_bot)) pathsToDelete.push(p.selfie_path);
  }
  await deleteSessionPhotos(session.id, pathsToDelete);

  // 세션 하위 게임 데이터 삭제
  const tables = [
    "dm_rounds",
    "js_games",
    "trade_offers",
    "direct_messages",
    "notifications",
    "general_quizzes",
    "photo_missions",
    "ai_questions",
    "away_periods",
    "player_items",
    "pending_rewards",
    "hint_cards",
    "capture_logs",
    "manito_links",
  ] as const;
  for (const t of tables) {
    must(await db().from(t).delete().eq("session_id", session.id), `reset ${t}`);
  }

  if (keepParticipants) {
    // 봇은 항상 삭제
    must(await db().from("participants").delete().eq("session_id", session.id).eq("is_bot", true), "delete bots");
    must(
      await db()
        .from("participants")
        .update({
          is_ready: false,
          team_leader_id: null,
          ai_credits: AI_BASE_CREDITS,
          fail_count: 0,
          guess_cooldown_until: null,
          immune_until: null,
          cloaked_until: null,
          required_hints_delta: 0,
          radar_detect_until: null,
          hide_fail_alert_once: false,
          mission_boost_until: null,
          extra_cooldown_penalty_min: 0,
          next_quiz_at: null,
          next_photo_mission_at: null,
        })
        .eq("session_id", session.id),
      "reset participants",
    );
  } else {
    must(await db().from("participants").delete().eq("session_id", session.id), "delete all participants");
  }

  must(
    await db()
      .from("game_sessions")
      .update({
        status: "READY",
        active_game: "NONE",
        is_break_time: false,
        started_at: null,
        next_mission_at: null,
      })
      .eq("id", session.id),
    "reset session",
  );
  await bump(session.id);
}

/** 특정 참가자에게 진행자 권한(is_host) 부여/해제 */
export async function setHostRole(participantId: string, isHost: boolean) {
  const session = await getSession();
  must(
    await db()
      .from("participants")
      .update({ is_host: isHost })
      .eq("id", participantId)
      .eq("session_id", session.id),
    "set host role",
  );
  await bump(session.id);
}

/** 사진 미션 AI 오판 이의제기 수동 검토 */
export async function reviewAppeal(missionId: string, approve: boolean) {
  const session = await getSession();
  const row = must(
    await db().from("photo_missions").select("*").eq("id", missionId).eq("session_id", session.id).maybeSingle(),
    "load appeal",
  ) as { id: string; participant_id: string; status: string } | null;
  if (!row || row.status !== "APPEALED") throw conflict("이의제기 대기 중인 미션이 아니에요.");

  must(
    await db()
      .from("photo_missions")
      .update({
        status: approve ? "PASSED" : "REJECTED",
        ai_comment: approve ? "관리자 확인으로 통과되었어요!" : "관리자 검토 결과 조건에 맞지 않아 반려되었어요.",
      })
      .eq("id", row.id),
    "review appeal",
  );

  if (approve) {
    await grantReward(session.id, row.participant_id, "SPECIAL", "사진 미션 이의제기 승인");
  }
  await bump(session.id);
}

/** 테스트 모드: 최대 15명까지 봇 생성 (11문항 자동 채움 + 준비 완료) */
export async function createBots(count: number) {
  const session = await getSession();
  if (session.status !== "READY") throw conflict("봇은 게임 시작 전(READY)에만 추가할 수 있어요.");
  const all = await listParticipants(session.id);
  const avail = Math.max(0, MAX_PARTICIPANTS - all.length);
  const toAdd = Math.min(count, avail);
  if (toAdd <= 0) throw conflict(`이미 최대 인원(${MAX_PARTICIPANTS}명)이에요.`);

  const existingNames = new Set(all.map((p) => p.name));
  const pinHash = await hashPin("0000");
  let seq = 1;
  for (let i = 0; i < toAdd; i++) {
    while (existingNames.has(`🤖봇${seq}`)) seq++;
    const botName = `🤖봇${seq++}`;
    existingNames.add(botName);

    const bot = must(
      await db()
        .from("participants")
        .insert({
          session_id: session.id,
          name: botName,
          pin_hash: pinHash,
          is_bot: true,
          is_ready: true,
          ai_credits: AI_BASE_CREDITS,
        })
        .select("*")
        .single(),
      "create bot",
    ) as ParticipantRow;

    const answers = PROFILE_QUESTIONS.map((q) => {
      const pool = BOT_ANSWER_POOLS[q.index] ?? ["테스트"];
      return {
        session_id: session.id,
        participant_id: bot.id,
        question_index: q.index,
        answer: pool[randInt(0, pool.length - 1)]!,
      };
    });
    must(await db().from("profile_answers").insert(answers), "seed bot profile");
  }

  await bump(session.id);
}

/** 리허설 테스트 도구 1: 봇에게 힌트 배분 + 봇에게 온 1:1 교환 신청 자동 수락 */
export async function runBotTestActions() {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중(ACTIVE)에만 실행할 수 있어요.");

  const all = await listParticipants(session.id);
  const bots = all.filter((p) => p.is_bot);
  const botIds = new Set(bots.map((b) => b.id));
  if (bots.length === 0) throw conflict("먼저 테스트 봇을 추가해 주세요.");

  const pendingTrades = must(
    await db().from("trade_offers").select("*").eq("session_id", session.id).eq("status", "PENDING"),
    "load pending trades for bots",
  ) as TradeOfferRow[];
  let acceptedTrades = 0;
  for (const t of pendingTrades) {
    if (botIds.has(t.to_id)) {
      const { data: ok } = await db().rpc("accept_hint_trade", { p_trade_id: t.id, p_accepter_id: t.to_id });
      if (ok) {
        acceptedTrades++;
        const botName = bots.find((b) => b.id === t.to_id)?.name ?? "봇";
        await notify(session.id, t.from_id, "TRADE_ACCEPTED", `🎉 ${botName}님이 1:1 힌트 카드 교환을 수락했어요!`);
      }
    }
  }

  const allCards = must(
    await db().from("hint_cards").select("*").eq("session_id", session.id),
    "load cards for bots",
  ) as HintCardRow[];
  const deck = shuffle(allCards.filter((c) => c.owner_id === null));
  let deckIdx = 0;
  let dealt = 0;

  for (const bot of bots) {
    const owned = allCards.filter((c) => c.owner_id === bot.id).length;
    const need = Math.max(0, 2 - owned);
    for (let i = 0; i < need && deckIdx < deck.length; i++) {
      const card = deck[deckIdx++]!;
      must(
        await db()
          .from("hint_cards")
          .update({ owner_id: bot.id, acquired_via: "GACHA", updated_at: new Date().toISOString() })
          .eq("id", card.id)
          .is("owner_id", null),
        "deal bot card",
      );
      dealt++;
    }
  }

  await bump(session.id);
  return { acceptedTrades, dealt, message: `봇 교환 자동 수락 ${acceptedTrades}건 · 봇 힌트 ${dealt}장 배분 완료!` };
}

/** 리허설 테스트 도구 2: 특정 참가자에게 '내 비밀 마니또 힌트 3장' 즉시 지급 (꼬리잡기 바로 테스트용) */
export async function grantManitoHintsForTest(participantId: string) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중(ACTIVE)에만 실행할 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw badRequest("참가자를 찾을 수 없어요.");

  const links = must(
    await db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE"),
    "load links for test hints",
  ) as ManitoLinkRow[];
  const recvLink = links.find((l) => l.receiver_id === leaderOf(me));
  if (!recvLink) throw conflict("현재 이 참가자의 비밀 마니또가 없어요.");

  const manitoCards = must(
    await db()
      .from("hint_cards")
      .select("*")
      .eq("session_id", session.id)
      .eq("subject_id", recvLink.giver_id)
      .neq("owner_id", me.id),
    "load manito cards for test",
  ) as HintCardRow[];

  const pick = manitoCards.slice(0, 3);
  for (const c of pick) {
    must(
      await db()
        .from("hint_cards")
        .update({ owner_id: me.id, acquired_via: "ITEM", updated_at: new Date().toISOString() })
        .eq("id", c.id),
      "grant test manito hint",
    );
  }
  await bump(session.id);
  return { granted: pick.length, message: `${me.name}님에게 비밀 마니또 힌트 ${pick.length}장을 지급했어요! (꼬리잡기 바로 가능)` };
}

/** 리허설 테스트 도구 3: 특정 참가자에게 우승 보상 선택권 1개 지급 (SR 아이템 / 힌트 2~5장 테스트용) */
export async function grantTestWinnerReward(participantId: string) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중(ACTIVE)에만 실행할 수 있어요.");
  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw badRequest("참가자를 찾을 수 없어요.");

  await grantReward(session.id, me.id, "WINNER", "🧪 리허설 테스트 우승 보상");
  await bump(session.id);
  return { message: `${me.name}님에게 우승 선택 보상(SR 아이템 vs 힌트 2~5장)을 지급했어요!` };
}
