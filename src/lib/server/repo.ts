import "server-only";
import type { ActiveGame, ItemCode, ItemGrade, RewardTier, SessionStatus } from "@/lib/types";
import { db, must, mustOne } from "./supabase";

export interface SessionRow {
  id: string;
  code: string;
  status: SessionStatus;
  revision: number;
  active_game: ActiveGame;
  is_break_time: boolean;
  mission_auto: boolean;
  next_mission_at: string | null;
  started_at: string | null;
}

export interface ParticipantRow {
  id: string;
  session_id: string;
  name: string;
  pin_hash: string;
  selfie_path: string | null;
  is_ready: boolean;
  is_bot: boolean;
  is_host: boolean;
  team_leader_id: string | null;
  failed_pin_attempts: number;
  locked_until: string | null;
  ai_credits: number;
  fail_count: number;
  guess_cooldown_until: string | null;
  immune_until: string | null;
  cloaked_until: string | null;
  required_hints_delta: number;
  radar_detect_until: string | null;
  hide_fail_alert_once: boolean;
  mission_boost_until: string | null;
  extra_cooldown_penalty_min: number;
  next_quiz_at: string | null;
  next_photo_mission_at: string | null;
  created_at: string;
}

export interface ProfileAnswerRow {
  id: string;
  session_id: string;
  participant_id: string;
  question_index: number;
  answer: string;
}

export interface ManitoLinkRow {
  id: string;
  session_id: string;
  position: number;
  giver_id: string;
  receiver_id: string;
  status: "ACTIVE" | "CAPTURED" | "REASSIGNED";
  created_at: string;
}

/** 게임 시작 시 최초로 배정받은 '내가 섬기는 친구(마니또 대상)' ID — 꼬리잡기 후에도 절대 불변 */
export function originalTargetIdOf(allLinks: ManitoLinkRow[], participantId: string): string | null {
  const mine = allLinks.filter((l) => l.giver_id === participantId);
  if (mine.length === 0) return null;
  mine.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return mine[0]!.receiver_id;
}

export interface HintCardRow {
  id: string;
  session_id: string;
  subject_id: string;
  question_index: number;
  owner_id: string | null;
  acquired_via: "DECK" | "GACHA" | "TRADE" | "CAPTURE" | "ITEM" | "BABYLON";
  is_team_badge: boolean;
  updated_at: string;
}

export interface PendingRewardRow {
  id: string;
  session_id: string;
  participant_id: string;
  tier: RewardTier;
  source_label: string;
  claimed_at: string | null;
  chosen_type: "ITEM" | "HINT" | null;
  created_at: string;
}

export interface PlayerItemRow {
  id: string;
  session_id: string;
  owner_id: string;
  item_code: ItemCode;
  grade: ItemGrade;
  used_at: string | null;
  created_at: string;
}

export interface TradeOfferRow {
  id: string;
  session_id: string;
  from_id: string;
  to_id: string;
  offered_card_id: string;
  requested_card_id: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  created_at: string;
}

export interface DirectMessageRow {
  id: string;
  session_id: string;
  from_id: string;
  to_id: string;
  body: string;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  session_id: string;
  recipient_id: string | null;
  kind: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface GeneralQuizRow {
  id: string;
  session_id: string;
  participant_id: string;
  quiz_key: string;
  category: "COMMON" | "BIBLE";
  kind: "OX" | "CHOICE";
  question: string;
  options: string[];
  answer_index: number;
  expires_at: string;
  answered_at: string | null;
  chosen_index: number | null;
  is_correct: boolean | null;
}

export interface PhotoMissionRow {
  id: string;
  session_id: string;
  participant_id: string;
  mission_code: string;
  requires_target: boolean;
  opened_at: string;
  deadline_at: string;
  photo_path: string | null;
  status: "OPEN" | "PASSED" | "REJECTED" | "APPEALED";
  ai_reason: string | null;
  ai_comment: string | null;
  submitted_at: string | null;
}

export interface AiQuestionRow {
  id: string;
  session_id: string;
  participant_id: string;
  mode: "DEDUCTION" | "COMPARE" | "DEFENSE";
  compare_target_id: string | null;
  question: string;
  verdict: "YES" | "NO" | "PARTLY" | "UNKNOWN";
  answer: string;
  created_at: string;
}

/** 단일 세션 ('main') 조회 (없으면 자동 생성) */
export async function getSession(): Promise<SessionRow> {
  const existing = must(
    await db().from("game_sessions").select("*").eq("code", "main").maybeSingle(),
    "get session",
  ) as SessionRow | null;
  if (existing) return existing;
  return mustOne(
    await db().from("game_sessions").insert({ code: "main" }).select("*").single(),
    "create default session",
  ) as SessionRow;
}

/** 변경 신호 +1 → 구독 중인 모든 클라이언트 재조회 트리거 */
export async function bump(sessionId: string): Promise<void> {
  const { error } = await db().rpc("bump_revision", { p_session: sessionId });
  if (error) throw new Error(`[db] bump_revision: ${error.message}`);
}

export async function listParticipants(sessionId: string): Promise<ParticipantRow[]> {
  return must(
    await db().from("participants").select("*").eq("session_id", sessionId).order("created_at", { ascending: true }),
    "list participants",
  ) as ParticipantRow[];
}

export async function getParticipant(participantId: string): Promise<ParticipantRow | null> {
  return must(
    await db().from("participants").select("*").eq("id", participantId).maybeSingle(),
    "get participant",
  ) as ParticipantRow | null;
}

/** 참가자의 팀 리더 ID (독립 리더면 자기 자신 ID) */
export function leaderOf(p: Pick<ParticipantRow, "id" | "team_leader_id">): string {
  return p.team_leader_id ?? p.id;
}

/** 같은 팀 멤버 IDs 반환 */
export function teamMemberIds(all: ParticipantRow[], participantId: string): string[] {
  const me = all.find((p) => p.id === participantId);
  if (!me) return [participantId];
  const lid = leaderOf(me);
  return all.filter((p) => leaderOf(p) === lid).map((p) => p.id);
}

/** 알림 등록 (recipientId가 null이면 전체 공지) */
export async function notify(
  sessionId: string,
  recipientId: string | null,
  kind: string,
  message: string,
): Promise<void> {
  must(
    await db().from("notifications").insert({
      session_id: sessionId,
      recipient_id: recipientId,
      kind,
      message,
    }),
    "insert notification",
  );
}

/** 보상 선택권 지급 (일반/특수/우승) */
export async function grantReward(
  sessionId: string,
  participantId: string,
  tier: RewardTier,
  sourceLabel: string,
): Promise<void> {
  must(
    await db().from("pending_rewards").insert({
      session_id: sessionId,
      participant_id: participantId,
      tier,
      source_label: sourceLabel,
    }),
    "grant reward",
  );
}

/** 랜덤 정수 [min, max] (양끝 포함) */
export function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** 배열 셔플 (Fisher-Yates) */
export function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
