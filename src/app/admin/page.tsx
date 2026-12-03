"use client";

import { useState } from "react";
import Link from "next/link";
import { api, ApiRequestError } from "@/lib/client/api";
import { useLiveState } from "@/lib/client/useLiveState";
import type { ActiveGame, AdminState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, SectionTitle } from "@/components/ui";
import { AdminGate } from "@/components/admin/AdminGate";
import { AdminPasswordCard } from "@/components/admin/AdminPasswordCard";
import { DangerZone } from "@/components/admin/DangerZone";

export default function AdminPage() {
  const { data: state, error, refresh } = useLiveState<AdminState>("/api/admin/state");
  const [busy, setBusy] = useState<string | null>(null);
  const [testTargetId, setTestTargetId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (key: string, url: string, body?: Record<string, unknown>, okMsg?: string) => {
    setBusy(key);
    setErr(null);
    setMsg(null);
    try {
      const res = await api<{ message?: string }>(url, body ?? {});
      if (res?.message) setMsg(res.message);
      else if (okMsg) setMsg(okMsg);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "요청 처리에 실패했어요.");
    } finally {
      setBusy(null);
    }
  };

  if (!state) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center p-4">
        <AdminGate onDone={refresh} />
        {error && error.status !== 401 && <ErrorText message={error.message} />}
      </main>
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl bg-bg px-4 py-6">
      <header className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-ink">🛠️ 관리자 콘솔 (v3)</h1>
          <p className="text-xs text-ink-soft">
            상태: <strong>{state.session.status}</strong> · 공용 덱 {state.session.deckRemaining}/{state.session.deckTotal}장
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/" className="text-xs font-semibold text-ink-soft underline">
            참가자 입장
          </Link>
          <Button
            variant="ghost"
            onClick={async () => {
              await api("/api/admin/logout", {});
              window.location.reload();
            }}
            className="text-xs"
          >
            로그아웃
          </Button>
        </div>
      </header>

      {state.botCount > 0 && (
        <div className="mb-4 rounded-xl border border-warn bg-warn/10 px-3.5 py-2.5 text-xs font-bold text-warn">
          🧪 테스트 봇 {state.botCount}명이 포함되어 있어요. 실전 시작 전 RESET하면 봇이 자동 삭제됩니다.
        </div>
      )}

      {msg && (
        <div className="mb-4 rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs font-semibold text-accent">
          {msg}
        </div>
      )}
      <ErrorText message={err} />

      <div className="space-y-4">
        {/* 1. 세션 생명주기 & 미니게임 제어 */}
        <Card>
          <SectionTitle
            right={
              <Badge tone={state.session.status === "ACTIVE" ? "accent" : "neutral"}>{state.session.status}</Badge>
            }
          >
            세션 & 미니게임 제어
          </SectionTitle>
          <div className="flex flex-wrap gap-2">
            {state.session.status === "READY" && (
              <>
                <Button loading={busy === "start"} onClick={() => run("start", "/api/admin/start", { force: false }, "게임을 시작했어요!")}>
                  🚀 게임 시작 (전원 준비)
                </Button>
                <Button
                  variant="secondary"
                  loading={busy === "start-force"}
                  onClick={() => run("start-force", "/api/admin/start", { force: true }, "강제로 게임을 시작했어요!")}
                >
                  강제 시작
                </Button>
              </>
            )}
            {state.session.status === "ACTIVE" && (
              <>
                <Button
                  variant={state.session.isBreakTime ? "primary" : "secondary"}
                  loading={busy === "break"}
                  onClick={() =>
                    run(
                      "break",
                      "/api/host/break-time",
                      { isBreakTime: !state.session.isBreakTime },
                      state.session.isBreakTime ? "쉬는시간 종료" : "쉬는시간(사진 미션 집중) 시작!",
                    )
                  }
                >
                  {state.session.isBreakTime ? "📸 쉬는시간 ON (끄기)" : "📸 쉬는시간 켜기"}
                </Button>
                <Button
                  variant="secondary"
                  loading={busy === "dm"}
                  onClick={() => run("dm", "/api/host/dm/start", {}, "위험한 마니또 시작!")}
                >
                  🚨 위험한 마니또 시작
                </Button>
                <Button
                  variant="secondary"
                  loading={busy === "js"}
                  onClick={() => run("js", "/api/host/js/start", {}, "요셉의 창고 시작!")}
                >
                  🌾 요셉의 창고 시작
                </Button>
                {state.session.activeGame !== "NONE" && (
                  <Button
                    variant="secondary"
                    loading={busy === "none"}
                    onClick={() =>
                      run("none", "/api/host/active-game", { activeGame: "NONE" as ActiveGame }, "미니게임 탭을 닫았어요.")
                    }
                  >
                    ⏸️ 미니게임 닫기
                  </Button>
                )}
                <Button
                  variant="danger"
                  loading={busy === "finish"}
                  onClick={() => run("finish", "/api/admin/finish", {}, "게임을 종료하고 엔딩/포토 앨범을 공개했어요!")}
                >
                  🏁 게임 최종 종료
                </Button>
              </>
            )}
          </div>
        </Card>

        {/* 2. 참가자 표 + 진행자 권한(is_host) 지정 */}
        <Card>
          <SectionTitle right={<Badge>{state.participants.length} / 30명</Badge>}>
            참가자 관리 (진행자 권한 부여)
          </SectionTitle>
          <div className="space-y-2">
            {state.participants.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-bold text-ink">{p.name}</span>{" "}
                  {p.isHost && <Badge tone="brand">🎙️ 진행자</Badge>}{" "}
                  {p.isReady ? <Badge tone="accent">준비</Badge> : <Badge>작성({p.profileCount}/11)</Badge>}{" "}
                  {p.teamLeaderName && <Badge tone="warn">팀: {p.teamLeaderName}</Badge>}
                  <p className="mt-0.5 text-[11px] text-ink-soft">
                    힌트 {p.hintCardCount}장 · 아이템 {p.itemCount}개 · AI {p.aiCredits}회 · 실패 {p.failCount}회
                  </p>
                </div>
                <Button
                  variant={p.isHost ? "primary" : "secondary"}
                  loading={busy === `host-${p.id}`}
                  onClick={() =>
                    run(
                      `host-${p.id}`,
                      "/api/admin/host-role",
                      { participantId: p.id, isHost: !p.isHost },
                      `${p.name}님의 진행자 권한을 ${p.isHost ? "해제" : "부여"}했어요.`,
                    )
                  }
                  className="px-2.5 text-xs"
                >
                  {p.isHost ? "진행자 해제" : "🎙️ 진행자 지정"}
                </Button>
              </div>
            ))}
          </div>
        </Card>

        {/* 3. 사진 미션 AI 오판 이의제기 검토 */}
        {state.appeals.length > 0 && (
          <Card className="border-warn">
            <SectionTitle right={<Badge tone="warn">{state.appeals.length}건</Badge>}>
              📸 사진 미션 이의제기 검토
            </SectionTitle>
            <div className="space-y-3">
              {state.appeals.map((a) => (
                <div key={a.id} className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
                  <p className="font-bold text-ink">
                    {a.participantName} — {a.missionTitle}
                  </p>
                  {a.aiReason && <p className="mt-0.5 text-danger">AI 반려 사유: {a.aiReason}</p>}
                  {a.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.photoUrl} alt={a.missionTitle} className="mt-2 max-h-48 rounded-xl object-cover" />
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button
                      loading={busy === `ap-y-${a.id}`}
                      onClick={() => run(`ap-y-${a.id}`, `/api/admin/appeals/${a.id}`, { approve: true }, "승인 완료")}
                      className="flex-1 text-xs"
                    >
                      ✅ 예외 승인
                    </Button>
                    <Button
                      variant="secondary"
                      loading={busy === `ap-n-${a.id}`}
                      onClick={() => run(`ap-n-${a.id}`, `/api/admin/appeals/${a.id}`, { approve: false }, "반려 유지")}
                      className="flex-1 text-xs"
                    >
                      ❌ 반려 유지
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* 4. 현재 활성 마니또 고리 (관리자 전용 모니터링) */}
        {state.activeLinks.length > 0 && (
          <Card>
            <SectionTitle>🔄 현재 활성 마니또 고리</SectionTitle>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {state.activeLinks.map((l, i) => (
                <div key={i} className="rounded-lg bg-surface-2 px-2.5 py-1.5">
                  <strong>{l.giverName}</strong> → <span className="text-brand font-bold">{l.receiverName}</span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* 5. 리허설 테스트 도구 (READY: 봇 추가 / ACTIVE: 봇 교환 수락·힌트 지급·우승 보상 지급) */}
        {state.session.status === "READY" && (
          <Card>
            <SectionTitle>🧪 테스트 도구 (최대 30명 리허설)</SectionTitle>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                loading={busy === "bot-4"}
                onClick={() => run("bot-4", "/api/admin/bots", { count: 4 }, "봇 4명을 추가했어요.")}
              >
                + 봇 4명 추가
              </Button>
              <Button
                variant="secondary"
                loading={busy === "bot-15"}
                onClick={() => run("bot-15", "/api/admin/bots", { count: 15 }, "최대 15명까지 봇을 채웠어요.")}
              >
                + 15명 꽉 채우기
              </Button>
            </div>
          </Card>
        )}

        {state.session.status === "ACTIVE" && (
          <Card className="border-brand/30 bg-brand/5">
            <SectionTitle>🧪 리허설 테스트 도구 (꼬리잡기 · 1:1 교환 검증)</SectionTitle>
            <div className="space-y-2.5">
              <Button
                variant="secondary"
                className="w-full text-xs"
                loading={busy === "bots-act"}
                onClick={() => run("bots-act", "/api/admin/test-tools", { action: "BOTS_ACT" })}
              >
                🤖 봇 힌트 2장씩 배분 + 봇에게 온 1:1 교환 자동 수락
              </Button>
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
                <select
                  value={testTargetId}
                  onChange={(e) => setTestTargetId(e.target.value)}
                  className="min-h-11 flex-1 rounded-xl border border-line bg-surface px-3 text-xs text-ink"
                >
                  <option value="">테스트할 내 계정 선택…</option>
                  {state.participants
                    .filter((p) => !p.isBot)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <Button
                  variant="secondary"
                  className="text-xs"
                  disabled={!testTargetId}
                  loading={busy === "test-hints"}
                  onClick={() =>
                    run("test-hints", "/api/admin/test-tools", {
                      action: "GRANT_MANITO_HINTS",
                      participantId: testTargetId,
                    })
                  }
                >
                  🎯 내 마니또 힌트 3장 지급
                </Button>
                <Button
                  variant="secondary"
                  className="text-xs"
                  disabled={!testTargetId}
                  loading={busy === "test-win"}
                  onClick={() =>
                    run("test-win", "/api/admin/test-tools", {
                      action: "GRANT_WINNER_REWARD",
                      participantId: testTargetId,
                    })
                  }
                >
                  👑 SR 우승 보상 지급
                </Button>
              </div>
            </div>
          </Card>
        )}

        <AdminPasswordCard onRefresh={refresh} />
        <DangerZone onRefresh={refresh} />
      </div>
    </div>
  );
}
