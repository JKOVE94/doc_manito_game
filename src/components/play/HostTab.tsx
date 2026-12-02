"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import type { ActiveGame, ParticipantState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, SectionTitle } from "@/components/ui";

/**
 * 진행자(`isHost = true`) 전용 하단 탭 UI.
 * 스포일러(매칭·프로필·타인 힌트·미니게임 비밀 정보)는 일절 노출되지 않으며,
 * 오직 현장 진행 순서 전환(쉬는시간 / 미니게임 1 / 미니게임 2 / 페이즈 제어)만 제공한다.
 */
export function HostTab({
  state,
  refresh,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (key: string, url: string, body?: Record<string, unknown>, okMsg?: string) => {
    setBusy(key);
    setErr(null);
    setMsg(null);
    try {
      await api(url, body ?? {});
      if (okMsg) setMsg(okMsg);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "요청 처리에 실패했어요.");
    } finally {
      setBusy(null);
    }
  };

  const switchGame = (activeGame: ActiveGame) =>
    run(`game-${activeGame}`, "/api/host/active-game", { activeGame }, "게임 탭 화면을 전환했어요.");

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-brand/30 bg-brand/5 p-3.5 text-xs text-ink">
        <p className="font-bold text-brand">🎙️ 진행자 전용 제어 패널 (스포일러 차단 모드)</p>
        <p className="mt-1 text-ink-soft">
          진행자도 참가자이므로 마니또 매칭·금지어·등락률 등 비밀 정보는 전혀 보이지 않습니다. 원하는 순서대로 현장
          진행만 조작하세요!
        </p>
      </div>

      {msg && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent">
          {msg}
        </div>
      )}
      <ErrorText message={err} />

      {/* 1. 자유시간(쉬는시간) 제어 */}
      <Card>
        <SectionTitle
          right={
            <Badge tone={state.session.isBreakTime ? "accent" : "neutral"}>
              {state.session.isBreakTime ? "쉬는시간 ON" : "일반 모드"}
            </Badge>
          }
        >
          📸 자유시간 / 쉬는시간 모드
        </SectionTitle>
        <p className="mb-3 text-xs text-ink-soft">
          ON으로 켜면 일반 퀴즈가 멈추고, 참가자들에게 사진 미션이 집중적으로 열려 추억 사진이 쌓입니다.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={state.session.isBreakTime ? "secondary" : "primary"}
            loading={busy === "break-on"}
            onClick={() => run("break-on", "/api/host/break-time", { isBreakTime: true }, "쉬는시간(사진 미션 집중)으로 전환했어요!")}
          >
            📸 쉬는시간 시작
          </Button>
          <Button
            variant="secondary"
            loading={busy === "break-off"}
            disabled={!state.session.isBreakTime}
            onClick={() => run("break-off", "/api/host/break-time", { isBreakTime: false }, "일반 모드로 복귀했어요.")}
          >
            쉬는시간 종료
          </Button>
        </div>
      </Card>

      {/* 2. 미니게임 1: 위험한 마니또 */}
      <Card>
        <SectionTitle
          right={
            state.session.activeGame === "DANGEROUS_MANITO" ? <Badge tone="brand">진행 중</Badge> : null
          }
        >
          🚨 미니게임 1: 위험한 마니또
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Button
            loading={busy === "dm-start"}
            onClick={() => run("dm-start", "/api/host/dm/start", {}, "위험한 마니또 새 판을 시작했어요!")}
          >
            새 판 시작 / 재시작
          </Button>
          <Button
            variant="secondary"
            loading={busy === "game-DANGEROUS_MANITO"}
            onClick={() => switchGame("DANGEROUS_MANITO")}
          >
            게임 탭에 띄우기
          </Button>
        </div>
      </Card>

      {/* 3. 미니게임 2: 요셉의 창고 */}
      <Card>
        <SectionTitle
          right={
            state.session.activeGame === "JOSEPH_STOREHOUSE" ? <Badge tone="brand">진행 중</Badge> : null
          }
        >
          🌾 미니게임 2: 요셉의 창고
        </SectionTitle>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              loading={busy === "js-start"}
              onClick={() => run("js-start", "/api/host/js/start", {}, "요셉의 창고 새 게임을 시작했어요!")}
            >
              새 게임 (팀 재편성)
            </Button>
            <Button
              variant="secondary"
              loading={busy === "game-JOSEPH_STOREHOUSE"}
              onClick={() => switchGame("JOSEPH_STOREHOUSE")}
            >
              게임 탭에 띄우기
            </Button>
          </div>
          {state.session.activeGame === "JOSEPH_STOREHOUSE" && (
            <Button
              variant="secondary"
              className="w-full"
              loading={busy === "js-force"}
              onClick={() => run("js-force", "/api/host/js/force-phase", {}, "다음 페이즈로 강제 전환했어요.")}
            >
              ⏭️ 다음 페이즈 강제 전환 (비상용)
            </Button>
          )}
        </div>
      </Card>

      {/* 4. 미니게임 탭 닫기 */}
      {state.session.activeGame !== "NONE" && (
        <Button
          variant="secondary"
          className="w-full"
          loading={busy === "game-NONE"}
          onClick={() => switchGame("NONE")}
        >
          ⏸️ 현재 미니게임 닫기 (자유시간 복귀)
        </Button>
      )}
    </div>
  );
}
