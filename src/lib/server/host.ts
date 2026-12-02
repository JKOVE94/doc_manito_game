import "server-only";
import type { ActiveGame } from "@/lib/types";
import { conflict } from "./http";
import { bump, getSession, notify } from "./repo";
import { db, must } from "./supabase";

/** 진행자 또는 관리자: 활성 미니게임 전환 (단일 게임 탭 화면 자동 교체) */
export async function setActiveGame(activeGame: ActiveGame) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("본게임이 진행 중일 때만 미니게임을 전환할 수 있어요.");

  // 미니게임을 켜면 쉬는시간 자동 해제
  const isBreak = activeGame === "NONE" ? session.is_break_time : false;
  must(
    await db()
      .from("game_sessions")
      .update({ active_game: activeGame, is_break_time: isBreak })
      .eq("id", session.id),
    "set active game",
  );

  const label =
    activeGame === "DANGEROUS_MANITO"
      ? "🎮 미니게임 1 [위험한 마니또]가 시작되었습니다! 게임 탭을 확인하세요."
      : activeGame === "JOSEPH_STOREHOUSE"
        ? "🎮 미니게임 2 [요셉의 창고]가 시작되었습니다! 게임 탭을 확인하세요."
        : "⏸️ 미니게임이 종료되고 본게임 자유 시간으로 전환되었습니다.";
  await notify(session.id, null, "ACTIVE_GAME_CHANGED", label);
  await bump(session.id);
}

/** 진행자 또는 관리자: 쉬는시간(자유시간) ON/OFF — ON이면 일반 미션 중지 + 사진 미션 즉시 오픈 유도 */
export async function setBreakTime(isBreakTime: boolean) {
  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 전환할 수 있어요.");

  must(
    await db()
      .from("game_sessions")
      .update({
        is_break_time: isBreakTime,
        active_game: isBreakTime ? "NONE" : session.active_game,
      })
      .eq("id", session.id),
    "set break time",
  );

  if (isBreakTime) {
    // 쉬는시간 시작 즉시 사진 미션이 열리도록 스케줄 앞당김
    must(
      await db()
        .from("participants")
        .update({ next_photo_mission_at: new Date().toISOString() })
        .eq("session_id", session.id),
      "trigger break photo missions",
    );
    await notify(
      session.id,
      null,
      "BREAK_TIME_ON",
      "📸 쉬는시간(자유시간) 시작! 일반 퀴즈가 잠시 멈추고 사진 미션이 집중 오픈됩니다!",
    );
  }

  await bump(session.id);
}
