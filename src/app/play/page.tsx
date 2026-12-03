"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { vibrateDevice } from "@/lib/client/fx";
import { useLiveState } from "@/lib/client/useLiveState";
import type { NotificationView, ParticipantState } from "@/lib/types";
import { Badge, Button, Card } from "@/components/ui";
import { PrepView } from "@/components/play/PrepView";
import { HomeTab } from "@/components/play/HomeTab";
import { DeductionTab } from "@/components/play/DeductionTab";
import { MissionTab } from "@/components/play/MissionTab";
import { TradeTab } from "@/components/play/TradeTab";
import { HostTab } from "@/components/play/HostTab";
import { EndingView } from "@/components/play/EndingView";
import { ShuffleReveal } from "@/components/play/ShuffleReveal";
import { StoryModal } from "@/components/play/StoryModal";
import { DangerousManitoGame } from "@/components/games/DangerousManitoGame";
import { JosephStorehouseGame } from "@/components/games/JosephStorehouseGame";

type TabKey = "HOME" | "DEDUCTION" | "MISSION" | "GAME" | "TRADE" | "HOST";

export default function PlayPage() {
  const router = useRouter();
  const { data: state, error, refresh, clockOffsetMs } = useLiveState<ParticipantState>("/api/me/state");

  const [tab, setTab] = useState<TabKey>("HOME");
  const [tradePartnerId, setTradePartnerId] = useState("");
  const [awayLoading, setAwayLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [revealDoneKey, setRevealDoneKey] = useState<string | null>(null);
  const [showStory, setShowStory] = useState(false);
  const [toasts, setToasts] = useState<NotificationView[]>([]);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const toastTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // 언마운트 시 토스트 타이머 정리
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, []);

  // 1초 타이머 틱 (서버 시각 오프셋 반영)
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now() + clockOffsetMs), 1000);
    return () => clearInterval(id);
  }, [clockOffsetMs]);

  // 새 알림 도착 시 어느 탭에 있든 전역 토스트 표시 (최초 로드는 스킵, 폴링에 의해 취소되지 않도록 분리)
  const latestNotifKey = state?.notifications.map((n) => n.id).join(",") ?? "";
  useEffect(() => {
    if (!state) return;
    const list = state.notifications;
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(list.map((n) => n.id));
      return;
    }
    const fresh = list.filter((n) => !seenNotifIdsRef.current!.has(n.id));
    if (fresh.length === 0) return;
    for (const n of fresh) seenNotifIdsRef.current.add(n.id);

    const hasMajor = fresh.some((n) =>
      [
        "CAPTURE_SUCCESS",
        "CAPTURE_FOUND",
        "BABYLON_SHUFFLE",
        "CAPTURE_MISS_ALERT",
        "IMMUNE_DEFENSE",
        "JS_REVELATION",
        "GAME_FINISHED",
        "MANITO_NOTE",
        "DM_STARTED",
        "JS_STARTED",
        "ACTIVE_GAME_CHANGED",
        "TRADE_OFFER",
        "DIRECT_MESSAGE",
      ].includes(n.kind),
    );
    if (hasMajor) vibrateDevice([120, 60, 120]);

    const tAdd = setTimeout(() => {
      setToasts((prev) => {
        const existingIds = new Set(prev.map((x) => x.id));
        const toAdd = fresh.filter((n) => !existingIds.has(n.id));
        return [...toAdd.slice(0, 3), ...prev].slice(0, 3);
      });
    }, 0);
    const idsToDismiss = new Set(fresh.map((n) => n.id));
    const tClear = setTimeout(() => {
      setToasts((prev) => prev.filter((x) => !idsToDismiss.has(x.id)));
    }, 6500);

    toastTimersRef.current.push(tAdd, tClear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestNotifKey]);

  // 401 시 입장 화면으로 이동
  useEffect(() => {
    if (error?.status === 401) {
      router.replace("/");
    }
  }, [error, router]);

  // 미니게임이 활성화되면 안내 배지 표시 (유저가 원할 때 게임 탭 이동)
  const handleLogout = async () => {
    await api("/api/auth/logout", {}).catch(() => {});
    router.replace("/");
  };

  const handleToggleAway = async () => {
    if (!state) return;
    setAwayLoading(true);
    try {
      await api("/api/me/away", { away: !state.me.isAway });
      await refresh();
    } catch {
      // ignore
    } finally {
      setAwayLoading(false);
    }
  };

  if (!state) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-ink-soft">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
          <p className="text-sm">{error ? error.message : "게임 상태를 불러오는 중…"}</p>
          {error && (
            <Button variant="secondary" onClick={() => router.replace("/")}>
              입장 화면으로
            </Button>
          )}
        </div>
      </main>
    );
  }

  // 시작 직후 1회 셔플 공개 연출
  const revealKey = state.session.startedAt ? `v3_reveal:${state.session.startedAt}:${state.me.id}` : null;
  const alreadyRevealed =
    !revealKey ||
    revealDoneKey === revealKey ||
    (typeof window !== "undefined" && window.localStorage.getItem(revealKey) === "1");

  const showShuffle = state.session.status === "ACTIVE" && !!state.target && !alreadyRevealed;

  const incomingTradesCount = state.trades.filter((t) => t.direction === "INCOMING").length;
  const pendingRewardsCount = state.pendingRewards.length;

  const tabs: Array<{ key: TabKey; emoji: string; label: string; badge?: number | string }> = [
    { key: "HOME", emoji: "🏠", label: "홈", badge: pendingRewardsCount > 0 ? pendingRewardsCount : undefined },
    { key: "DEDUCTION", emoji: "🔎", label: "추리" },
    {
      key: "MISSION",
      emoji: "🎯",
      label: "미션",
      badge: state.generalQuiz ? "!" : undefined,
    },
    {
      key: "GAME",
      emoji: "🎮",
      label: "게임",
      badge: state.session.activeGame !== "NONE" ? "ON" : undefined,
    },
    {
      key: "TRADE",
      emoji: "💌",
      label: "교환",
      badge: incomingTradesCount > 0 ? incomingTradesCount : undefined,
    },
  ];
  if (state.me.isHost) {
    tabs.push({ key: "HOST", emoji: "🎙️", label: "진행" });
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg">
      {showShuffle && state.target && revealKey && (
        <ShuffleReveal
          targetName={state.target.name}
          targetKeywords={[]}
          pool={state.radar.map((r) => r.name)}
          onDone={() => {
            if (typeof window !== "undefined") window.localStorage.setItem(revealKey, "1");
            setRevealDoneKey(revealKey);
          }}
        />
      )}

      {showStory && <StoryModal onClose={() => setShowStory(false)} />}

      {/* 상단 고정 헤더 */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-base font-extrabold text-ink">{state.me.name}</span>
          {state.me.isHost && <Badge tone="brand">진행자</Badge>}
          {state.me.isAway && <Badge tone="warn">자리비움</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStory(true)}
            className="min-h-9 rounded-lg border border-line bg-surface-2 px-2 text-xs font-semibold text-ink"
          >
            📖 스토리
          </button>
          {state.session.status === "ACTIVE" && (
            <button
              type="button"
              disabled={awayLoading}
              onClick={handleToggleAway}
              className="min-h-9 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink"
            >
              {state.me.isAway ? "복귀하기" : "자리비움"}
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-9 rounded-lg px-2 text-xs font-medium text-ink-soft hover:text-ink"
          >
            나가기
          </button>
        </div>
      </header>

      {/* 전역 실시간 알림 토스트 (어느 탭에 있든 꼬리잡기·팀 합류·교환·속보 즉시 확인) */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-3">
          {toasts.map((n) => {
            const isMajor = [
              "CAPTURE_SUCCESS",
              "CAPTURE_FOUND",
              "BABYLON_SHUFFLE",
              "CAPTURE_MISS_ALERT",
              "IMMUNE_DEFENSE",
              "JS_REVELATION",
              "GAME_FINISHED",
              "MANITO_NOTE",
              "DM_STARTED",
              "JS_STARTED",
              "ACTIVE_GAME_CHANGED",
              "TRADE_OFFER",
              "DIRECT_MESSAGE",
            ].includes(n.kind);
            return (
              <div
                key={n.id}
                className={`pointer-events-auto flex items-start justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold shadow-lg backdrop-blur ${
                  isMajor
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-surface/95 text-ink"
                }`}
              >
                <span className="leading-snug">{n.message}</span>
                <button
                  type="button"
                  aria-label="알림 닫기"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== n.id))}
                  className="shrink-0 rounded-md px-1 text-xs opacity-80 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 메인 콘텐츠 */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {state.session.status === "READY" ? (
          <PrepView state={state} refresh={refresh} />
        ) : state.session.status === "FINISHED" && state.ending ? (
          <EndingView ending={state.ending} />
        ) : (
          <>
            {tab === "HOME" && <HomeTab state={state} refresh={refresh} nowMs={nowMs} />}
            {tab === "DEDUCTION" && (
              <DeductionTab
                state={state}
                refresh={refresh}
                nowMs={nowMs}
                onStartTradeWith={(pid) => {
                  setTradePartnerId(pid);
                  setTab("TRADE");
                }}
              />
            )}
            {tab === "MISSION" && <MissionTab state={state} refresh={refresh} nowMs={nowMs} />}
            {tab === "TRADE" && <TradeTab state={state} refresh={refresh} initialPartnerId={tradePartnerId} />}
            {tab === "HOST" && state.me.isHost && <HostTab state={state} refresh={refresh} />}
            {tab === "GAME" && (
              <>
                {state.activeGameState?.kind === "DANGEROUS_MANITO" ? (
                  <DangerousManitoGame
                    game={state.activeGameState}
                    meId={state.me.id}
                    isHost={state.me.isHost}
                    nowMs={nowMs}
                    refresh={refresh}
                  />
                ) : state.activeGameState?.kind === "JOSEPH_STOREHOUSE" ? (
                  <JosephStorehouseGame
                    game={state.activeGameState}
                    isHost={state.me.isHost}
                    nowMs={nowMs}
                    refresh={refresh}
                  />
                ) : (
                  <Card className="py-10 text-center">
                    <p className="text-3xl">🎮</p>
                    <p className="mt-2 text-sm font-bold text-ink">현재 진행 중인 미니게임이 없어요</p>
                    <p className="mt-1 text-xs text-ink-soft">
                      진행자 또는 관리자가 미니게임을 시작하면 이 화면이 자동으로 전환됩니다!
                    </p>
                  </Card>
                )}
              </>
            )}
          </>
        )}
      </main>

      {/* 하단 탭 바 (ACTIVE 상태 전용, 진행자는 6번째 🎙️ 진행 탭 자동 추가) */}
      {state.session.status === "ACTIVE" && (
        <nav className="fixed bottom-0 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 border-t border-line bg-surface/95 px-1 py-1.5 backdrop-blur">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`relative flex min-h-12 flex-1 flex-col items-center justify-center rounded-xl text-[11px] font-bold transition ${
                  active ? "bg-brand/10 text-brand" : "text-ink-soft"
                }`}
              >
                <span className="text-base leading-none">{t.emoji}</span>
                <span className="mt-0.5">{t.label}</span>
                {t.badge !== undefined && (
                  <span className="absolute right-1.5 top-1 rounded-full bg-danger px-1.5 text-[9px] font-extrabold text-white">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
