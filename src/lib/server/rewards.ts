import "server-only";
import { ITEMS_CATALOG, N_ITEM_CODES, R_ITEM_CODES, SR_ITEM_CODES } from "@/lib/config";
import { getInitialConsonants as toChoseong } from "@/lib/game/choseong";
import type { ItemCode, ItemGrade, RewardTier } from "@/lib/types";
import { badRequest, conflict, unauthorized } from "./http";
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
  teamMemberIds,
  type HintCardRow,
  type ManitoLinkRow,
  type PendingRewardRow,
  type PlayerItemRow,
  type ProfileAnswerRow,
} from "./repo";
import { db, must } from "./supabase";

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

async function rollItemByTier(sessionId: string, tier: RewardTier): Promise<{ code: ItemCode; grade: ItemGrade }> {
  const [issuedRes, participants] = await Promise.all([
    db().from("player_items").select("item_code").eq("session_id", sessionId),
    listParticipants(sessionId),
  ]);
  const issuedRows = must(issuedRes, "count issued items") as { item_code: ItemCode }[];

  const issuedCount = new Map<ItemCode, number>();
  for (const r of issuedRows) {
    issuedCount.set(r.item_code, (issuedCount.get(r.item_code) ?? 0) + 1);
  }
  // 게임 시작 시 전원 기본 지급된 '작은 기름부음(ANOINTING_R)'은 전체 가챠 수량에서 제외
  const rawAnointing = issuedCount.get("ANOINTING_R") ?? 0;
  issuedCount.set("ANOINTING_R", Math.max(0, rawAnointing - participants.length));

  const availOf = (codes: readonly ItemCode[]) =>
    codes.filter((c) => (issuedCount.get(c) ?? 0) < ITEMS_CATALOG[c].maxStock);

  const availSR = availOf(SR_ITEM_CODES);
  const availR = availOf(R_ITEM_CODES);
  const availN = availOf(N_ITEM_CODES);

  if (tier === "WINNER") {
    if (availSR.length > 0) return { code: pickRandom(availSR), grade: "SR" };
    if (availR.length > 0) return { code: pickRandom(availR), grade: "R" };
    return { code: pickRandom(availN.length > 0 ? availN : N_ITEM_CODES), grade: "N" };
  }

  const rChance = tier === "SPECIAL" ? 0.35 : 0.05;
  if (Math.random() < rChance && availR.length > 0) {
    return { code: pickRandom(availR), grade: "R" };
  }
  if (availN.length > 0) return { code: pickRandom(availN), grade: "N" };
  if (availR.length > 0) return { code: pickRandom(availR), grade: "R" };
  return { code: pickRandom(N_ITEM_CODES), grade: "N" };
}

function rollHintCountByTier(tier: RewardTier): number {
  if (tier === "WINNER") return randInt(2, 5);
  if (tier === "SPECIAL") return randInt(1, 2);
  return 1;
}

/** 공용 150장 덱에서 최대 count장의 유일 힌트 카드를 원자적으로 뽑기 */
async function drawFromDeck(
  sessionId: string,
  ownerId: string,
  count: number,
  isTeamBadge: boolean,
): Promise<HintCardRow[]> {
  const available = must(
    await db().from("hint_cards").select("*").eq("session_id", sessionId).is("owner_id", null),
    "load deck cards",
  ) as HintCardRow[];

  const candidates = shuffle(available);
  const drawn: HintCardRow[] = [];
  for (const card of candidates) {
    if (drawn.length >= count) break;
    const { data, error } = await db()
      .from("hint_cards")
      .update({
        owner_id: ownerId,
        acquired_via: "GACHA",
        is_team_badge: isTeamBadge,
        updated_at: new Date().toISOString(),
      })
      .eq("id", card.id)
      .is("owner_id", null)
      .select("*");
    if (error) throw new Error(`[db] draw card: ${error.message}`);
    if (data && data.length > 0) drawn.push(data[0] as HintCardRow);
  }
  return drawn;
}

/**
 * 대기 보상 선택권(일반/특수/우승) 수령:
 * - choice === 'ITEM': 등급 확률대로 아이템 뽑기
 * - choice === 'HINT': 150장 덱에서 랜덤 힌트 카드 뽑기 (덱이 0장이면 자동으로 ITEM 뽑기로 전환)
 */
export async function claimReward(participantId: string, rewardId: string, choice: "ITEM" | "HINT") {
  const session = await getSession();
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  const { data: claimedRows, error } = await db()
    .from("pending_rewards")
    .update({ claimed_at: new Date().toISOString(), chosen_type: choice })
    .eq("id", rewardId)
    .eq("participant_id", me.id)
    .is("claimed_at", null)
    .select("*");
  if (error) throw new Error(`[db] claim reward: ${error.message}`);
  if (!claimedRows || claimedRows.length === 0) throw conflict("이미 수령했거나 존재하지 않는 보상이에요.");

  const reward = claimedRows[0] as PendingRewardRow;
  const isTeam = me.team_leader_id !== null;
  let resultPayload: Record<string, unknown>;

  if (choice === "HINT") {
    const count = rollHintCountByTier(reward.tier);
    const cards = await drawFromDeck(session.id, me.id, count, isTeam);
    if (cards.length > 0) {
      resultPayload = { type: "HINT", drawnCount: cards.length, requestedCount: count };
    } else {
      // 150장 덱 소진 → 자동으로 아이템 뽑기 전환
      const rolled = await rollItemByTier(session.id, reward.tier);
      const def = ITEMS_CATALOG[rolled.code];
      must(
        await db().from("player_items").insert({
          session_id: session.id,
          owner_id: me.id,
          item_code: rolled.code,
          grade: rolled.grade,
        }),
        "insert fallback item",
      );
      resultPayload = {
        type: "ITEM_FALLBACK",
        itemCode: def.code,
        itemName: `${def.emoji} ${def.name}`,
        grade: def.grade,
      };
    }
  } else {
    const rolled = await rollItemByTier(session.id, reward.tier);
    const def = ITEMS_CATALOG[rolled.code];
    must(
      await db().from("player_items").insert({
        session_id: session.id,
        owner_id: me.id,
        item_code: rolled.code,
        grade: rolled.grade,
      }),
      "insert rolled item",
    );
    resultPayload = {
      type: "ITEM",
      itemCode: def.code,
      itemName: `${def.emoji} ${def.name}`,
      grade: def.grade,
    };
  }

  must(
    await db().from("pending_rewards").update({ result_json: resultPayload }).eq("id", reward.id),
    "save reward result",
  );
  await bump(session.id);
  return resultPayload;
}

/** 성경 테마 아이템 20종 사용 */
export async function useItem(
  participantId: string,
  itemId: string,
  opts: { targetId?: string; returnCardId?: string } = {},
): Promise<{ message: string }> {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("아이템은 게임 진행 중에만 사용할 수 있어요.");

  const all = await listParticipants(session.id);
  const me = all.find((p) => p.id === participantId);
  if (!me) throw unauthorized();

  const itemRow = must(
    await db()
      .from("player_items")
      .select("*")
      .eq("id", itemId)
      .eq("owner_id", me.id)
      .is("used_at", null)
      .maybeSingle(),
    "load item",
  ) as PlayerItemRow | null;
  if (!itemRow) throw conflict("이미 사용했거나 없는 아이템이에요.");

  const def = ITEMS_CATALOG[itemRow.item_code];
  const myLeaderId = leaderOf(me);
  const myTeamIds = teamMemberIds(all, me.id);

  // 현재 내 비밀 마니또 조회
  const activeLinks = must(
    await db().from("manito_links").select("*").eq("session_id", session.id).eq("status", "ACTIVE"),
    "load active links",
  ) as ManitoLinkRow[];
  const recvLink = activeLinks.find((l) => l.receiver_id === myLeaderId);
  const myManito = recvLink ? all.find((p) => p.id === recvLink.giver_id) ?? null : null;

  // 사전 검증 (실패 시 아이템 미소비)
  if (def.needsTarget && (!opts.targetId || opts.targetId === me.id)) {
    throw badRequest("대상 참가자를 선택해 주세요.");
  }
  if (def.needsReturnCard && !opts.returnCardId) {
    throw badRequest("반납할 힌트 카드를 선택해 주세요.");
  }

  // 원자적 소비 선점
  const { data: consumed, error } = await db()
    .from("player_items")
    .update({ used_at: new Date().toISOString() })
    .eq("id", itemRow.id)
    .is("used_at", null)
    .select("id");
  if (error) throw new Error(`[db] consume item: ${error.message}`);
  if (!consumed || consumed.length === 0) throw conflict("이미 사용된 아이템이에요.");

  const now = Date.now();
  let message = `${def.emoji} ${def.name}을(를) 사용했습니다!`;

  switch (itemRow.item_code) {
    // ================= SR 5종 =================
    case "ANOINTING_SR": {
      const mins = randInt(10, 20);
      const until = new Date(Math.max(now, me.immune_until ? Date.parse(me.immune_until) : 0) + mins * 60_000).toISOString();
      must(await db().from("participants").update({ immune_until: until }).eq("id", me.id), "anointing sr");
      message = `🕊️ 기름부음 받기(상급) 발동! 앞으로 ${mins}분 동안 꼬리잡기 완전 면역!`;
      break;
    }

    case "LAMP_LIGHT": {
      if (!myManito) throw conflict("현재 비밀 마니또가 없어요.");
      // 공용 덱 우선 → 없으면 타인 보유 카드 강제 소환
      const allManitoCards = must(
        await db().from("hint_cards").select("*").eq("session_id", session.id).eq("subject_id", myManito.id),
        "lamp light cards",
      ) as HintCardRow[];
      const inDeck = allManitoCards.filter((c) => c.owner_id === null);
      const ownedByOthers = allManitoCards.filter((c) => c.owner_id !== null && !myTeamIds.includes(c.owner_id));
      const picked = inDeck.length > 0 ? pickRandom(inDeck) : ownedByOthers.length > 0 ? pickRandom(ownedByOthers) : null;
      if (!picked) {
        await grantReward(session.id, me.id, "SPECIAL", "등불 켜기 대체 보상");
        message = "🔦 내 마니또의 모든 힌트를 이미 보유 중이라 특수 보상 선택권 1개로 대체되었어요!";
      } else {
        const prevOwner = picked.owner_id;
        must(
          await db()
            .from("hint_cards")
            .update({ owner_id: me.id, acquired_via: "ITEM", is_team_badge: me.team_leader_id !== null, updated_at: new Date().toISOString() })
            .eq("id", picked.id),
          "lamp light claim",
        );
        if (prevOwner) {
          await notify(session.id, prevOwner, "ITEM_STOLEN", "🔦 누군가의 '등불 켜기'로 보유 중이던 힌트 카드 1장이 소환되었습니다!");
        }
        message = "🔦 등불 켜기 발동! 내 비밀 마니또의 미공개 힌트 1장을 확정 획득했습니다!";
      }
      break;
    }

    case "SOLOMON_WISDOM": {
      if (!myManito) throw conflict("현재 비밀 마니또가 없어요.");
      const cho = [...toChoseong(myManito.name)].filter((ch) => ch.trim() !== "");
      const letter = cho.length > 0 ? pickRandom(cho) : myManito.name[0] ?? "?";
      await notify(session.id, me.id, "SOLOMON_HINT", `👑 솔로몬의 지혜: 내 비밀 마니또 이름의 초성 중 하나는 「${letter}」 입니다!`);
      message = `👑 솔로몬의 지혜! 내 비밀 마니또 이름 초성 중 하나는 「${letter}」 입니다!`;
      break;
    }

    case "RED_SEA_STEAL": {
      // 나를 추격 중인 타깃 팀이 보유한 내 정보 카드를 최우선으로, 그 외 타인 보유 내 정보 카드까지 최대 2장 강제 회수
      const giveLink = activeLinks.find((l) => l.giver_id === me.id || l.giver_id === myLeaderId);
      const targetTeamIds = giveLink ? teamMemberIds(all, giveLink.receiver_id) : [];

      const myInfoCards = must(
        await db()
          .from("hint_cards")
          .select("*")
          .eq("session_id", session.id)
          .eq("subject_id", me.id),
        "red sea my info cards",
      ) as HintCardRow[];

      const heldByTargetTeam = shuffle(
        myInfoCards.filter((c) => c.owner_id !== null && targetTeamIds.includes(c.owner_id)),
      );
      const heldByOthers = shuffle(
        myInfoCards.filter(
          (c) => c.owner_id !== null && !myTeamIds.includes(c.owner_id) && !targetTeamIds.includes(c.owner_id),
        ),
      );
      const inDeck = shuffle(myInfoCards.filter((c) => c.owner_id === null));

      const stolenFromPlayers = [...heldByTargetTeam, ...heldByOthers].slice(0, 2);
      const toClaim = stolenFromPlayers.length > 0 ? stolenFromPlayers : inDeck.slice(0, 2);

      if (toClaim.length === 0) {
        await grantReward(session.id, me.id, "SPECIAL", "홍해 가르기 대체 보상");
        message = "🌊 이미 모든 내 정보 카드를 안전하게 지키고 있어 특수 보상 선택권 1개로 대체되었어요!";
      } else {
        const notified = new Set<string>();
        for (const card of toClaim) {
          const prevOwner = card.owner_id;
          must(
            await db()
              .from("hint_cards")
              .update({
                owner_id: me.id,
                acquired_via: "ITEM",
                is_team_badge: me.team_leader_id !== null,
                updated_at: new Date().toISOString(),
              })
              .eq("id", card.id),
            "red sea reclaim",
          );
          if (prevOwner && !notified.has(prevOwner)) {
            notified.add(prevOwner);
            await notify(
              session.id,
              prevOwner,
              "ITEM_STOLEN",
              "🌊 누군가의 '홍해 가르기'로 보유 중이던 힌트 카드가 회수되었습니다!",
            );
          }
        }
        message =
          stolenFromPlayers.length > 0
            ? `🌊 홍해 가르기 발동! 다른 참가자가 쥐고 있던 내 정보 힌트 ${stolenFromPlayers.length}장을 강제 회수해 은폐했습니다!`
            : `🌊 홍해 가르기 발동! 공용 덱에 있던 내 정보 힌트 ${toClaim.length}장을 선제 회수해 은폐했습니다!`;
      }
      break;
    }

    case "BABYLON_SHUFFLE": {
      const ownedCards = must(
        await db().from("hint_cards").select("*").eq("session_id", session.id).not("owner_id", "is", null),
        "babylon cards",
      ) as HintCardRow[];
      if (ownedCards.length > 1) {
        const owners = ownedCards.map((c) => c.owner_id!);
        const shuffledCards = shuffle(ownedCards);
        for (let i = 0; i < shuffledCards.length; i++) {
          must(
            await db()
              .from("hint_cards")
              .update({ owner_id: owners[i], acquired_via: "BABYLON", is_team_badge: false, updated_at: new Date().toISOString() })
              .eq("id", shuffledCards[i]!.id),
            "babylon reassign",
          );
        }
        // 진행 중인 1:1 거래는 소유권이 바뀌었으므로 모두 취소
        must(
          await db()
            .from("trade_offers")
            .update({ status: "CANCELLED", resolved_at: new Date().toISOString() })
            .eq("session_id", session.id)
            .eq("status", "PENDING"),
          "cancel trades on babylon",
        );
      }
      await notify(
        session.id,
        null,
        "BABYLON_SHUFFLE",
        `🗼 대혼란! 누군가 SR 아이템 '바벨론의 혼란'을 발동해 모든 참가자의 힌트 카드가 무작위로 뒤섞였습니다!`,
      );
      message = "🗼 바벨론의 혼란 발동! 전원의 모든 힌트 카드가 무작위로 재분배되었습니다!";
      break;
    }

    // ================= R 5종 =================
    case "ANOINTING_R": {
      const mins = randInt(1, 8);
      const until = new Date(Math.max(now, me.immune_until ? Date.parse(me.immune_until) : 0) + mins * 60_000).toISOString();
      must(await db().from("participants").update({ immune_until: until }).eq("id", me.id), "anointing r");
      message = `🕊️ 작은 기름부음 발동! 앞으로 ${mins}분 동안 꼬리잡기 면역!`;
      break;
    }

    case "GIDEON_300": {
      const nextDelta = Math.max(-2, me.required_hints_delta - 1);
      must(await db().from("participants").update({ required_hints_delta: nextDelta }).eq("id", me.id), "gideon 300");
      message = `⚡ 기드온의 300용사! 내 꼬리잡기 필요 힌트 수가 1개 줄어들었어요!`;
      break;
    }

    case "NEHEMIAH_WALL": {
      const target = all.find((p) => p.id === opts.targetId!);
      if (!target) throw badRequest("대상 참가자를 찾을 수 없어요.");
      const add = randInt(1, 2);
      must(
        await db()
          .from("participants")
          .update({ required_hints_delta: target.required_hints_delta + add })
          .eq("id", target.id),
        "nehemiah wall",
      );
      await notify(session.id, target.id, "NEHEMIAH_WALL", `🧱 누군가의 '느헤미야의 성벽'으로 꼬리잡기 필요 힌트 수가 +${add}개 늘어났습니다!`);
      message = `🧱 느헤미야의 성벽! ${target.name}님의 꼬리잡기 필요 힌트 수를 +${add}개 늘렸습니다!`;
      break;
    }

    case "PILLAR_OF_CLOUD": {
      const until = new Date(now + 10 * 60_000).toISOString();
      must(await db().from("participants").update({ cloaked_until: until }).eq("id", me.id), "pillar of cloud");
      message = "☁️ 구름기둥 발동! 10분간 내 힌트 보유 배지와 노출도가 가려집니다!";
      break;
    }

    case "FIVE_LOAVES": {
      await grantReward(session.id, me.id, "GENERAL", "오병이어 증식 #1");
      await grantReward(session.id, me.id, "GENERAL", "오병이어 증식 #2");
      message = "🍞 오병이어 기적! 일반 보상 선택권 2개가 지급되었습니다!";
      break;
    }

    // ================= N 10종 =================
    case "MANNA_QUAIL": {
      must(await db().from("participants").update({ ai_credits: me.ai_credits + 1 }).eq("id", me.id), "manna");
      message = "📜 만나와 메추라기! AI 질문 쿨타임 즉시 통과권 +1이 충전되었습니다!";
      break;
    }

    case "TALENT_BONUS": {
      await grantReward(session.id, me.id, "GENERAL", "달란트 보너스");
      message = "🎟️ 달란트 보너스! 일반 보상 선택권 1개가 지급되었습니다!";
      break;
    }

    case "DAVID_SLING": {
      must(
        await db()
          .from("participants")
          .update({
            guess_cooldown_until: null,
            fail_count: 0,
            extra_cooldown_penalty_min: 0,
          })
          .eq("id", me.id),
        "david sling",
      );
      message = "🪨 다윗의 물맷돌! 꼬리잡기 쿨타임과 누적 오답 페널티가 완전히 초기화되었습니다!";
      break;
    }

    case "PILLAR_OF_FIRE": {
      const until = new Date(now + 10 * 60_000).toISOString();
      must(await db().from("participants").update({ radar_detect_until: until }).eq("id", me.id), "pillar of fire");
      message = "🔥 불기둥 발동! 10분간 내 비밀 마니또의 기름부음(면역) 여부를 감지합니다!";
      break;
    }

    case "JERICHO_TRUMPET": {
      const target = all.find((p) => p.id === opts.targetId!);
      if (!target) throw badRequest("대상 참가자를 찾을 수 없어요.");
      const cur = target.guess_cooldown_until ? Date.parse(target.guess_cooldown_until) : 0;
      if (cur > now) {
        must(
          await db()
            .from("participants")
            .update({ guess_cooldown_until: new Date(cur + 5 * 60_000).toISOString() })
            .eq("id", target.id),
          "jericho extend",
        );
      } else {
        must(
          await db()
            .from("participants")
            .update({ extra_cooldown_penalty_min: target.extra_cooldown_penalty_min + 5 })
            .eq("id", target.id),
          "jericho reserve",
        );
      }
      await notify(session.id, target.id, "JERICHO", "📯 누군가의 '여리고 나팔'로 꼬리잡기 쿨타임 페널티가 +5분 추가되었습니다!");
      message = `📯 여리고 나팔! ${target.name}님에게 쿨타임 +5분 견제를 걸었습니다!`;
      break;
    }

    case "SCOUT_RADAR": {
      if (!myManito) throw conflict("현재 비밀 마니또가 없어요.");
      const cards = must(
        await db()
          .from("hint_cards")
          .select("owner_id")
          .eq("session_id", session.id)
          .eq("subject_id", myManito.id)
          .not("owner_id", "is", null),
        "scout cards",
      ) as { owner_id: string }[];
      const counts = new Map<string, number>();
      for (const c of cards) {
        if (!myTeamIds.includes(c.owner_id)) counts.set(c.owner_id, (counts.get(c.owner_id) ?? 0) + 1);
      }
      let topId: string | null = null;
      let topCnt = 0;
      for (const [oid, cnt] of counts) {
        if (cnt > topCnt) {
          topCnt = cnt;
          topId = oid;
        }
      }
      const topName = topId ? all.find((p) => p.id === topId)?.name : null;
      message = topName
        ? `👁️ 정탐꾼 보고: 현재 내 비밀 마니또 힌트를 가장 많이 가진 사람은 「${topName}」님(${topCnt}장)입니다!`
        : "👁️ 정탐꾼 보고: 아직 다른 참가자 중 내 마니또 힌트를 가진 사람이 없어요!";
      await notify(session.id, me.id, "SCOUT_REPORT", message);
      break;
    }

    case "SMALL_LAMP": {
      if (!myManito) throw conflict("현재 비밀 마니또가 없어요.");
      const myOwned = must(
        await db()
          .from("hint_cards")
          .select("question_index")
          .eq("session_id", session.id)
          .eq("subject_id", myManito.id)
          .in("owner_id", myTeamIds),
        "small lamp owned",
      ) as { question_index: number }[];
      const ownedSet = new Set(myOwned.map((x) => x.question_index));
      const answers = must(
        await db()
          .from("profile_answers")
          .select("*")
          .eq("participant_id", myManito.id)
          .gte("question_index", 1),
        "small lamp answers",
      ) as ProfileAnswerRow[];
      const hidden = answers.filter((a) => !ownedSet.has(a.question_index));
      const targetAns = hidden.length > 0 ? pickRandom(hidden) : pickRandom(answers);
      if (targetAns) {
        const firstCho = toChoseong(targetAns.answer)[0] ?? targetAns.answer[0] ?? "?";
        message = `🕯️ 작은 등잔: 내 마니또의 ${targetAns.question_index}번 답변은 ${targetAns.answer.length}글자이며 첫 초성은 「${firstCho}」 입니다!`;
        await notify(session.id, me.id, "SMALL_LAMP", message);
      }
      break;
    }

    case "MUSTARD_SHIELD": {
      must(await db().from("participants").update({ hide_fail_alert_once: true }).eq("id", me.id), "mustard shield");
      message = "🛡️ 겨자씨 방패 장착! 다음 1회 꼬리잡기 실패 시 내 마니또에게 알림이 가지 않습니다!";
      break;
    }

    case "SALT_LIGHT_REROLL": {
      const card = must(
        await db()
          .from("hint_cards")
          .select("*")
          .eq("id", opts.returnCardId!)
          .eq("owner_id", me.id)
          .maybeSingle(),
        "salt light card",
      ) as HintCardRow | null;
      if (!card) throw badRequest("반납할 내 힌트 카드를 찾을 수 없어요.");
      const drawn = await drawFromDeck(session.id, me.id, 1, me.team_leader_id !== null);
      if (drawn.length === 0) {
        throw conflict("공용 덱에 남은 카드가 없어 리롤할 수 없어요.");
      }
      must(
        await db()
          .from("hint_cards")
          .update({ owner_id: null, acquired_via: "DECK", is_team_badge: false, updated_at: new Date().toISOString() })
          .eq("id", card.id),
        "return card to deck",
      );
      message = "🧂 빛과 소금! 힌트 카드 1장을 덱으로 반납하고 새 힌트 카드를 뽑았습니다!";
      break;
    }

    case "BLESSING_TRUMPET": {
      const until = new Date(now + 15 * 60_000).toISOString();
      must(await db().from("participants").update({ mission_boost_until: until }).eq("id", me.id), "blessing trumpet");
      message = "🎺 축복의 나팔 발동! 15분간 미션 통과 시 일반 보상 선택권 +1 추가 지급!";
      break;
    }
  }

  await bump(session.id);
  return { message };
}
