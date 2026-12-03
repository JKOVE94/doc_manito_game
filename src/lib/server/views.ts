import "server-only";
import {
  CAPTURE_MAX_REQUIRED_HINTS,
  CAPTURE_REQUIRED_HINTS,
  ITEMS_CATALOG,
  PHOTO_MISSIONS,
  PROFILE_QUESTIONS,
} from "@/lib/config";
import type { AdminState, EndingView, ParticipantState } from "@/lib/types";
import { awaySince, listAwayPeriods, photoMissionDeadlineFor } from "./away";
import { buildDmView } from "./games/dm";
import { buildJsView } from "./games/js";
import { unauthorized } from "./http";
import { ensureGeneralQuiz, ensurePhotoMission } from "./missions";
import {
  getSession,
  leaderOf,
  listParticipants,
  teamMemberIds,
  type AiQuestionRow,
  type DirectMessageRow,
  type HintCardRow,
  type ManitoLinkRow,
  type NotificationRow,
  type PendingRewardRow,
  type PhotoMissionRow,
  type PlayerItemRow,
  type ProfileAnswerRow,
  type TradeOfferRow,
} from "./repo";
import { signPhotoUrls } from "./storage";
import { db, must } from "./supabase";

/** 참가자(진행자 포함) 개인화 뷰 — 스포일러 0 불변식 엄수 */
export async function buildParticipantState(participantId: string): Promise<ParticipantState> {
  const session = await getSession();
  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const awayMap = await listAwayPeriods(session.id);
  const isAway = awaySince(awayMap.get(me.id)) !== null;

  // Lazy 스케줄러 실행 (일반 퀴즈 / 사진 미션)
  const pendingQuiz = await ensureGeneralQuiz(session, me, isAway);
  await ensurePhotoMission(session, me, isAway);

  const [
    profileRes,
    linksRes,
    cardsRes,
    rewardsRes,
    itemsRes,
    allIssuedItemsRes,
    tradesRes,
    msgsRes,
    notifsRes,
    photoRes,
    aiRes,
  ] = await Promise.all([
    db().from("profile_answers").select("*").eq("session_id", session.id),
    db().from("manito_links").select("*").eq("session_id", session.id).order("position", { ascending: true }),
    db().from("hint_cards").select("*").eq("session_id", session.id),
    db().from("pending_rewards").select("*").eq("participant_id", me.id).is("claimed_at", null).order("created_at", { ascending: true }),
    db().from("player_items").select("*").eq("owner_id", me.id).is("used_at", null).order("created_at", { ascending: true }),
    db().from("player_items").select("item_code").eq("session_id", session.id),
    db().from("trade_offers").select("*").eq("session_id", session.id).eq("status", "PENDING").or(`from_id.eq.${me.id},to_id.eq.${me.id}`),
    db().from("direct_messages").select("*").eq("session_id", session.id).or(`from_id.eq.${me.id},to_id.eq.${me.id}`).order("created_at", { ascending: false }).limit(60),
    db().from("notifications").select("*").eq("session_id", session.id).or(`recipient_id.eq.${me.id},recipient_id.is.null`).order("created_at", { ascending: false }).limit(30),
    db().from("photo_missions").select("*").eq("session_id", session.id).order("opened_at", { ascending: false }),
    db().from("ai_questions").select("*").eq("participant_id", me.id).order("created_at", { ascending: false }).limit(30),
  ]);

  const allProfiles = must(profileRes, "view profiles") as ProfileAnswerRow[];
  const allLinks = must(linksRes, "view links") as ManitoLinkRow[];
  const allCards = must(cardsRes, "view cards") as HintCardRow[];
  const pendingRewards = must(rewardsRes, "view rewards") as PendingRewardRow[];
  const myItems = must(itemsRes, "view items") as PlayerItemRow[];
  const allIssuedItems = must(allIssuedItemsRes, "view issued items") as { item_code: string }[];
  const myTrades = must(tradesRes, "view trades") as TradeOfferRow[];
  const myMsgs = must(msgsRes, "view msgs") as DirectMessageRow[];
  const myNotifs = must(notifsRes, "view notifs") as NotificationRow[];
  const allPhotoMissions = must(photoRes, "view photo missions") as PhotoMissionRow[];
  const myAi = must(aiRes, "view ai") as AiQuestionRow[];

  const issuedCountByCode = new Map<string, number>();
  for (const r of allIssuedItems) {
    issuedCountByCode.set(r.item_code, (issuedCountByCode.get(r.item_code) ?? 0) + 1);
  }
  // 게임 시작 시 전원 기본 지급된 '작은 기름부음(ANOINTING_R)'은 도감 잔여 수량에서 제외
  if (session.status !== "READY") {
    const raw = issuedCountByCode.get("ANOINTING_R") ?? 0;
    issuedCountByCode.set("ANOINTING_R", Math.max(0, raw - all.length));
  }
  const itemCodex = Object.values(ITEMS_CATALOG).map((def) => ({
    code: def.code,
    grade: def.grade,
    emoji: def.emoji,
    name: def.name,
    category: def.category,
    description: def.description,
    maxStock: def.maxStock,
    remaining: Math.max(0, def.maxStock - (issuedCountByCode.get(def.code) ?? 0)),
  }));

  // 사진 URL 일괄 서명 (셀카 + 내 미션 사진 + 종료 시 앨범 사진)
  const pathsToSign: (string | null)[] = all.map((p) => p.selfie_path);
  for (const pm of allPhotoMissions) {
    if (pm.participant_id === me.id || (session.status === "FINISHED" && pm.status === "PASSED")) {
      pathsToSign.push(pm.photo_path);
    }
  }
  const photoUrls = await signPhotoUrls(pathsToSign);

  const now = Date.now();
  const byId = new Map(all.map((p) => [p.id, p]));
  const myLeaderId = leaderOf(me);
  const myTeamIds = teamMemberIds(all, me.id);
  const activeLinks = allLinks.filter((l) => l.status === "ACTIVE");

  // 내 타깃 (내가 섬기는 대상) & 내 비밀 마니또 (나를 섬기는 대상 — 실명 절대 미노출!)
  const giveLink = activeLinks.find((l) => l.giver_id === me.id || l.giver_id === myLeaderId);
  const recvLink = activeLinks.find((l) => l.receiver_id === myLeaderId);
  const myTarget = giveLink ? byId.get(giveLink.receiver_id) ?? null : null;
  const myManito = recvLink ? byId.get(recvLink.giver_id) ?? null : null;

  // subject_id → "[OO님의 비밀 마니또]" 매핑 (활성 고리 기준, 실명 노출 차단!)
  const receiverLabelOfSubject = new Map<string, string>();
  for (const l of activeLinks) {
    const recvName = byId.get(l.receiver_id)?.name ?? "누군가";
    receiverLabelOfSubject.set(l.giver_id, `${recvName}님의 비밀 마니또`);
  }
  for (const p of all) {
    if (!receiverLabelOfSubject.has(p.id)) {
      const initialLink = allLinks.find((l) => l.giver_id === p.id);
      const recvName = initialLink ? byId.get(initialLink.receiver_id)?.name ?? "누군가" : "누군가";
      receiverLabelOfSubject.set(p.id, `${recvName}님의 비밀 마니또`);
    }
  }

  const answerMap = new Map<string, string>();
  for (const a of allProfiles) {
    answerMap.set(`${a.participant_id}:${a.question_index}`, a.answer);
  }
  const qLabelMap = new Map(PROFILE_QUESTIONS.map((q) => [q.index, q.label]));

  // 내 팀 통합 힌트 카드 목록 ([팀] 배지 자동 포함)
  const teamHintCards = allCards
    .filter((c) => c.owner_id !== null && myTeamIds.includes(c.owner_id))
    .map((c) => ({
      id: c.id,
      targetLabel: c.subject_id === me.id ? "내 자신의 정보 카드 (은폐용)" : (receiverLabelOfSubject.get(c.subject_id) ?? "비밀 마니또"),
      isSelfCard: c.subject_id === me.id,
      isMyManitoCard: !!myManito && c.subject_id === myManito.id,
      questionIndex: c.question_index,
      questionLabel: qLabelMap.get(c.question_index) ?? `문항 ${c.question_index}`,
      answer: answerMap.get(`${c.subject_id}:${c.question_index}`) ?? "",
      acquiredVia: c.acquired_via,
      isTeamBadge: c.is_team_badge || c.owner_id !== me.id,
    }));

  const myManitoHintCount = teamHintCards.filter((c) => c.isMyManitoCard).length;

  // 내 노출도 (내 타깃 팀이 보유한 내 힌트 수 — 내 구름기둥 시엔 내 타깃 화면에서 숨김)
  let exposureHintCount: number | null = null;
  if (myTarget) {
    const targetTeam = teamMemberIds(all, myTarget.id);
    exposureHintCount = allCards.filter(
      (c) => c.subject_id === me.id && c.owner_id !== null && targetTeam.includes(c.owner_id),
    ).length;
  }

  // 전체 유저 리스트 레이더 (총 힌트 수 + 내 마니또 힌트 보유 수)
  const radar = all
    .filter((p) => p.id !== me.id)
    .map((p) => {
      const isCloaked = !!p.cloaked_until && Date.parse(p.cloaked_until) > now;
      const pCards = allCards.filter((c) => c.owner_id === p.id);
      const myManitoCnt = myManito ? pCards.filter((c) => c.subject_id === myManito.id).length : 0;
      return {
        id: p.id,
        name: p.name,
        selfieUrl: p.selfie_path ? photoUrls.get(p.selfie_path) ?? null : null,
        totalHintCount: isCloaked ? null : pCards.length,
        myManitoHintCount: isCloaked ? null : myManitoCnt,
        isTeamMate: myTeamIds.includes(p.id),
        isAway: awaySince(awayMap.get(p.id)) !== null,
      };
    });

  // 거래 목록 뷰
  const cardById = new Map(allCards.map((c) => [c.id, c]));
  const trades = myTrades.map((t) => {
    const incoming = t.to_id === me.id;
    const partnerId = incoming ? t.from_id : t.to_id;
    const oc = cardById.get(t.offered_card_id);
    const rc = cardById.get(t.requested_card_id);
    return {
      id: t.id,
      direction: incoming ? ("INCOMING" as const) : ("OUTGOING" as const),
      partnerId,
      partnerName: byId.get(partnerId)?.name ?? "",
      offeredCard: {
        id: t.offered_card_id,
        targetLabel: oc ? receiverLabelOfSubject.get(oc.subject_id) ?? "비밀 마니또" : "",
        questionLabel: oc ? qLabelMap.get(oc.question_index) ?? "" : "",
      },
      requestedCard: {
        id: t.requested_card_id,
        targetLabel: rc ? receiverLabelOfSubject.get(rc.subject_id) ?? "비밀 마니또" : "",
        questionLabel: rc ? qLabelMap.get(rc.question_index) ?? "" : "",
      },
      status: t.status,
      createdAt: t.created_at,
    };
  });

  // 내 사진 미션 뷰 (동역자 합류 인증샷은 별도 pendingCapture로 분리)
  const missionDefByCode = new Map(PHOTO_MISSIONS.map((m) => [m.code, m]));
  const myAwayPeriods = awayMap.get(me.id);
  const pendingCaptureRow = allPhotoMissions.find(
    (pm) => pm.participant_id === me.id && pm.status === "OPEN" && pm.mission_code.startsWith("CAPTURE_TOGETHER:"),
  );
  const pendingCaptureTarget = pendingCaptureRow
    ? byId.get(pendingCaptureRow.mission_code.slice("CAPTURE_TOGETHER:".length)) ?? null
    : null;
  const pendingCapture =
    pendingCaptureRow && pendingCaptureTarget
      ? {
          missionId: pendingCaptureRow.id,
          caughtId: pendingCaptureTarget.id,
          caughtName: pendingCaptureTarget.name,
          caughtSelfieUrl: pendingCaptureTarget.selfie_path
            ? photoUrls.get(pendingCaptureTarget.selfie_path) ?? null
            : null,
        }
      : null;

  const photoMissions = allPhotoMissions
    .filter((pm) => pm.participant_id === me.id && !pm.mission_code.startsWith("CAPTURE_TOGETHER:"))
    .map((pm) => {
      const def = missionDefByCode.get(pm.mission_code);
      const { deadline, graceSec } = photoMissionDeadlineFor(pm, myAwayPeriods, now);
      return {
        id: pm.id,
        missionCode: pm.mission_code,
        title: def?.title ?? pm.mission_code,
        description: def?.description ?? "",
        requiresTarget: pm.requires_target,
        openedAt: pm.opened_at,
        deadlineAt: pm.deadline_at,
        myDeadlineAt: deadline,
        graceSec,
        isActive: (pm.status === "OPEN" || pm.status === "REJECTED") && Date.parse(deadline) > now,
        status: pm.status,
        photoUrl: pm.photo_path ? photoUrls.get(pm.photo_path) ?? null : null,
        aiReason: pm.ai_reason,
        aiComment: pm.ai_comment,
      };
    });

  // 활성 미니게임 뷰
  let activeGameState: ParticipantState["activeGameState"] = null;
  if (session.active_game === "DANGEROUS_MANITO") {
    activeGameState = await buildDmView(session, all, me.id, photoUrls);
  } else if (session.active_game === "JOSEPH_STOREHOUSE") {
    activeGameState = await buildJsView(session, all, me.id);
  }

  // 엔딩 뷰 (FINISHED 전용)
  let ending: EndingView | null = null;
  if (session.status === "FINISHED") {
    const teamGroups = new Map<string, typeof all>();
    for (const p of all) {
      const lid = leaderOf(p);
      const arr = teamGroups.get(lid) ?? [];
      arr.push(p);
      teamGroups.set(lid, arr);
    }
    const teams = [...teamGroups.entries()]
      .map(([lid, mems]) => ({
        leaderId: lid,
        leaderName: byId.get(lid)?.name ?? "",
        size: mems.length,
        members: mems.map((m) => ({
          id: m.id,
          name: m.name,
          selfieUrl: m.selfie_path ? photoUrls.get(m.selfie_path) ?? null : null,
        })),
      }))
      .sort((a, b) => b.size - a.size);

    // 최초 순환 고리 (position별 가장 먼저 생성된 링크)
    const seenPos = new Set<number>();
    const initialRing = allLinks
      .filter((l) => {
        if (seenPos.has(l.position)) return false;
        seenPos.add(l.position);
        return true;
      })
      .map((l) => ({
        position: l.position,
        giverId: l.giver_id,
        giverName: byId.get(l.giver_id)?.name ?? "",
        receiverId: l.receiver_id,
        receiverName: byId.get(l.receiver_id)?.name ?? "",
      }));

    const photoAlbum = allPhotoMissions
      .filter((pm) => pm.status === "PASSED" && pm.photo_path)
      .map((pm) => ({
        id: pm.id,
        participantName: byId.get(pm.participant_id)?.name ?? "",
        missionTitle: pm.mission_code.startsWith("CAPTURE_TOGETHER:")
          ? "🤝 동역자 합류 인증샷"
          : (missionDefByCode.get(pm.mission_code)?.title ?? pm.mission_code),
        photoUrl: photoUrls.get(pm.photo_path!) ?? "",
        aiComment: pm.ai_comment,
        submittedAt: pm.submitted_at ?? pm.opened_at,
      }))
      .filter((p) => !!p.photoUrl);

    // 베스트 마니또 (사진 미션 통과 수 + 익명 응원 쪽지 발송 수 최다)
    const sentNoteRows = must(
      await db()
        .from("notifications")
        .select("recipient_id")
        .eq("session_id", session.id)
        .eq("kind", "MANITO_NOTE_SENT"),
      "ending count manito notes",
    ) as { recipient_id: string | null }[];
    const notesByPid = new Map<string, number>();
    for (const r of sentNoteRows) {
      if (r.recipient_id) notesByPid.set(r.recipient_id, (notesByPid.get(r.recipient_id) ?? 0) + 1);
    }
    const passedByPid = new Map<string, number>();
    for (const pm of allPhotoMissions) {
      if (pm.status === "PASSED") {
        passedByPid.set(pm.participant_id, (passedByPid.get(pm.participant_id) ?? 0) + 1);
      }
    }
    const rankedCare = all
      .map((p) => {
        const missionsPassed = passedByPid.get(p.id) ?? 0;
        const notesSent = notesByPid.get(p.id) ?? 0;
        return {
          participantId: p.id,
          name: p.name,
          selfieUrl: p.selfie_path ? photoUrls.get(p.selfie_path) ?? null : null,
          careScore: missionsPassed * 2 + notesSent,
          missionsPassed,
          notesSent,
        };
      })
      .sort((a, b) => b.careScore - a.careScore);

    ending = {
      winnerTeam: teams[0] ?? null,
      bestManito: rankedCare[0] && rankedCare[0].careScore > 0 ? rankedCare[0] : null,
      initialRing,
      teams,
      photoAlbum,
    };
  }

  const myProfileAnswers: Record<number, string> = {};
  for (const a of allProfiles) {
    if (a.participant_id === me.id) myProfileAnswers[a.question_index] = a.answer;
  }

  const radarDetectActive = !!me.radar_detect_until && Date.parse(me.radar_detect_until) > now;
  const myManitoImmuneDetected =
    radarDetectActive && myManito ? !!myManito.immune_until && Date.parse(myManito.immune_until) > now : null;

  return {
    serverNow: new Date(now).toISOString(),
    session: {
      status: session.status,
      revision: session.revision,
      activeGame: session.active_game,
      isBreakTime: session.is_break_time,
      deckRemaining: allCards.filter((c) => c.owner_id === null).length,
      deckTotal: allCards.length,
      startedAt: session.started_at,
    },
    me: {
      id: me.id,
      name: me.name,
      selfieUrl: me.selfie_path ? photoUrls.get(me.selfie_path) ?? null : null,
      isReady: me.is_ready,
      isHost: me.is_host,
      isAway,
      teamLeaderId: me.team_leader_id,
      teamMembers: myTeamIds.map((tid) => {
        const m = byId.get(tid)!;
        return {
          id: m.id,
          name: m.name,
          selfieUrl: m.selfie_path ? photoUrls.get(m.selfie_path) ?? null : null,
          isLeader: m.id === myLeaderId,
        };
      }),
      aiCredits: me.ai_credits,
      myManitoHintCount,
      requiredHintsToCapture: Math.max(
        1,
        Math.min(CAPTURE_MAX_REQUIRED_HINTS, CAPTURE_REQUIRED_HINTS + (myTeamIds.length - 1)) + me.required_hints_delta,
      ),
      guessCooldownUntil: me.guess_cooldown_until && Date.parse(me.guess_cooldown_until) > now ? me.guess_cooldown_until : null,
      immuneUntil: me.immune_until && Date.parse(me.immune_until) > now ? me.immune_until : null,
      cloakedUntil: me.cloaked_until && Date.parse(me.cloaked_until) > now ? me.cloaked_until : null,
      radarDetectUntil: radarDetectActive ? me.radar_detect_until : null,
      myManitoImmuneDetected,
      missionBoostUntil: me.mission_boost_until && Date.parse(me.mission_boost_until) > now ? me.mission_boost_until : null,
      manitoNotesSent: myNotifs.filter((n) => n.kind === "MANITO_NOTE_SENT").length,
      profileAnswers: myProfileAnswers,
    },
    readyList: all.map((p) => ({
      id: p.id,
      name: p.name,
      selfieUrl: p.selfie_path ? photoUrls.get(p.selfie_path) ?? null : null,
      isReady: p.is_ready,
      isHost: p.is_host,
    })),
    target: myTarget
      ? {
          id: myTarget.id,
          name: myTarget.name,
          selfieUrl: myTarget.selfie_path ? photoUrls.get(myTarget.selfie_path) ?? null : null,
          exposureHintCount,
          careHints: {
            food: answerMap.get(`${myTarget.id}:4`) ?? null,
            healing: answerMap.get(`${myTarget.id}:6`) ?? null,
            praise: answerMap.get(`${myTarget.id}:9`) ?? null,
          },
        }
      : null,
    pendingCapture,
    radar,
    hintCards: teamHintCards,
    pendingRewards: pendingRewards.map((r) => ({
      id: r.id,
      tier: r.tier,
      sourceLabel: r.source_label,
      createdAt: r.created_at,
    })),
    items: myItems.map((it) => {
      const def = ITEMS_CATALOG[it.item_code];
      return {
        id: it.id,
        code: it.item_code,
        grade: it.grade,
        emoji: def.emoji,
        name: def.name,
        description: def.description,
        needsTarget: !!def.needsTarget,
        needsReturnCard: !!def.needsReturnCard,
        createdAt: it.created_at,
      };
    }),
    itemCodex,
    trades,
    messages: myMsgs.reverse().map((m) => ({
      id: m.id,
      fromId: m.from_id,
      fromName: byId.get(m.from_id)?.name ?? "",
      toId: m.to_id,
      toName: byId.get(m.to_id)?.name ?? "",
      body: m.body,
      createdAt: m.created_at,
    })),
    notifications: myNotifs.map((n) => ({
      id: n.id,
      kind: n.kind,
      message: n.message,
      isRead: n.is_read,
      createdAt: n.created_at,
    })),
    generalQuiz: pendingQuiz
      ? {
          id: pendingQuiz.id,
          category: pendingQuiz.category,
          kind: pendingQuiz.kind,
          question: pendingQuiz.question,
          options: pendingQuiz.options,
          expiresAt: pendingQuiz.expires_at,
        }
      : null,
    photoMissions,
    aiHistory: myAi.map((q) => ({
      id: q.id,
      mode: q.mode,
      compareTargetName: q.compare_target_id ? byId.get(q.compare_target_id)?.name ?? null : null,
      question: q.question,
      verdict: q.verdict,
      answer: q.answer,
      createdAt: q.created_at,
    })),
    activeGameState,
    ending,
  };
}

/** 관리자 전체 뷰 */
export async function buildAdminState(): Promise<AdminState> {
  const session = await getSession();
  const all = await listParticipants(session.id);
  const awayMap = await listAwayPeriods(session.id);

  const [profilesRes, linksRes, cardsRes, itemsRes, appealsRes, capturesRes] = await Promise.all([
    db().from("profile_answers").select("participant_id").eq("session_id", session.id),
    db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE").order("position"),
    db().from("hint_cards").select("owner_id").eq("session_id", session.id),
    db().from("player_items").select("owner_id").eq("session_id", session.id).is("used_at", null),
    db().from("photo_missions").select("*").eq("session_id", session.id).eq("status", "APPEALED").order("submitted_at"),
    db().from("capture_logs").select("*").eq("session_id", session.id).order("created_at", { ascending: false }).limit(20),
  ]);

  const profiles = must(profilesRes, "admin profiles") as { participant_id: string }[];
  const links = must(linksRes, "admin links") as ManitoLinkRow[];
  const cards = must(cardsRes, "admin cards") as { owner_id: string | null }[];
  const items = must(itemsRes, "admin items") as { owner_id: string }[];
  const appeals = must(appealsRes, "admin appeals") as PhotoMissionRow[];
  const captures = must(capturesRes, "admin captures") as Array<{
    id: string;
    catcher_id: string;
    guessed_id: string;
    result: string;
    created_at: string;
  }>;

  const photoUrls = await signPhotoUrls([
    ...all.map((p) => p.selfie_path),
    ...appeals.map((a) => a.photo_path),
  ]);
  const byId = new Map(all.map((p) => [p.id, p]));
  const missionDefByCode = new Map(PHOTO_MISSIONS.map((m) => [m.code, m]));

  return {
    serverNow: new Date().toISOString(),
    session: {
      status: session.status,
      revision: session.revision,
      activeGame: session.active_game,
      isBreakTime: session.is_break_time,
      missionAuto: session.mission_auto,
      deckRemaining: cards.filter((c) => c.owner_id === null).length,
      deckTotal: cards.length,
      startedAt: session.started_at,
    },
    participants: all.map((p) => ({
      id: p.id,
      name: p.name,
      selfieUrl: p.selfie_path ? photoUrls.get(p.selfie_path) ?? null : null,
      isReady: p.is_ready,
      isBot: p.is_bot,
      isHost: p.is_host,
      isAway: awaySince(awayMap.get(p.id)) !== null,
      profileCount: profiles.filter((x) => x.participant_id === p.id).length,
      teamLeaderName: p.team_leader_id ? byId.get(p.team_leader_id)?.name ?? null : null,
      hintCardCount: cards.filter((c) => c.owner_id === p.id).length,
      itemCount: items.filter((i) => i.owner_id === p.id).length,
      aiCredits: p.ai_credits,
      failCount: p.fail_count,
    })),
    botCount: all.filter((p) => p.is_bot).length,
    activeLinks: links.map((l) => ({
      giverName: byId.get(l.giver_id)?.name ?? "",
      receiverName: byId.get(l.receiver_id)?.name ?? "",
      status: l.status,
    })),
    appeals: appeals.map((a) => ({
      id: a.id,
      participantName: byId.get(a.participant_id)?.name ?? "",
      missionTitle: missionDefByCode.get(a.mission_code)?.title ?? a.mission_code,
      photoUrl: a.photo_path ? photoUrls.get(a.photo_path) ?? null : null,
      aiReason: a.ai_reason,
      submittedAt: a.submitted_at ?? a.opened_at,
    })),
    recentCaptures: captures.map((c) => ({
      id: c.id,
      catcherName: byId.get(c.catcher_id)?.name ?? "",
      guessedName: byId.get(c.guessed_id)?.name ?? "",
      result: c.result,
      createdAt: c.created_at,
    })),
  };
}
