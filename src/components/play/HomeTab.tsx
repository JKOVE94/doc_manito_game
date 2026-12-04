"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import { uploadMissionPhoto } from "@/lib/client/upload";
import type { ParticipantState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";
import { FoldableCard } from "@/components/ui/FoldableCard";
import { ItemInventoryCard } from "./ItemInventoryCard";

export function HomeTab({
  state,
  refresh,
  nowMs,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
  nowMs: number;
}) {
  const [selectedSuspect, setSelectedSuspect] = useState<string>("");
  const [capturing, setCapturing] = useState(false);
  const [uploadingCapturePhoto, setUploadingCapturePhoto] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [sendingNote, setSendingNote] = useState(false);
  const [manitoMsgText, setManitoMsgText] = useState("");
  const [sendingManitoMsg, setSendingManitoMsg] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const cooldownLeftSec = state.me.guessCooldownUntil
    ? Math.max(0, Math.ceil((Date.parse(state.me.guessCooldownUntil) - nowMs) / 1000))
    : 0;
  const immuneLeftMin = state.me.immuneUntil
    ? Math.max(0, Math.ceil((Date.parse(state.me.immuneUntil) - nowMs) / 60_000))
    : 0;

  const reqHints = state.me.requiredHintsToCapture;
  const isTeamLeader = !state.me.teamLeaderId || state.me.teamLeaderId === state.me.id;
  const teamLeaderName =
    state.me.teamMembers.find((m) => m.isLeader)?.name ?? state.me.name;
  const candidates = state.radar.filter((r) => !r.isTeamMate);
  const readyCandidates = candidates.filter((c) => c.myHintsAboutCount >= reqHints);
  const pickedCandidate = candidates.find((c) => c.id === selectedSuspect) ?? null;

  const handleCaptureWithPhoto = async (file: File) => {
    if (!selectedSuspect) return;
    setCapturing(true);
    setErr(null);
    setFeedback(null);
    try {
      const photoPath = await uploadMissionPhoto(file);
      const res = await api<{ result: string; message: string }>("/api/me/capture", {
        guessedId: selectedSuspect,
        photoPath,
      });
      setFeedback(res.message);
      setSelectedSuspect("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError || e instanceof Error ? e.message : "꼬리잡기 시도에 실패했어요.");
    } finally {
      setCapturing(false);
    }
  };

  const handleCompleteCapturePhoto = async (file: File) => {
    if (!state.pendingCapture) return;
    setUploadingCapturePhoto(true);
    setErr(null);
    setFeedback(null);
    try {
      const photoPath = await uploadMissionPhoto(file);
      const res = await api<{ message: string }>("/api/me/capture/complete", {
        missionId: state.pendingCapture.missionId,
        photoPath,
      });
      setFeedback(res.message);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError || e instanceof Error ? e.message : "인증 사진 제출에 실패했어요.");
    } finally {
      setUploadingCapturePhoto(false);
    }
  };

  const handleClaim = async (rewardId: string, choice: "ITEM" | "HINT") => {
    setClaimingId(rewardId);
    setErr(null);
    setFeedback(null);
    try {
      const res = await api<{ type: string; drawnCount?: number; itemName?: string; grade?: string }>(
        "/api/me/reward/claim",
        { rewardId, choice },
      );
      if (res.type === "HINT") {
        setFeedback(`🃏 공용 덱에서 힌트 카드 ${res.drawnCount}장을 획득했어요! (추리 탭에서 확인)`);
      } else if (res.type === "ITEM_FALLBACK") {
        setFeedback(`공용 덱이 소진되어 아이템 [${res.grade}] ${res.itemName}을(를) 대신 획득했어요!`);
      } else {
        setFeedback(`🎁 [${res.grade}] ${res.itemName} 아이템을 획득했어요!`);
      }
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "보상 수령에 실패했어요.");
    } finally {
      setClaimingId(null);
    }
  };

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSendingNote(true);
    setErr(null);
    setFeedback(null);
    try {
      const res = await api<{ message: string }>("/api/me/manito-note", {
        message: noteText.trim(),
        direction: "TO_TARGET",
      });
      setFeedback(res.message);
      setNoteText("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "쪽지 전송에 실패했어요.");
    } finally {
      setSendingNote(false);
    }
  };

  const handleSendToManito = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manitoMsgText.trim()) return;
    setSendingManitoMsg(true);
    setErr(null);
    setFeedback(null);
    try {
      const res = await api<{ message: string }>("/api/me/manito-note", {
        message: manitoMsgText.trim(),
        direction: "TO_MANITO",
      });
      setFeedback(res.message);
      setManitoMsgText("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "메시지 전송에 실패했어요.");
    } finally {
      setSendingManitoMsg(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 2단계: 정체를 알아본 비밀 마니또와 함께 인증 사진 찍어 팀 결성 */}
      {state.pendingCapture && (
        <Card className="border-2 border-accent bg-accent/10">
          <SectionTitle right={<Badge tone="accent">인증샷 대기</Badge>}>
            🎉 동역자 발견! 함께 사진 찍기
          </SectionTitle>
          <div className="mb-3 flex items-center gap-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface">
              {state.pendingCapture.caughtSelfieUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={state.pendingCapture.caughtSelfieUrl}
                  alt={state.pendingCapture.caughtName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xl">🤝</div>
              )}
            </div>
            <div className="text-xs leading-relaxed text-ink">
              <p className="font-extrabold text-accent">
                {state.pendingCapture.caughtName}님이 나를 섬겨준 비밀 마니또입니다!
              </p>
              <p className="mt-0.5 text-ink-soft">
                지금 바로 다가가 <strong>둘이 함께 인증 셀카</strong>를 찍어 올리면 한 팀(동역자)이 됩니다!
              </p>
            </div>
          </div>
          <label className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-brand px-4 text-sm font-extrabold text-white transition active:scale-[0.98]">
            {uploadingCapturePhoto
              ? "인증 사진 확인 중…"
              : `📷 ${state.pendingCapture.caughtName}님과 함께 투샷 찍어 팀 결성하기`}
            <input
              type="file"
              accept="image/*"
              capture="user"
              disabled={uploadingCapturePhoto}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCompleteCapturePhoto(f);
              }}
              className="hidden"
            />
          </label>
        </Card>
      )}

      {/* 대기 보상 선택함 (일반/특수/우승) */}
      {state.pendingRewards.length > 0 && (
        <Card className="border-brand/40 bg-brand/5">
          <SectionTitle right={<Badge tone="brand">{state.pendingRewards.length}개 대기</Badge>}>
            🎁 보상 선택하기 (택1)
          </SectionTitle>
          <div className="space-y-2.5">
            {state.pendingRewards.map((r) => {
              const itemTitle =
                r.tier === "WINNER"
                  ? "👑 SR 아이템"
                  : r.tier === "SPECIAL"
                    ? "✨ 고급 아이템"
                    : "🎲 일반 아이템";
              const itemSub =
                r.tier === "WINNER"
                  ? "SR 100% 확정"
                  : r.tier === "SPECIAL"
                    ? "R 등급 고확률"
                    : "N 95% · R 5%";
              const hintTitle =
                r.tier === "WINNER"
                  ? "🃏 힌트 2~5장"
                  : r.tier === "SPECIAL"
                    ? "🃏 힌트 1~2장"
                    : "🃏 힌트 1장";
              return (
                <div key={r.id} className="rounded-xl border border-line bg-surface p-3">
                  <p className="mb-2 text-xs font-semibold text-ink">{r.sourceLabel}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="primary"
                      loading={claimingId === r.id}
                      onClick={() => handleClaim(r.id, "ITEM")}
                      className="flex-col gap-0.5 px-2 py-2 text-xs leading-tight whitespace-normal"
                    >
                      <span className="font-bold text-white">{itemTitle}</span>
                      <span className="text-[10px] font-medium text-white/85">{itemSub}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      loading={claimingId === r.id}
                      onClick={() => handleClaim(r.id, "HINT")}
                      className="flex-col gap-0.5 px-2 py-2 text-xs leading-tight whitespace-normal"
                    >
                      <span className="font-bold">{hintTitle}</span>
                      <span className="text-[10px] font-medium text-ink-soft">공용 덱 뽑기</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {feedback && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm font-semibold text-accent">
          {feedback}
        </div>
      )}
      <ErrorText message={err} />

      {/* 내가 섬기는 친구 + 상시 노출도 (접기/펼치기) */}
      {state.target && (
        <FoldableCard
          title={`🤝 ${state.target.name}`}
          badge={
            state.target.exposureHintCount !== null ? (
              <Badge tone={state.target.exposureHintCount >= 3 ? "danger" : "warn"}>
                내 힌트 {state.target.exposureHintCount}장 노출
              </Badge>
            ) : undefined
          }
          summary={
            <div className="space-y-1.5">
              <p className="text-ink-soft">
                내가 섬기는 친구 · 들키지 않게 따뜻하게 챙겨주세요!
              </p>
              {(immuneLeftMin > 0 || state.me.cloakedUntil || state.me.missionBoostUntil) && (
                <div className="flex flex-wrap gap-1">
                  {immuneLeftMin > 0 && <Badge tone="accent">🕊️ 면역 {immuneLeftMin}분</Badge>}
                  {state.me.cloakedUntil && <Badge tone="brand">☁️ 위장</Badge>}
                  {state.me.missionBoostUntil && <Badge tone="warn">🎺 부스터</Badge>}
                </div>
              )}
            </div>
          }
        >
          <div className="flex items-center gap-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-2">
              {state.target.selfieUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={state.target.selfieUrl} alt={state.target.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xl">🙂</div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-extrabold text-ink">{state.target.name}</p>
              <p className="text-xs text-ink-soft">
                들키지 않게 따뜻하게 섬겨주세요!
              </p>
            </div>
          </div>

          {/* 섬김용 취향 힌트 3가지 */}
          {(state.target.careHints.food || state.target.careHints.healing || state.target.careHints.praise) && (
            <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl bg-surface-2 p-2.5 text-xs">
              {state.target.careHints.food && (
                <p className="text-ink-soft">
                  🍽️ 최애 음식·음료: <strong className="text-ink">{state.target.careHints.food}</strong>
                </p>
              )}
              {state.target.careHints.healing && (
                <p className="text-ink-soft">
                  🌿 힐링 방법: <strong className="text-ink">{state.target.careHints.healing}</strong>
                </p>
              )}
              {state.target.careHints.praise && (
                <p className="text-ink-soft">
                  🎵 좋아하는 찬양: <strong className="text-ink">{state.target.careHints.praise}</strong>
                </p>
              )}
            </div>
          )}

          {/* 익명 응원 쪽지 보내기 */}
          <form onSubmit={handleSendNote} className="mt-3 space-y-1.5 border-t border-line pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-ink">💌 비밀 마니또 익명 응원 쪽지</span>
              <span className="text-[11px] text-ink-soft">
                {state.me.manitoNotesSent}/5회 {state.me.manitoNotesSent < 2 ? "· 첫 2회 보상!" : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                maxLength={150}
                disabled={state.me.manitoNotesSent >= 5}
                className="min-w-0 flex-1 text-xs"
                placeholder="말투 숨기고 따뜻한 응원 한마디를 보내보세요!"
              />
              <Button
                type="submit"
                iconOnly
                aria-label="익명 응원 쪽지 전송"
                loading={sendingNote}
                disabled={state.me.manitoNotesSent >= 5 || !noteText.trim()}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                </svg>
              </Button>
            </div>
          </form>

          {/* 활성 버프 배지 */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {immuneLeftMin > 0 && <Badge tone="accent">🕊️ 기름부음 면역 ({immuneLeftMin}분 남음)</Badge>}
            {state.me.cloakedUntil && <Badge tone="brand">☁️ 구름기둥 위장 중</Badge>}
            {state.me.myManitoImmuneDetected !== null && (
              <Badge tone={state.me.myManitoImmuneDetected ? "danger" : "accent"}>
                🔥 불기둥 감지: 내 마니또 면역 {state.me.myManitoImmuneDetected ? "ON" : "OFF"}
              </Badge>
            )}
            {state.me.missionBoostUntil && <Badge tone="warn">🎺 축복의 나팔 부스터 중</Badge>}
          </div>
        </FoldableCard>
      )}

      {/* 꼬리잡기 지목 카드 (접기/펼치기 — 팀 머리만 투샷 촬영·지목 가능, 꼬리 팀원은 힌트·추리 지원) */}
      <FoldableCard
        title={
          state.me.teamMembers.length > 1
            ? "🎯 꼬리잡기 (다음 꼬리 추격)"
            : "🎯 꼬리잡기 (내 비밀 마니또)"
        }
        badge={
          !isTeamLeader ? (
            <Badge tone="brand">🤝 머리: {teamLeaderName}</Badge>
          ) : cooldownLeftSec > 0 ? (
            <Badge tone="danger">
              ⏳ {Math.floor(cooldownLeftSec / 60)}:{String(cooldownLeftSec % 60).padStart(2, "0")}
            </Badge>
          ) : readyCandidates.length > 0 ? (
            <Badge tone="accent">🔓 시도 가능 ({readyCandidates.length}명)</Badge>
          ) : (
            <Badge tone="neutral">🔒 힌트 {reqHints}장 필요</Badge>
          )
        }
        summary={
          !isTeamLeader ? (
            <span>
              우리 팀 머리(<strong className="text-ink">{teamLeaderName}</strong>님)가 다음 꼬리를 투샷으로 잡을 수 있도록 힌트·추리를 도와주세요!
            </span>
          ) : cooldownLeftSec > 0 ? (
            <span className="font-semibold text-danger">
              오답 쿨타임 {Math.floor(cooldownLeftSec / 60)}분 {cooldownLeftSec % 60}초 남음 · 펼쳐서 비밀 마니또에게 메시지 보내기
            </span>
          ) : readyCandidates.length > 0 ? (
            <span className="font-semibold text-accent">
              힌트 {reqHints}장+ 모은 인물 {readyCandidates.length}명! 펼쳐서 함께 사진을 찍고 꼬리잡기를 시도해 보세요!
            </span>
          ) : (
            <span>특정 인물의 힌트를 {reqHints}장 이상 모으면 그 인물과 투샷을 찍어 꼬리잡기를 시도할 수 있어요.</span>
          )
        }
      >
        {/* 나를 섬기는 비밀 마니또에게 메시지 보내기 */}
        <form onSubmit={handleSendToManito} className="mb-3 space-y-1.5 border-b border-line pb-3">
          <p className="text-xs font-bold text-ink">🎭 나를 섬기는 비밀 마니또에게 메시지 보내기</p>
          <div className="flex items-center gap-2">
            <Input
              value={manitoMsgText}
              onChange={(e) => setManitoMsgText(e.target.value)}
              maxLength={150}
              className="min-w-0 flex-1 text-xs"
              placeholder="예: 내 마니또님! 아까 챙겨주셔서 감사해요 ㅎㅎ"
            />
            <Button
              type="submit"
              iconOnly
              aria-label="비밀 마니또에게 메시지 전송"
              loading={sendingManitoMsg}
              disabled={!manitoMsgText.trim()}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </Button>
          </div>
        </form>

        {!isTeamLeader ? (
          <div className="rounded-xl border border-brand/30 bg-brand/5 p-3 text-xs leading-relaxed text-ink">
            <p className="font-bold text-brand">👑 팀 머리({teamLeaderName}님) 전용 꼬리잡기</p>
            <p className="mt-1 text-ink-soft">
              꼬리잡기 투샷 촬영과 지목은 우리 팀 머리(<strong className="text-ink">{teamLeaderName}님</strong>)가 직접 진행해요!
              내가 모은 힌트 카드는 팀 전체로 자동 합산되니, 다음 꼬리(꼬리의 꼬리)를 잡을 수 있도록 힌트 수집과 추리를 함께 도와주세요.
            </p>
          </div>
        ) : (
          <>
            {state.me.teamMembers.length > 1 && (
              <div className="mb-2.5 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent">
                👑 팀 머리 모드: 잡은 꼬리의 다음 꼬리를 머리가 직접 투샷으로 찍어 잡으세요! (팀원 전체 힌트 합산 적용)
              </div>
            )}
            <p className="mb-3 text-xs text-ink-soft">
              힌트를 <strong className="text-ink">{reqHints}장 이상</strong> 모은 인물을 선택하고{" "}
              <strong className="text-ink">둘이 함께 인증샷을 찍어 제출</strong>해야 결과가 공개됩니다! (오답 시 1→2→3분씩 쿨타임)
            </p>

            {cooldownLeftSec > 0 ? (
              <div className="rounded-xl bg-danger/10 p-3 text-center text-sm font-bold text-danger">
                ⏳ 오답 쿨타임 남음: {Math.floor(cooldownLeftSec / 60)}분 {cooldownLeftSec % 60}초
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {candidates.map((c) => {
                    const unlocked = c.myHintsAboutCount >= reqHints;
                    const picked = selectedSuspect === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => setSelectedSuspect(picked ? "" : c.id)}
                        className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs transition ${
                          !unlocked
                            ? "cursor-not-allowed border-line bg-surface-2/50 text-ink-soft opacity-50"
                            : picked
                              ? "border-brand bg-brand font-extrabold text-white"
                              : "border-accent/50 bg-accent/10 font-bold text-ink hover:brightness-95"
                        }`}
                      >
                        <span className="truncate max-w-full">{c.name}</span>
                        <span className={`text-[10px] ${picked ? "text-white/90" : unlocked ? "text-accent" : "text-ink-soft"}`}>
                          {unlocked ? `🔓 ${c.myHintsAboutCount}/${reqHints}` : `🔒 ${c.myHintsAboutCount}/${reqHints}`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {pickedCandidate ? (
                  <div className="rounded-xl border border-brand/40 bg-brand/5 p-3">
                    <p className="mb-2 text-xs font-semibold text-ink">
                      <strong className="text-brand">{pickedCandidate.name}</strong>님과 만나{" "}
                      <strong>둘이 함께 투샷</strong>을 찍어 올리면 꼬리잡기 결과가 바로 공개됩니다!
                    </p>
                    <label className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-brand px-4 text-sm font-extrabold text-white transition active:scale-[0.98]">
                      {capturing
                        ? "인증샷 확인 및 판정 중…"
                        : `📷 ${pickedCandidate.name}님과 함께 투샷 찍어 꼬리잡기 시도`}
                      <input
                        type="file"
                        accept="image/*"
                        capture="user"
                        disabled={capturing}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleCaptureWithPhoto(f);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : readyCandidates.length === 0 ? (
                  <div className="rounded-xl bg-surface-2 p-2.5 text-center text-xs text-ink-soft">
                    아직 힌트를 {reqHints}장 이상 모은 인물이 없어요. 가챠나 1:1 교환으로 카드를 모아보세요!
                  </div>
                ) : (
                  <div className="rounded-xl bg-surface-2 p-2.5 text-center text-xs text-ink-soft">
                    🔓 활성화된 인물을 선택해 투샷 꼬리잡기를 시도해 보세요!
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </FoldableCard>

      {/* 성경 테마 아이템 인벤토리 (홈으로 이동 + 접기/펼치기) */}
      <ItemInventoryCard state={state} refresh={refresh} />

      {/* 내 팀 현황 (접기/펼치기) */}
      <FoldableCard
        title="🛡️ 내 팀 현황"
        badge={<Badge tone="brand">{state.me.teamMembers.length}명</Badge>}
        summary={
          <div className="flex flex-wrap gap-1.5">
            {state.me.teamMembers.map((m) => (
              <span key={m.id} className="font-semibold text-ink">
                {m.isLeader ? "👑" : "🤝"} {m.name}
              </span>
            ))}
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          {state.me.teamMembers.map((m) => (
            <div
              key={m.id}
              className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold"
            >
              <span>{m.isLeader ? "👑" : "🤝"}</span>
              <span>{m.name}</span>
            </div>
          ))}
        </div>
      </FoldableCard>

      {/* 최근 알림 (접기/펼치기) */}
      {state.notifications.length > 0 && (
        <FoldableCard
          title="🔔 최근 소식"
          badge={<Badge>{state.notifications.length}건</Badge>}
          summary={<p className="truncate text-ink">{state.notifications[0]?.message}</p>}
        >
          <div className="space-y-2">
            {state.notifications.slice(0, 8).map((n) => (
              <div key={n.id} className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink">
                {n.message}
              </div>
            ))}
          </div>
        </FoldableCard>
      )}
    </div>
  );
}
