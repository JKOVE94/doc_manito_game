"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import { playAlertTone, useWakeLock, vibrateDevice } from "@/lib/client/fx";
import type { DangerousManitoView, DmPlayerCardView } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";

export function DangerousManitoGame({
  game,
  meId,
  isHost,
  nowMs,
  refresh,
}: {
  game: DangerousManitoView;
  meId: string;
  isHost: boolean;
  nowMs: number;
  refresh: () => Promise<void>;
}) {
  useWakeLock(game.phase === "PLAYING" || game.phase === "VOTING");

  const [word, setWord] = useState("");
  const [action, setAction] = useState("");
  const [submittingSetup, setSubmittingSetup] = useState(false);

  const [dismissedIntroFor, setDismissedIntroFor] = useState<string | null>(null);
  const [accuseTarget, setAccuseTarget] = useState<DmPlayerCardView | null>(null);
  const [accuseKind, setAccuseKind] = useState<"WORD" | "ACTION" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const lastVoteIdRef = useRef<string | null>(null);
  const lastToastRef = useRef<string | null>(null);
  const resolvedVoteRef = useRef<string | null>(null);

  // 고발 투표 발생 시 경고음 + 진동
  useEffect(() => {
    const vid = game.activeVote?.id ?? null;
    if (vid && vid !== lastVoteIdRef.current) {
      lastVoteIdRef.current = vid;
      playAlertTone("ALARM");
      vibrateDevice([180, 80, 180]);
    }
  }, [game.activeVote?.id]);

  // 결과 토스트 변경 시 진동
  useEffect(() => {
    if (game.lastToast && game.lastToast !== lastToastRef.current) {
      lastToastRef.current = game.lastToast;
      if (game.lastToast.includes("🟥") || game.lastToast.includes("🟨")) {
        vibrateDevice([250, 100, 250]);
      }
    }
  }, [game.lastToast]);

  // 투표 10초 만료 자동 판정 트리거
  const voteRemainSec = game.activeVote
    ? Math.max(0, Math.ceil((Date.parse(game.activeVote.voteEndsAt) - nowMs) / 1000))
    : 0;

  useEffect(() => {
    if (game.phase === "VOTING" && game.activeVote && voteRemainSec === 0) {
      if (resolvedVoteRef.current !== game.activeVote.id) {
        resolvedVoteRef.current = game.activeVote.id;
        void api("/api/games/dm/resolve", {}).then(() => refresh()).catch(() => {});
      }
    }
  }, [game.phase, game.activeVote, voteRemainSec, refresh]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingSetup(true);
    setErr(null);
    try {
      await api("/api/games/dm/setup", { forbiddenWord: word, forbiddenAction: action });
      setWord("");
      setAction("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "제출에 실패했어요.");
    } finally {
      setSubmittingSetup(false);
    }
  };

  const handleAccuse = async () => {
    if (!accuseTarget || !accuseKind) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/dm/accuse", { accusedId: accuseTarget.participantId, kind: accuseKind });
      setAccuseTarget(null);
      setAccuseKind(null);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "고발에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const handleVote = async (approve: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/dm/vote", { approve });
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "투표에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const handleNextRound = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/host/dm/start", {});
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "다음 판 시작에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  // ================= Phase 1: SETUP =================
  if (game.phase === "SETUP") {
    return (
      <Card>
        <SectionTitle right={<Badge tone="brand">입력 {game.setupProgress.submitted}/{game.setupProgress.total}명</Badge>}>
          🚨 위험한 마니또 — 금지어·금지행동 지정
        </SectionTitle>
        {game.mySetupTarget ? (
          game.mySetupTarget.submitted ? (
            <div className="rounded-xl bg-accent/10 p-4 text-center text-sm font-semibold text-accent">
              ✅ {game.mySetupTarget.name}님의 금기를 제출했어요! 다른 참가자들을 기다리는 중…
            </div>
          ) : (
            <form onSubmit={handleSetupSubmit} className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3">
                <div className="h-12 w-12 overflow-hidden rounded-xl border border-line bg-surface">
                  {game.mySetupTarget.selfieUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={game.mySetupTarget.selfieUrl} alt={game.mySetupTarget.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-lg">🙂</div>
                  )}
                </div>
                <div>
                  <p className="text-xs text-ink-soft">내가 금기를 정해줄 대상</p>
                  <p className="text-base font-extrabold text-ink">{game.mySetupTarget.name}</p>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">🗣️ 금지어 (1개)</label>
                <Input
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  maxLength={30}
                  placeholder="예: 진짜, 아니, 근데, 솔직히"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">🏃 금지행동 (1개)</label>
                <Input
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  maxLength={40}
                  placeholder="예: 머리 만지기, 팔짱 끼기, 물 마시기"
                />
              </div>
              <ErrorText message={err} />
              <Button type="submit" loading={submittingSetup} className="w-full">
                금기 제출 완료
              </Button>
            </form>
          )
        ) : null}
      </Card>
    );
  }

  // ================= Phase 5: GAME_OVER =================
  if (game.phase === "GAME_OVER") {
    return (
      <div className="space-y-4">
        <Card className="border-brand/50 bg-brand/10 text-center">
          <p className="text-xs font-bold text-brand">🏆 위험한 마니또 최후의 1인</p>
          <h2 className="mt-1 text-2xl font-extrabold text-ink">{game.winner?.name ?? "우승자"}님 우승!</h2>
          <p className="mt-1 text-xs text-ink-soft">우승자에게 SR 아이템 vs 힌트 2~5장 선택 보상이 지급되었어요!</p>
        </Card>

        <Card>
          <SectionTitle>📜 전체 금지어 · 금지행동 공개</SectionTitle>
          <div className="space-y-2">
            {game.players.map((p) => (
              <div key={p.participantId} className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-ink">
                    {p.name} {p.isOut ? "🟥 OUT" : "🏆 생존"}
                  </span>
                  <span className="text-ink-soft">지정자: {p.assignedByName}</span>
                </div>
                <p className="mt-1 text-ink-soft">
                  🗣️ 금지어: <strong className="text-ink">{p.forbiddenWord}</strong> / 🏃 행동:{" "}
                  <strong className="text-ink">{p.forbiddenAction}</strong>
                </p>
              </div>
            ))}
          </div>
          {isHost && (
            <Button className="mt-4 w-full" loading={busy} onClick={handleNextRound}>
              🔄 같은 멤버로 다음 판 시작하기
            </Button>
          )}
        </Card>
      </div>
    );
  }

  // ================= Phase 3 & 4: PLAYING / VOTING =================
  const showIntro = game.phase === "PLAYING" && dismissedIntroFor !== game.roundId;
  const aliveOthers = game.players.filter((p) => p.participantId !== meId && !p.isOut);
  const outPlayers = game.players.filter((p) => p.isOut);

  return (
    <div className="space-y-3">
      {/* Phase 2: 시작 안내 모달 (INTRO_POPUP) */}
      {showIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-sm space-y-3">
            <div className="rounded-xl bg-brand/15 p-3 text-center">
              <p className="text-sm font-extrabold text-brand">
                🎤 첫 번째 질문자는 [{game.firstQuestionerName}]님입니다!
              </p>
            </div>
            <ul className="space-y-1.5 text-xs text-ink">
              <li>• <strong>맞받아치기 금지:</strong> 방금 나에게 질문한 사람에게 바로 되돌려 질문 불가 (제3자 지목)</li>
              <li>• <strong>질문 제한:</strong> 1인당 기본 질문 1개 + 꼬리질문 1개까지만 허용</li>
              <li>• <strong>고발 후 턴 전환:</strong> 투표 종료 후 방금 고발당했던 사람이 다음 질문권 획득</li>
              <li className="text-brand font-semibold">
                💡 전략 팁: 조용히 숨어 있는 사람이 최후의 1인이 됩니다. 질문을 안 받은 사람을 먼저 공략하세요!
              </li>
            </ul>
            <Button className="w-full" onClick={() => setDismissedIntroFor(game.roundId)}>
              확인하고 시작하기
            </Button>
          </Card>
        </div>
      )}

      {/* 최상단 고정 내 상태 바 (본인 금기 절대 미노출) */}
      <div className="sticky top-14 z-20 flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-sm">
        <span className="text-xs font-bold text-ink">내 상태</span>
        <Badge tone={game.myStatus.isOut ? "danger" : game.myStatus.yellowCards === 1 ? "warn" : "accent"}>
          {game.myStatus.isOut
            ? "🟥 레드카드 아웃 (배심원 참여 중)"
            : game.myStatus.yellowCards === 1
              ? "🟨 옐로카드 1장"
              : "✅ 정상 (생존 중)"}
        </Badge>
      </div>

      {game.lastToast && (
        <div className="rounded-xl border border-brand/40 bg-brand/10 px-3 py-2 text-center text-xs font-bold text-brand">
          {game.lastToast}
        </div>
      )}
      <ErrorText message={err} />

      {/* Phase 4: 실시간 다수결 투표 오버레이 (VOTING) */}
      {game.phase === "VOTING" && game.activeVote && (
        <Card className="border-2 border-danger bg-danger/5">
          <div className="mb-2 flex items-center justify-between">
            <Badge tone="danger">🚨 고발 투표 진행 중</Badge>
            <span className="text-lg font-extrabold text-danger">{voteRemainSec}초</span>
          </div>

          {game.activeVote.myRole === "ACCUSED" ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-danger border-t-transparent" />
              <p className="text-sm font-bold text-danger">현재 당신에 대한 고발 투표가 진행 중입니다…</p>
              <p className="mt-1 text-xs text-ink-soft">잠시만 기다려 주세요.</p>
            </div>
          ) : game.activeVote.myRole === "ACCUSER" ? (
            <div className="py-4 text-center">
              <p className="text-sm font-bold text-ink">
                [{game.activeVote.accusedName}]님 고발 제출 완료 (자동 인정 1표 반영)
              </p>
              <p className="mt-2 text-xs text-ink-soft">
                현재 찬성 <strong className="text-brand">{game.activeVote.yesCount}표</strong> / 필요{" "}
                <strong>{game.activeVote.neededYes}표</strong> (총 {game.activeVote.eligibleCount}명 중)
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-bold text-ink">
                [{game.activeVote.accusedName}]님의{" "}
                <span className="text-danger">
                  {game.activeVote.kind === "WORD" ? "금지어" : "금지행동"} (“{game.activeVote.targetText}”)
                </span>{" "}
                적발을 인정하십니까?
              </p>
              <p className="text-xs text-ink-soft">
                찬성 {game.activeVote.yesCount} / {game.activeVote.neededYes}표 필요 (반대 {game.activeVote.noCount})
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={game.activeVote.myVote === true ? "primary" : "secondary"}
                  loading={busy}
                  onClick={() => handleVote(true)}
                >
                  ⭕ 인정
                </Button>
                <Button
                  variant={game.activeVote.myVote === false ? "danger" : "secondary"}
                  loading={busy}
                  onClick={() => handleVote(false)}
                >
                  ❌ 기각
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* 중앙 그리드: 나를 제외한 생존 멤버 (1열 2~3명 반응형, 터치 시 즉시 고발 모달) */}
      <div>
        <p className="mb-2 text-xs font-semibold text-ink-soft">
          생존 멤버 ({aliveOthers.length}명) — 카드를 터치해 즉시 고발
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {aliveOthers.map((p) => (
            <button
              key={p.participantId}
              type="button"
              disabled={game.phase !== "PLAYING" || game.myStatus.isOut}
              onClick={() => {
                setAccuseTarget(p);
                setAccuseKind(null);
                setErr(null);
              }}
              className="flex flex-col items-center rounded-2xl border border-line bg-surface p-3 text-center transition active:scale-[0.98] disabled:opacity-60"
            >
              <div className="relative mb-2 h-16 w-16 overflow-hidden rounded-2xl border border-line bg-surface-2">
                {p.selfieUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.selfieUrl} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-2xl">🙂</div>
                )}
                {p.yellowCards === 1 && (
                  <span className="absolute right-0.5 top-0.5 rounded bg-warn px-1 text-[10px] font-bold text-white">
                    🟨1
                  </span>
                )}
              </div>
              <p className="text-sm font-extrabold text-ink">{p.name}</p>
              <p className="mt-1 w-full truncate rounded-lg bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger">
                🗣️ {p.forbiddenWord}
              </p>
              <p className="mt-1 w-full truncate rounded-lg bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand">
                🏃 {p.forbiddenAction}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* 최하단 영역: 탈락자 리스트 */}
      {outPlayers.length > 0 && (
        <Card>
          <SectionTitle>🟥 탈락자 ({outPlayers.length}명)</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {outPlayers.map((p) => (
              <div key={p.participantId} className="rounded-xl border border-line bg-surface-2 p-2.5 opacity-75">
                <div className="relative mb-1.5 h-14 w-full overflow-hidden rounded-lg bg-surface">
                  {p.selfieUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.selfieUrl} alt={p.name} className="h-full w-full object-cover grayscale" />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[11px] font-extrabold text-white">
                    🟥 OUT ({p.outReason === "WORD" ? "금지어" : "금지행동"})
                  </span>
                </div>
                <p className="text-xs font-bold text-ink">{p.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">
                  금지어: “{p.forbiddenWord}” / 행동: “{p.forbiddenAction}”
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 고발 확인 모달 (하단 버튼 배치 엄수: 좌측 고발 / 우측 취소) */}
      {accuseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-sm space-y-3">
            <h3 className="text-base font-extrabold text-ink">{accuseTarget.name}님을 고발하시겠습니까?</h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setAccuseKind("WORD")}
                className={`min-h-12 w-full rounded-xl border p-3 text-left text-sm font-bold ${
                  accuseKind === "WORD"
                    ? "border-danger bg-danger/15 text-danger"
                    : "border-line bg-surface-2 text-ink"
                }`}
              >
                🗣️ 금지어 고발 — “{accuseTarget.forbiddenWord}”
              </button>
              <button
                type="button"
                onClick={() => setAccuseKind("ACTION")}
                className={`min-h-12 w-full rounded-xl border p-3 text-left text-sm font-bold ${
                  accuseKind === "ACTION"
                    ? "border-danger bg-danger/15 text-danger"
                    : "border-line bg-surface-2 text-ink"
                }`}
              >
                🏃 금지행동 고발 — “{accuseTarget.forbiddenAction}”
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button variant="danger" loading={busy} disabled={!accuseKind} onClick={handleAccuse}>
                🚨 고발하기
              </Button>
              <Button variant="secondary" onClick={() => setAccuseTarget(null)}>
                취소
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
