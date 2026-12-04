import "server-only";
import { JOSEPH_HOUSE_NAMES, JOSEPH_PHASE_SEC, JOSEPH_SCENARIOS, JOSEPH_SHOP_COSTS } from "@/lib/config";
import type { JosephStorehouseView, JsPhase, JsResource } from "@/lib/types";
import { badRequest, conflict, unauthorized } from "../http";
import {
  bump,
  getSession,
  grantReward,
  listParticipants,
  notify,
  randInt,
  shuffle,
  type ParticipantRow,
  type SessionRow,
} from "../repo";
import { db, must, mustOne } from "../supabase";

interface JsGameRow {
  id: string;
  session_id: string;
  game_no: number;
  scenario_set: "A" | "B" | "C";
  round_no: number;
  phase: JsPhase;
  phase_ends_at: string | null;
  revelation_buyer_team_id: string | null;
  revelation_announced_at: string | null;
  winner_team_id: string | null;
}

interface JsTeamRow {
  id: string;
  game_id: string;
  house_name: string;
  member_count: number;
  initial_bonus: number;
  cash: number;
  alloc_wheat: number;
  alloc_livestock: number;
  alloc_oil: number;
  alloc_wine: number;
  is_confirmed: boolean;
  confirmed_voters: string[];
  last_round_profit: Record<JsResource, number> | null;
  version: number;
}

interface JsMemberRow {
  game_id: string;
  team_id: string;
  participant_id: string;
}

interface JsPurchaseRow {
  id: string;
  game_id: string;
  round_no: number;
  team_id: string;
  buyer_id: string | null;
  level: 1 | 2 | 3;
  cost: number;
  content_text: string;
}

interface JsMemoRow {
  id: string;
  game_id: string;
  round_no: number;
  team_id: string;
  author_id: string;
  tags: string[];
  body: string;
  is_shared: boolean;
  created_at: string;
}

async function latestJsGame(sessionId: string): Promise<JsGameRow | null> {
  const rows = must(
    await db().from("js_games").select("*").eq("session_id", sessionId).order("game_no", { ascending: false }).limit(1),
    "latest js game",
  ) as JsGameRow[];
  return rows[0] ?? null;
}

function scenarioFor(game: Pick<JsGameRow, "scenario_set" | "round_no">) {
  const list = JOSEPH_SCENARIOS[game.scenario_set] ?? JOSEPH_SCENARIOS.A;
  return list[Math.min(Math.max(game.round_no, 1), 6) - 1]!;
}

/** 요셉의 창고 새 게임 시작: 인원 비례 3~4인 1조 유동 편성 + 소수 인원 팀 +200 달란트 자동 보정 */
export async function startJsGame() {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("본게임이 진행 중일 때만 시작할 수 있어요.");

  const all = await listParticipants(session.id);
  if (all.length < 4) throw badRequest("최소 4명 이상이 필요해요.");

  const prev = await latestJsGame(session.id);
  const gameNo = (prev?.game_no ?? 0) + 1;
  const scenarioSet: "A" | "B" | "C" = gameNo === 1 ? "A" : (["A", "B", "C"][randInt(0, 2)] as "A" | "B" | "C");

  const game = mustOne(
    await db()
      .from("js_games")
      .insert({
        session_id: session.id,
        game_no: gameNo,
        scenario_set: scenarioSet,
        round_no: 1,
        phase: "SHOP",
        phase_ends_at: new Date(Date.now() + JOSEPH_PHASE_SEC.SHOP * 1000).toISOString(),
      })
      .select("*")
      .single(),
    "create js game",
  ) as JsGameRow;

  // 기존 게임이 있으면 가문(팀) 구성을 그대로 유지! 최초 게임일 때만 3~4인 1조로 랜덤 편성
  let teamSpecs: Array<{ houseName: string; members: ParticipantRow[] }> = [];
  if (prev) {
    const [prevTeamsRes, prevMembersRes] = await Promise.all([
      db().from("js_teams").select("id, house_name").eq("game_id", prev.id),
      db().from("js_members").select("team_id, participant_id").eq("game_id", prev.id),
    ]);
    const prevTeams = must(prevTeamsRes, "load prev js teams") as { id: string; house_name: string }[];
    const prevMembers = must(prevMembersRes, "load prev js members") as { team_id: string; participant_id: string }[];
    const byId = new Map(all.map((p) => [p.id, p]));
    const assigned = new Set<string>();

    if (prevTeams.length > 0) {
      teamSpecs = prevTeams.map((pt) => {
        const mems = prevMembers
          .filter((pm) => pm.team_id === pt.id)
          .map((pm) => byId.get(pm.participant_id))
          .filter((p): p is ParticipantRow => !!p);
        for (const m of mems) assigned.add(m.id);
        return { houseName: pt.house_name, members: mems };
      });
      // 새로 합류한 참가자가 있으면 인원이 가장 적은 가문에 배정
      for (const p of all) {
        if (!assigned.has(p.id)) {
          teamSpecs.sort((a, b) => a.members.length - b.members.length);
          teamSpecs[0]!.members.push(p);
        }
      }
      teamSpecs = teamSpecs.filter((t) => t.members.length > 0);
    }
  }

  if (teamSpecs.length === 0) {
    const teamCount = Math.max(2, Math.min(JOSEPH_HOUSE_NAMES.length, Math.ceil(all.length / 4)));
    const shuffled = shuffle(all);
    const buckets: ParticipantRow[][] = Array.from({ length: teamCount }, () => []);
    shuffled.forEach((p, idx) => buckets[idx % teamCount]!.push(p));
    teamSpecs = buckets.map((members, i) => ({
      houseName: JOSEPH_HOUSE_NAMES[i] ?? `가문 ${i + 1}`,
      members,
    }));
  }

  const teamCount = teamSpecs.length;
  const maxTeamSize = Math.max(...teamSpecs.map((b) => b.members.length));

  const memberInserts: Array<{ game_id: string; team_id: string; participant_id: string }> = [];
  for (const spec of teamSpecs) {
    const bonus = spec.members.length < maxTeamSize ? 200 : 0;
    const team = mustOne(
      await db()
        .from("js_teams")
        .insert({
          game_id: game.id,
          house_name: spec.houseName,
          member_count: spec.members.length,
          initial_bonus: bonus,
          cash: 1000 + bonus,
        })
        .select("*")
        .single(),
      "create js team",
    ) as JsTeamRow;

    for (const m of spec.members) {
      memberInserts.push({ game_id: game.id, team_id: team.id, participant_id: m.id });
    }
  }

  if (memberInserts.length > 0) {
    must(await db().from("js_members").insert(memberInserts), "insert js members");
  }

  must(
    await db()
      .from("game_sessions")
      .update({ active_game: "JOSEPH_STOREHOUSE", is_break_time: false })
      .eq("id", session.id),
    "activate js game",
  );
  await notify(
    session.id,
    null,
    "JS_STARTED",
    `🌾 요셉의 창고가 시작되었습니다! ${teamCount}개 가문(3~4인 1조)이 배정되었으니 게임 탭을 확인하세요.`,
  );
  await bump(session.id);
  return game;
}

async function loadMyTeam(gameId: string, participantId: string): Promise<JsTeamRow> {
  const mem = must(
    await db().from("js_members").select("team_id").eq("game_id", gameId).eq("participant_id", participantId).maybeSingle(),
    "load js membership",
  ) as { team_id: string } | null;
  if (!mem) throw unauthorized("이 게임의 팀에 소속되어 있지 않아요.");
  return mustOne(await db().from("js_teams").select("*").eq("id", mem.team_id).single(), "load js team") as JsTeamRow;
}

/** 정보 상점 구매 (Lv.1: 100 / Lv.2: 250 / Lv.3: 500 선착순 1팀 원자적 락) */
export async function buyJsInfo(participantId: string, level: 1 | 2 | 3) {
  const session = await getSession();
  const game = await latestJsGame(session.id);
  if (!game || game.phase !== "SHOP") throw conflict("정보 상점은 상점 페이즈에서만 이용할 수 있어요.");

  const team = await loadMyTeam(game.id, participantId);
  const cost = JOSEPH_SHOP_COSTS[level];
  if (team.cash < cost) throw badRequest(`달란트가 부족해요! (필요: ${cost}, 보유: ${team.cash})`);

  const existing = must(
    await db()
      .from("js_purchases")
      .select("*")
      .eq("game_id", game.id)
      .eq("round_no", game.round_no)
      .eq("team_id", team.id),
    "load team round purchases",
  ) as JsPurchaseRow[];

  if (level === 1 && existing.filter((p) => p.level === 1).length >= 2) {
    throw conflict("시장 상인의 소문은 라운드당 최대 2회까지 구매할 수 있어요.");
  }
  if (level === 2 && existing.some((p) => p.level === 2)) {
    throw conflict("예언자의 예언은 라운드당 1회만 구매할 수 있어요.");
  }

  const sc = scenarioFor(game);
  let contentText = "";

  if (level === 3) {
    // 선착순 1팀 원자적 선점 락!
    const { data: claimed, error } = await db()
      .from("js_games")
      .update({
        revelation_buyer_team_id: team.id,
        revelation_announced_at: new Date().toISOString(),
      })
      .eq("id", game.id)
      .eq("round_no", game.round_no)
      .is("revelation_buyer_team_id", null)
      .select("id");
    if (error || !claimed || claimed.length === 0) {
      throw conflict("⚡ 아쉽지만 다른 가문이 방금 '하나님의 직접 계시'를 먼저 선점했어요!");
    }
    const r = sc.rates;
    const fmt = (v: number) => (v >= 0 ? `+${v}%` : `${v}%`);
    contentText = `[확정 시세] 🌾밀 ${fmt(r.wheat)} / 🐑가축 ${fmt(r.livestock)} / 🫒올리브유 ${fmt(r.oil)} / 🍇포도주 ${fmt(r.wine)}`;
  } else if (level === 2) {
    contentText = sc.prophetRiddle;
  } else {
    const usedTexts = new Set(existing.filter((p) => p.level === 1).map((p) => p.content_text));
    const avail = sc.merchantRumors.filter((t) => !usedTexts.has(t));
    contentText = avail.length > 0 ? avail[randInt(0, avail.length - 1)]! : sc.merchantRumors[0]!;
  }

  // 팀 공동 자본 차감 (낙관적 락)
  const { data: updated, error: cashErr } = await db()
    .from("js_teams")
    .update({ cash: team.cash - cost, version: team.version + 1 })
    .eq("id", team.id)
    .eq("version", team.version)
    .gte("cash", cost)
    .select("id");
  if (cashErr || !updated || updated.length === 0) {
    if (level === 3) {
      await db()
        .from("js_games")
        .update({ revelation_buyer_team_id: null, revelation_announced_at: null })
        .eq("id", game.id)
        .eq("revelation_buyer_team_id", team.id);
    }
    throw conflict("다른 팀원이 동시에 구매해 잔액이 바뀌었어요. 다시 시도해 주세요.");
  }

  must(
    await db().from("js_purchases").insert({
      game_id: game.id,
      round_no: game.round_no,
      team_id: team.id,
      buyer_id: participantId,
      level,
      cost,
      content_text: contentText,
    }),
    "insert js purchase",
  );

  if (level === 3) {
    await notify(
      session.id,
      null,
      "JS_REVELATION",
      `⚡ 속보! [${team.house_name}]이 500 달란트를 바쳐 '하나님의 직접 계시'를 영접했습니다!`,
    );
  }

  await bump(session.id);
  return { contentText };
}

/** 첩보 메모 작성 / 팀 공유 */
export async function saveJsMemo(participantId: string, tags: string[], rawBody: string, isShared: boolean) {
  const session = await getSession();
  const game = await latestJsGame(session.id);
  if (!game || game.phase === "GAME_OVER") throw conflict("진행 중인 게임이 없어요.");

  const body = rawBody.trim().slice(0, 200);
  if (tags.length === 0 && !body) throw badRequest("태그나 메모 내용을 입력해 주세요.");

  const team = await loadMyTeam(game.id, participantId);
  must(
    await db().from("js_memos").insert({
      game_id: game.id,
      round_no: game.round_no,
      team_id: team.id,
      author_id: participantId,
      tags: tags.slice(0, 6),
      body,
      is_shared: isShared,
    }),
    "insert js memo",
  );
  await bump(session.id);
}

/** 4대 자원 실시간 공동 배팅 금액 조절 */
export async function updateJsAllocations(participantId: string, allocs: Record<JsResource, number>) {
  const session = await getSession();
  const game = await latestJsGame(session.id);
  if (!game || game.phase !== "INVEST") throw conflict("투자는 투자 페이즈에서만 조절할 수 있어요.");

  const team = await loadMyTeam(game.id, participantId);
  const w = Math.max(0, Math.floor(allocs.wheat || 0));
  const l = Math.max(0, Math.floor(allocs.livestock || 0));
  const o = Math.max(0, Math.floor(allocs.oil || 0));
  const wi = Math.max(0, Math.floor(allocs.wine || 0));
  const total = w + l + o + wi;
  if (total > team.cash) throw badRequest(`보유 현금(${team.cash} 달란트)을 초과해 투자할 수 없어요.`);

  must(
    await db()
      .from("js_teams")
      .update({
        alloc_wheat: w,
        alloc_livestock: l,
        alloc_oil: o,
        alloc_wine: wi,
        is_confirmed: false,
        confirmed_voters: [],
        version: team.version + 1,
      })
      .eq("id", team.id),
    "update js allocations",
  );
  await bump(session.id);
}

/** 팀 투자 확정 동의 (과반수 달성 시 즉시 확정) */
export async function confirmJsInvestment(participantId: string) {
  const session = await getSession();
  const game = await latestJsGame(session.id);
  if (!game || game.phase !== "INVEST") throw conflict("투자 페이즈가 아니에요.");

  const team = await loadMyTeam(game.id, participantId);
  const voters = new Set(team.confirmed_voters ?? []);
  voters.add(participantId);
  const needed = Math.ceil(Math.max(1, team.member_count) / 2);
  const confirmed = voters.size >= needed;

  must(
    await db()
      .from("js_teams")
      .update({ confirmed_voters: [...voters], is_confirmed: confirmed })
      .eq("id", team.id),
    "confirm js investment",
  );

  // 전 팀 확정 시 조기 정산
  const allTeams = must(await db().from("js_teams").select("is_confirmed").eq("game_id", game.id), "check all confirmed") as {
    is_confirmed: boolean;
  }[];
  if (allTeams.length > 0 && allTeams.every((t) => t.is_confirmed)) {
    await advanceJsPhase(true, session.id);
    return;
  }

  await bump(session.id);
}

/** 페이즈 전환 (타이머 만료 자동 전환 또는 진행자 비상 강제 전환) */
export async function advanceJsPhase(force = false, sessionId?: string) {
  const session = sessionId ? { id: sessionId } : await getSession();
  const game = await latestJsGame(session.id);
  if (!game || game.phase === "GAME_OVER") return;

  if (!force && game.phase_ends_at && Date.parse(game.phase_ends_at) > Date.now()) {
    return;
  }

  const now = Date.now();
  const nextPhaseMap: Record<Exclude<JsPhase, "GAME_OVER">, JsPhase> = {
    SHOP: "NEGOTIATION",
    NEGOTIATION: "INVEST",
    INVEST: "RESULT",
    RESULT: game.round_no >= 6 ? "GAME_OVER" : "SHOP",
  };
  const nextPhase = nextPhaseMap[game.phase];
  const nextRoundNo = game.phase === "RESULT" && nextPhase === "SHOP" ? game.round_no + 1 : game.round_no;
  const nextEndsAt =
    nextPhase === "GAME_OVER" ? null : new Date(now + JOSEPH_PHASE_SEC[nextPhase] * 1000).toISOString();

  // 원자적 페이즈 전이 선점
  const { data: claimed, error } = await db()
    .from("js_games")
    .update({
      phase: nextPhase,
      round_no: nextRoundNo,
      phase_ends_at: nextEndsAt,
      revelation_buyer_team_id: game.phase === "RESULT" && nextPhase === "SHOP" ? null : game.revelation_buyer_team_id,
      revelation_announced_at: game.phase === "RESULT" && nextPhase === "SHOP" ? null : game.revelation_announced_at,
    })
    .eq("id", game.id)
    .eq("phase", game.phase)
    .eq("round_no", game.round_no)
    .select("id");
  if (error || !claimed || claimed.length === 0) return;

  const teams = must(await db().from("js_teams").select("*").eq("game_id", game.id), "load js teams for advance") as JsTeamRow[];

  // INVEST → RESULT: 4대 자원 시세 정산
  if (game.phase === "INVEST" && nextPhase === "RESULT") {
    const sc = scenarioFor(game);
    for (const t of teams) {
      const invested = t.alloc_wheat + t.alloc_livestock + t.alloc_oil + t.alloc_wine;
      const remainCash = Math.max(0, t.cash - invested);
      const pW = Math.round((t.alloc_wheat * sc.rates.wheat) / 100);
      const pL = Math.round((t.alloc_livestock * sc.rates.livestock) / 100);
      const pO = Math.round((t.alloc_oil * sc.rates.oil) / 100);
      const pWi = Math.round((t.alloc_wine * sc.rates.wine) / 100);
      const nextCash = Math.max(0, remainCash + invested + pW + pL + pO + pWi);

      must(
        await db()
          .from("js_teams")
          .update({
            cash: nextCash,
            alloc_wheat: 0,
            alloc_livestock: 0,
            alloc_oil: 0,
            alloc_wine: 0,
            is_confirmed: false,
            confirmed_voters: [],
            last_round_profit: { wheat: pW, livestock: pL, oil: pO, wine: pWi },
            version: t.version + 1,
          })
          .eq("id", t.id),
        "settle team round",
      );
    }
  }

  // 5라운드 시작 시 누적 4위(최하위) 팀에게 Lv.1 시장 상인의 소문 무료 지급!
  if (game.phase === "RESULT" && nextPhase === "SHOP" && nextRoundNo === 5) {
    const sorted = [...teams].sort((a, b) => a.cash - b.cash);
    const lastPlace = sorted[0];
    if (lastPlace) {
      const sc5 = scenarioFor({ scenario_set: game.scenario_set, round_no: 5 });
      must(
        await db().from("js_purchases").insert({
          game_id: game.id,
          round_no: 5,
          team_id: lastPlace.id,
          buyer_id: null,
          level: 1,
          cost: 0,
          content_text: `[5R 역전 보너스] ${sc5.merchantRumors[0]!}`,
        }),
        "grant 4th place rumor",
      );
    }
  }

  // GAME_OVER: 1위 팀 결정 + 우승 팀 전원에게 동일 우승 보상 지급!
  if (nextPhase === "GAME_OVER") {
    const sorted = [...teams].sort((a, b) => b.cash - a.cash);
    const winnerTeam = sorted[0];
    if (winnerTeam) {
      must(await db().from("js_games").update({ winner_team_id: winnerTeam.id }).eq("id", game.id), "set js winner");
      const members = must(
        await db().from("js_members").select("participant_id").eq("game_id", game.id).eq("team_id", winnerTeam.id),
        "load winner team members",
      ) as { participant_id: string }[];
      for (const m of members) {
        await grantReward(session.id, m.participant_id, "WINNER", `요셉의 창고 우승 (${winnerTeam.house_name})`);
      }
      await notify(
        session.id,
        null,
        "JS_WINNER",
        `🏆 요셉의 창고 종료! [${winnerTeam.house_name}]이 총 ${winnerTeam.cash.toLocaleString()} 달란트로 우승! 팀원 전원에게 우승 보상이 지급되었습니다!`,
      );
    }
  }

  await bump(session.id);
}

/** 요셉의 창고 참가자 뷰 (타 팀 정보·미공개 시세 절대 미노출) */
export async function buildJsView(
  session: SessionRow,
  all: ParticipantRow[],
  meId: string,
): Promise<JosephStorehouseView | null> {
  if (session.active_game !== "JOSEPH_STOREHOUSE") return null;
  const game = await latestJsGame(session.id);
  if (!game) return null;

  // 타이머 만료 lazy 전환
  if (game.phase !== "GAME_OVER" && game.phase_ends_at && Date.parse(game.phase_ends_at) <= Date.now()) {
    await advanceJsPhase(false, session.id);
  }
  const freshGame = (await latestJsGame(session.id)) ?? game;

  const [teamsRes, membersRes, purchasesRes, memosRes] = await Promise.all([
    db().from("js_teams").select("*").eq("game_id", freshGame.id),
    db().from("js_members").select("*").eq("game_id", freshGame.id),
    db().from("js_purchases").select("*").eq("game_id", freshGame.id).order("created_at", { ascending: true }),
    db().from("js_memos").select("*").eq("game_id", freshGame.id).order("created_at", { ascending: false }),
  ]);

  const teams = must(teamsRes, "view js teams") as JsTeamRow[];
  const members = must(membersRes, "view js members") as JsMemberRow[];
  const purchases = must(purchasesRes, "view js purchases") as JsPurchaseRow[];
  const memos = must(memosRes, "view js memos") as JsMemoRow[];

  const myMem = members.find((m) => m.participant_id === meId);
  const myTeam = myMem ? teams.find((t) => t.id === myMem.team_id) ?? null : null;
  if (!myTeam) return null;

  const byId = new Map(all.map((p) => [p.id, p]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const sc = scenarioFor(freshGame);

  const myTeamPurchases = purchases
    .filter((p) => p.team_id === myTeam.id && p.round_no === freshGame.round_no)
    .map((p) => ({
      id: p.id,
      roundNo: p.round_no,
      level: p.level,
      cost: p.cost,
      contentText: p.content_text,
      buyerName: p.buyer_id ? byId.get(p.buyer_id)?.name ?? null : "시스템 보너스",
    }));

  const myMemos = memos
    .filter((m) => m.author_id === meId)
    .slice(0, 30)
    .map((m) => ({
      id: m.id,
      roundNo: m.round_no,
      authorId: m.author_id,
      authorName: byId.get(m.author_id)?.name ?? "",
      tags: m.tags ?? [],
      body: m.body,
      isShared: m.is_shared,
      createdAt: m.created_at,
    }));

  const teamSharedMemos = memos
    .filter((m) => m.team_id === myTeam.id && m.is_shared)
    .slice(0, 40)
    .map((m) => ({
      id: m.id,
      roundNo: m.round_no,
      authorId: m.author_id,
      authorName: byId.get(m.author_id)?.name ?? "",
      tags: m.tags ?? [],
      body: m.body,
      isShared: true,
      createdAt: m.created_at,
    }));

  const rankings = [...teams]
    .sort((a, b) => b.cash - a.cash)
    .map((t) => ({
      id: t.id,
      houseName: t.house_name,
      memberCount: t.member_count,
      initialBonus: t.initial_bonus,
      totalAssets: t.cash,
      cash: t.cash,
      members: members
        .filter((m) => m.team_id === t.id)
        .map((m) => ({ id: m.participant_id, name: byId.get(m.participant_id)?.name ?? "" })),
      isMyTeam: t.id === myTeam.id,
    }));

  const neededConfirm = Math.ceil(Math.max(1, myTeam.member_count) / 2);
  const revealedRates = freshGame.phase === "RESULT" || freshGame.phase === "GAME_OVER" ? sc.rates : null;

  return {
    kind: "JOSEPH_STOREHOUSE",
    gameId: freshGame.id,
    gameNo: freshGame.game_no,
    roundNo: freshGame.round_no,
    phase: freshGame.phase,
    phaseEndsAt: freshGame.phase_ends_at,
    roundTheme: sc.theme,
    streetRumor: sc.streetRumor,
    revelationSoldOut: freshGame.revelation_buyer_team_id !== null,
    revelationBuyerHouse: freshGame.revelation_buyer_team_id
      ? teamById.get(freshGame.revelation_buyer_team_id)?.house_name ?? null
      : null,
    revelationAnnouncedAt: freshGame.revelation_announced_at,
    myTeam: {
      id: myTeam.id,
      houseName: myTeam.house_name,
      memberCount: myTeam.member_count,
      initialBonus: myTeam.initial_bonus,
      cash: myTeam.cash,
      allocations: {
        wheat: myTeam.alloc_wheat,
        livestock: myTeam.alloc_livestock,
        oil: myTeam.alloc_oil,
        wine: myTeam.alloc_wine,
      },
      isConfirmed: myTeam.is_confirmed,
      confirmedCount: (myTeam.confirmed_voters ?? []).length,
      neededConfirmCount: neededConfirm,
      myConfirmed: (myTeam.confirmed_voters ?? []).includes(meId),
      lastRoundProfit: myTeam.last_round_profit,
      lv1PurchasedThisRound: myTeamPurchases.filter((p) => p.level === 1 && p.cost > 0).length,
      lv2PurchasedThisRound: myTeamPurchases.some((p) => p.level === 2),
    },
    myTeamPurchases,
    myMemos,
    teamSharedMemos,
    rankings,
    revealedRates,
    winnerHouse: freshGame.winner_team_id ? teamById.get(freshGame.winner_team_id)?.house_name ?? null : null,
    history:
      freshGame.phase === "GAME_OVER"
        ? purchases.map((p) => ({
            roundNo: p.round_no,
            houseName: teamById.get(p.team_id)?.house_name ?? "",
            level: p.level,
            cost: p.cost,
          }))
        : null,
  };
}
