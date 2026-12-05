import "server-only";
import { DM_VOTE_DURATION_SEC } from "@/lib/config";
import { buildSingleCycle } from "@/lib/game/cycle";
import type { DangerousManitoView, DmPhase } from "@/lib/types";
import { badRequest, conflict, unauthorized } from "../http";
import {
  bump,
  getSession,
  grantReward,
  listParticipants,
  notify,
  randInt,
  type ParticipantRow,
  type SessionRow,
} from "../repo";
import { db, must, mustOne } from "../supabase";

interface DmRoundRow {
  id: string;
  session_id: string;
  round_no: number;
  phase: DmPhase;
  first_questioner_id: string | null;
  winner_id: string | null;
  last_toast: string | null;
  started_at: string;
  playing_started_at: string | null;
}

interface DmPlayerRow {
  id: string;
  round_id: string;
  participant_id: string;
  target_id: string;
  forbidden_word: string | null;
  forbidden_action: string | null;
  submitted_at: string | null;
  yellow_cards: number;
  is_out: boolean;
  out_reason: "WORD" | "ACTION" | null;
  out_at: string | null;
}

interface DmVoteRow {
  id: string;
  round_id: string;
  accuser_id: string;
  accused_id: string;
  kind: "WORD" | "ACTION";
  vote_ends_at: string;
  status: "OPEN" | "PASSED" | "REJECTED";
  resolved_at: string | null;
}

interface DmBallotRow {
  vote_id: string;
  voter_id: string;
  approve: boolean;
}

const BOT_WORDS = ["진짜", "아니", "근데", "약간", "대박", "오케이", "헐", "솔직히"];
const BOT_ACTIONS = ["머리 만지기", "팔짱 끼기", "물 마시기", "박수 치기", "손 흔들기", "턱 괴기"];

async function latestDmRound(sessionId: string): Promise<DmRoundRow | null> {
  const rows = must(
    await db().from("dm_rounds").select("*").eq("session_id", sessionId).order("round_no", { ascending: false }).limit(1),
    "latest dm round",
  ) as DmRoundRow[];
  return rows[0] ?? null;
}

/** 위험한 마니또 새 판 시작 (본게임 마니또 고리와 완전 독립 매칭!) */
export async function startDmRound() {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("본게임이 진행 중일 때만 시작할 수 있어요.");

  const all = await listParticipants(session.id);
  if (all.length < 3) throw badRequest("최소 3명 이상이 필요해요.");

  const prev = await latestDmRound(session.id);
  const roundNo = (prev?.round_no ?? 0) + 1;

  const round = mustOne(
    await db()
      .from("dm_rounds")
      .insert({ session_id: session.id, round_no: roundNo, phase: "SETUP" })
      .select("*")
      .single(),
    "create dm round",
  ) as DmRoundRow;

  const cycle = buildSingleCycle(all.map((p) => p.id));
  const playerRows = cycle.map((c) => ({
    round_id: round.id,
    participant_id: c.giver,
    target_id: c.receiver,
  }));
  must(await db().from("dm_players").insert(playerRows), "insert dm players");

  // 봇은 자동으로 금기어/금지행동 제출
  const bots = all.filter((p) => p.is_bot);
  for (const bot of bots) {
    const link = cycle.find((c) => c.giver === bot.id);
    if (!link) continue;
    must(
      await db()
        .from("dm_players")
        .update({
          forbidden_word: BOT_WORDS[randInt(0, BOT_WORDS.length - 1)]!,
          forbidden_action: BOT_ACTIONS[randInt(0, BOT_ACTIONS.length - 1)]!,
        })
        .eq("round_id", round.id)
        .eq("participant_id", link.receiver),
      "bot fill target taboo",
    );
    must(
      await db()
        .from("dm_players")
        .update({ submitted_at: new Date().toISOString() })
        .eq("round_id", round.id)
        .eq("participant_id", bot.id),
      "bot mark submitted",
    );
  }

  must(
    await db()
      .from("game_sessions")
      .update({ active_game: "DANGEROUS_MANITO", is_break_time: false })
      .eq("id", session.id),
    "activate dm game",
  );

  // 만약 전부 봇이라 이미 전원 제출됐으면 바로 PLAYING 전환
  await maybeStartDmPlaying(session.id, round.id, all);
  await bump(session.id);
  return round;
}

async function maybeStartDmPlaying(sessionId: string, roundId: string, all: ParticipantRow[]) {
  const players = must(
    await db().from("dm_players").select("id, participant_id, submitted_at").eq("round_id", roundId),
    "check dm setup",
  ) as { id: string; participant_id: string; submitted_at: string | null }[];

  if (players.length > 0 && players.every((p) => p.submitted_at !== null)) {
    const first = players[randInt(0, players.length - 1)]!;
    const firstName = all.find((p) => p.id === first.participant_id)?.name ?? "";
    await db()
      .from("dm_rounds")
      .update({
        phase: "PLAYING",
        first_questioner_id: first.participant_id,
        playing_started_at: new Date().toISOString(),
        last_toast: `🎤 첫 번째 질문자는 ${firstName}님입니다!`,
      })
      .eq("id", roundId)
      .eq("phase", "SETUP");
    await notify(sessionId, null, "DM_STARTED", `🚨 위험한 마니또 시작! 첫 번째 질문자는 ${firstName}님입니다!`);
  }
}

export async function submitDmSetup(participantId: string, rawWord: string, rawAction: string) {
  const word = rawWord.trim();
  const action = rawAction.trim();
  if (!word || word.length > 30) throw badRequest("금지어는 1~30자로 입력해 주세요.");
  if (!action || action.length > 40) throw badRequest("금지행동은 1~40자로 입력해 주세요.");

  const session = await getSession();
  const round = await latestDmRound(session.id);
  if (!round || round.phase !== "SETUP") throw conflict("지금은 금기를 입력하는 단계가 아니에요.");

  const meRow = must(
    await db()
      .from("dm_players")
      .select("*")
      .eq("round_id", round.id)
      .eq("participant_id", participantId)
      .maybeSingle(),
    "load dm player",
  ) as DmPlayerRow | null;
  if (!meRow) throw unauthorized();

  // 대상자 행에 금지어·금지행동 저장
  must(
    await db()
      .from("dm_players")
      .update({ forbidden_word: word, forbidden_action: action })
      .eq("round_id", round.id)
      .eq("participant_id", meRow.target_id),
    "save target taboo",
  );
  // 내 제출 완료 표시
  must(
    await db()
      .from("dm_players")
      .update({ submitted_at: new Date().toISOString() })
      .eq("id", meRow.id),
    "mark dm submitted",
  );

  const all = await listParticipants(session.id);
  await maybeStartDmPlaying(session.id, round.id, all);
  await bump(session.id);
}

/** 고발 트리거 (동시성 락: PLAYING → VOTING 원자적 선점 + 고발자 자동 찬성 1표) */
export async function accuseDmPlayer(accuserId: string, accusedId: string, kind: "WORD" | "ACTION") {
  if (accuserId === accusedId) throw badRequest("자기 자신은 고발할 수 없어요.");
  const session = await getSession();
  const round = await latestDmRound(session.id);
  if (!round || round.phase !== "PLAYING") throw conflict("지금은 고발할 수 없어요. (다른 투표가 진행 중일 수 있어요)");

  const players = must(
    await db().from("dm_players").select("*").eq("round_id", round.id),
    "load dm players",
  ) as DmPlayerRow[];

  const accuser = players.find((p) => p.participant_id === accuserId);
  const accused = players.find((p) => p.participant_id === accusedId);
  if (!accuser) throw unauthorized();
  if (accuser.is_out) throw conflict("탈락한 참가자는 배심원 투표만 참여할 수 있어요.");
  if (!accused || accused.is_out) throw conflict("이미 탈락한 참가자예요.");

  // 원자적 락: PLAYING → VOTING
  const { data: locked, error } = await db()
    .from("dm_rounds")
    .update({ phase: "VOTING" })
    .eq("id", round.id)
    .eq("phase", "PLAYING")
    .select("id");
  if (error || !locked || locked.length === 0) {
    throw conflict("다른 참가자가 방금 먼저 고발했어요!");
  }

  const voteEndsAt = new Date(Date.now() + DM_VOTE_DURATION_SEC * 1000).toISOString();
  const vote = mustOne(
    await db()
      .from("dm_votes")
      .insert({
        round_id: round.id,
        accuser_id: accuserId,
        accused_id: accusedId,
        kind,
        vote_ends_at: voteEndsAt,
        status: "OPEN",
      })
      .select("*")
      .single(),
    "create dm vote",
  ) as DmVoteRow;

  // 고발자 자동 인정 1표
  must(
    await db().from("dm_vote_ballots").insert({ vote_id: vote.id, voter_id: accuserId, approve: true }),
    "accuser auto ballot",
  );

  await checkAndResolveVote(session.id, round.id, vote, players);
  await bump(session.id);
}

/** 배심원 투표 (탈락자 포함 전원 참여, 피고발자 제외) */
export async function voteDm(voterId: string, approve: boolean) {
  const session = await getSession();
  const round = await latestDmRound(session.id);
  if (!round || round.phase !== "VOTING") throw conflict("진행 중인 투표가 없어요.");

  const vote = must(
    await db().from("dm_votes").select("*").eq("round_id", round.id).eq("status", "OPEN").maybeSingle(),
    "load open vote",
  ) as DmVoteRow | null;
  if (!vote) throw conflict("이미 종료된 투표예요.");
  if (vote.accused_id === voterId) throw badRequest("피고발자 본인은 투표할 수 없어요.");

  const { error } = await db()
    .from("dm_vote_ballots")
    .upsert({ vote_id: vote.id, voter_id: voterId, approve }, { onConflict: "vote_id,voter_id" });
  if (error) throw new Error(`[db] dm ballot: ${error.message}`);

  const players = must(
    await db().from("dm_players").select("*").eq("round_id", round.id),
    "load dm players for vote",
  ) as DmPlayerRow[];

  await checkAndResolveVote(session.id, round.id, vote, players);
  await bump(session.id);
}

/** 투표 제한시간 만료 시 클라이언트/스케줄러가 호출하는 판정 트리거 */
export async function resolveDmVoteIfExpired(sessionId?: string) {
  const session = sessionId ? { id: sessionId } : await getSession();
  const round = await latestDmRound(session.id);
  if (!round || round.phase !== "VOTING") return;

  const vote = must(
    await db().from("dm_votes").select("*").eq("round_id", round.id).eq("status", "OPEN").maybeSingle(),
    "load open vote expire",
  ) as DmVoteRow | null;
  if (!vote) return;
  if (Date.parse(vote.vote_ends_at) > Date.now()) return;

  const players = must(
    await db().from("dm_players").select("*").eq("round_id", round.id),
    "load dm players expire",
  ) as DmPlayerRow[];

  await checkAndResolveVote(session.id, round.id, vote, players, true);
  await bump(session.id);
}

async function checkAndResolveVote(
  sessionId: string,
  roundId: string,
  vote: DmVoteRow,
  players: DmPlayerRow[],
  forceTimeout = false,
) {
  const ballots = must(
    await db().from("dm_vote_ballots").select("*").eq("vote_id", vote.id),
    "load ballots",
  ) as DmBallotRow[];

  const eligibleCount = Math.max(1, players.length - 1);
  const neededYes = Math.ceil(eligibleCount / 2);
  const yesCount = ballots.filter((b) => b.approve).length;
  const noCount = ballots.filter((b) => !b.approve).length;
  const remaining = eligibleCount - (yesCount + noCount);

  let outcome: "PASSED" | "REJECTED" | null = null;
  if (yesCount >= neededYes) outcome = "PASSED";
  else if (yesCount + remaining < neededYes || forceTimeout || Date.parse(vote.vote_ends_at) <= Date.now()) {
    outcome = "REJECTED";
  }
  if (!outcome) return;

  // 원자적 판정 선점
  const { data: closed, error } = await db()
    .from("dm_votes")
    .update({ status: outcome, resolved_at: new Date().toISOString() })
    .eq("id", vote.id)
    .eq("status", "OPEN")
    .select("id");
  if (error || !closed || closed.length === 0) return;

  const all = await listParticipants(sessionId);
  const accusedName = all.find((p) => p.id === vote.accused_id)?.name ?? "참가자";

  if (outcome === "REJECTED") {
    must(
      await db()
        .from("dm_rounds")
        .update({ phase: "PLAYING", last_toast: `✅ ${accusedName}님에 대한 고발이 기각되었습니다. 대화를 이어가세요!` })
        .eq("id", roundId),
      "dm reject back to playing",
    );
    return;
  }

  // 가결 처리: 옐로카드 +1, 2장 누적 시 레드카드 아웃
  const accusedRow = players.find((p) => p.participant_id === vote.accused_id)!;
  const nextYellow = Math.min(2, accusedRow.yellow_cards + 1);
  const isOut = nextYellow >= 2;

  must(
    await db()
      .from("dm_players")
      .update({
        yellow_cards: nextYellow,
        is_out: isOut,
        out_reason: isOut ? vote.kind : null,
        out_at: isOut ? new Date().toISOString() : null,
      })
      .eq("id", accusedRow.id),
    "apply yellow/red card",
  );

  // 고발 성공자(accuser)에게 특수 미션 보상(선택) 대신, 생존자 1명 남았는지 체크
  const alive = players.filter((p) => (p.participant_id === vote.accused_id ? !isOut : !p.is_out));

  if (alive.length <= 1) {
    const winner = alive[0];
    const winnerName = winner ? all.find((p) => p.id === winner.participant_id)?.name ?? "" : "";
    must(
      await db()
        .from("dm_rounds")
        .update({
          phase: "GAME_OVER",
          winner_id: winner?.participant_id ?? null,
          last_toast: `🏆 ${winnerName}님이 최후의 1인으로 우승했습니다!`,
        })
        .eq("id", roundId),
      "dm game over",
    );
    if (winner) {
      await grantReward(sessionId, winner.participant_id, "WINNER", "위험한 마니또 우승 보상");
      await notify(
        sessionId,
        null,
        "DM_WINNER",
        `🏆 위험한 마니또 종료! 최후의 1인 ${winnerName}님에게 우승 선택 보상(SR 아이템 vs 힌트 2~5장)이 지급되었습니다!`,
      );
    }
  } else {
    const toast = isOut
      ? `🟥 ${accusedName}님 레드카드 아웃! (${vote.kind === "WORD" ? "금지어" : "금지행동"} 적발)`
      : `🟨 ${accusedName}님 고발 인정! 옐로카드 1장 누적`;
    must(
      await db().from("dm_rounds").update({ phase: "PLAYING", last_toast: toast }).eq("id", roundId),
      "dm pass back to playing",
    );
  }
}

/** 위험한 마니또 참가자 뷰 (보안 불변식: 생존 중인 본인 금기 & 피고발자 투표 대상 텍스트는 무조건 null) */
export async function buildDmView(
  session: SessionRow,
  all: ParticipantRow[],
  meId: string,
  photoUrls: Map<string, string>,
): Promise<DangerousManitoView | null> {
  if (session.active_game !== "DANGEROUS_MANITO") return null;
  const round = await latestDmRound(session.id);
  if (!round) return null;

  // 만료 투표 lazy 판정
  if (round.phase === "VOTING") {
    await resolveDmVoteIfExpired(session.id);
  }
  const freshRound = (await latestDmRound(session.id)) ?? round;

  const players = must(
    await db().from("dm_players").select("*").eq("round_id", freshRound.id),
    "view dm players",
  ) as DmPlayerRow[];

  const byId = new Map(all.map((p) => [p.id, p]));
  const assignedByMap = new Map<string, string>();
  for (const p of players) {
    assignedByMap.set(p.target_id, byId.get(p.participant_id)?.name ?? "");
  }

  const meRow = players.find((p) => p.participant_id === meId);
  const setupTarget = meRow ? byId.get(meRow.target_id) : null;

  let activeVoteView: DangerousManitoView["activeVote"] = null;
  if (freshRound.phase === "VOTING") {
    const vote = must(
      await db().from("dm_votes").select("*").eq("round_id", freshRound.id).eq("status", "OPEN").maybeSingle(),
      "view dm vote",
    ) as DmVoteRow | null;
    if (vote) {
      const ballots = must(
        await db().from("dm_vote_ballots").select("*").eq("vote_id", vote.id),
        "view dm ballots",
      ) as DmBallotRow[];
      const accusedRow = players.find((p) => p.participant_id === vote.accused_id);
      const isAccused = vote.accused_id === meId;
      const isAccuser = vote.accuser_id === meId;
      const eligibleCount = Math.max(1, players.length - 1);
      const myBallot = ballots.find((b) => b.voter_id === meId);

      activeVoteView = {
        id: vote.id,
        accuserId: vote.accuser_id,
        accuserName: byId.get(vote.accuser_id)?.name ?? "",
        accusedId: vote.accused_id,
        accusedName: byId.get(vote.accused_id)?.name ?? "",
        kind: vote.kind,
        // 피고발자 본인에게는 절대 금지어/금지행동 노출 금지!
        targetText: isAccused
          ? null
          : vote.kind === "WORD"
            ? (accusedRow?.forbidden_word ?? null)
            : (accusedRow?.forbidden_action ?? null),
        voteEndsAt: vote.vote_ends_at,
        myRole: isAccused ? "ACCUSED" : isAccuser ? "ACCUSER" : "JURY",
        myVote: myBallot ? myBallot.approve : null,
        yesCount: ballots.filter((b) => b.approve).length,
        noCount: ballots.filter((b) => !b.approve).length,
        eligibleCount,
        neededYes: Math.ceil(eligibleCount / 2),
      };
    }
  }

  const winnerPart = freshRound.winner_id ? byId.get(freshRound.winner_id) : null;

  return {
    kind: "DANGEROUS_MANITO",
    roundId: freshRound.id,
    roundNo: freshRound.round_no,
    phase: freshRound.phase,
    firstQuestionerName: freshRound.first_questioner_id ? byId.get(freshRound.first_questioner_id)?.name ?? null : null,
    playingStartedAt: freshRound.playing_started_at,
    lastToast: freshRound.last_toast,
    setupProgress: {
      submitted: players.filter((p) => p.submitted_at !== null).length,
      total: players.length,
    },
    mySetupTarget:
      meRow && setupTarget
        ? {
            id: setupTarget.id,
            name: setupTarget.name,
            selfieUrl: setupTarget.selfie_path ? photoUrls.get(setupTarget.selfie_path) ?? null : null,
            submitted: meRow.submitted_at !== null,
          }
        : null,
    myStatus: {
      yellowCards: meRow?.yellow_cards ?? 0,
      isOut: meRow?.is_out ?? false,
      outReason: meRow?.out_reason ?? null,
    },
    players: players.map((p) => {
      const part = byId.get(p.participant_id);
      const isSelf = p.participant_id === meId;
      const canRevealTaboo = !isSelf || p.is_out || freshRound.phase === "GAME_OVER";
      const canRevealAssigner = p.is_out || freshRound.phase === "GAME_OVER";
      return {
        participantId: p.participant_id,
        name: part?.name ?? "",
        selfieUrl: part?.selfie_path ? photoUrls.get(part.selfie_path) ?? null : null,
        yellowCards: p.yellow_cards,
        isOut: p.is_out,
        outReason: p.out_reason,
        forbiddenWord: canRevealTaboo ? p.forbidden_word : null,
        forbiddenAction: canRevealTaboo ? p.forbidden_action : null,
        assignedByName: canRevealAssigner ? assignedByMap.get(p.participant_id) ?? null : null,
      };
    }),
    activeVote: activeVoteView,
    winner: winnerPart
      ? {
          id: winnerPart.id,
          name: winnerPart.name,
          selfieUrl: winnerPart.selfie_path ? photoUrls.get(winnerPart.selfie_path) ?? null : null,
        }
      : null,
  };
}
