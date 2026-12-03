"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import type { AiMode, ParticipantState } from "@/lib/types";
import { Badge, Button, ErrorText, Input } from "@/components/ui";
import { FoldableCard } from "@/components/ui/FoldableCard";
import { DeductionMemoCard } from "./DeductionMemoCard";

const HINT_PAGE_SIZE = 5;

export function DeductionTab({
  state,
  refresh,
  nowMs,
  onStartTradeWith,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
  nowMs: number;
  onStartTradeWith: (partnerId: string) => void;
}) {
  // 힌트 카드 필터 & 페이지네이션
  const [hintFilter, setHintFilter] = useState<string>("ALL");
  const [hintPage, setHintPage] = useState(1);

  // AI 질문 상태 (쿨타임 기반 무제한 + 즉시 통과권)
  const [aiMode, setAiMode] = useState<AiMode>("DEDUCTION");
  const [compareTargetId, setCompareTargetId] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);

  const aiCooldownLeftSec = state.me.aiCooldownUntil
    ? Math.max(0, Math.ceil((Date.parse(state.me.aiCooldownUntil) - nowMs) / 1000))
    : 0;
  const canAskAi = aiCooldownLeftSec === 0 || state.me.aiCredits > 0;

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setAiErr(null);
    try {
      await api("/api/me/ask", {
        mode: aiMode,
        question: question.trim(),
        compareTargetId: aiMode === "COMPARE" ? compareTargetId : null,
      });
      setQuestion("");
      await refresh();
    } catch (err) {
      setAiErr(err instanceof ApiRequestError ? err.message : "AI 질문에 실패했어요.");
    } finally {
      setAsking(false);
    }
  };

  // 보유 카드의 이름(대상)별 집계
  const labelCounts = new Map<string, number>();
  for (const c of state.hintCards) {
    labelCounts.set(c.targetLabel, (labelCounts.get(c.targetLabel) ?? 0) + 1);
  }
  const filterLabels = [...labelCounts.keys()].sort((a, b) => {
    if (a === "내 정보") return -1;
    if (b === "내 정보") return 1;
    return a.localeCompare(b, "ko");
  });
  const activeFilter = hintFilter !== "ALL" && !labelCounts.has(hintFilter) ? "ALL" : hintFilter;
  const filteredCards =
    activeFilter === "ALL"
      ? state.hintCards
      : state.hintCards.filter((c) => c.targetLabel === activeFilter);
  const totalPages = Math.max(1, Math.ceil(filteredCards.length / HINT_PAGE_SIZE));
  const safePage = Math.min(hintPage, totalPages);
  const pageCards = filteredCards.slice((safePage - 1) * HINT_PAGE_SIZE, safePage * HINT_PAGE_SIZE);

  return (
    <div className="space-y-4">
      {/* 1. AI 추리 질문 (핵심 추리 도구 — 기본 펼침, 2분 쿨타임 무제한 + 즉시 통과권) */}
      <FoldableCard
        title="🤖 AI 추리 질문"
        defaultOpen
        badge={
          aiCooldownLeftSec > 0 ? (
            <Badge tone="warn">
              ⏳ {Math.floor(aiCooldownLeftSec / 60)}:{String(aiCooldownLeftSec % 60).padStart(2, "0")}
            </Badge>
          ) : (
            <Badge tone="accent">✨ 질문 가능</Badge>
          )
        }
        summary={
          <span>
            2분 쿨타임마다 무제한 질문 · 질문 기록 {state.aiHistory.length}건
            {state.me.aiCredits > 0 ? ` · ⚡ 즉시통과권 ${state.me.aiCredits}개` : ""}
          </span>
        }
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-ink-soft">
          <span>2분 쿨타임마다 무제한 질문 가능 (모호·범위형 답변)</span>
          {state.me.aiCredits > 0 && (
            <Badge tone="brand">⚡ 즉시통과권 {state.me.aiCredits}개</Badge>
          )}
        </div>

        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {(
            [
              ["DEDUCTION", "🔎 정체 추리"],
              ["COMPARE", "⚖️ 용의자 비교"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setAiMode(m)}
              className={`min-h-10 rounded-xl border text-xs font-semibold ${
                aiMode === m ? "border-brand bg-brand/15 text-brand" : "border-line bg-surface-2 text-ink-soft"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleAsk} className="space-y-2.5">
          {aiMode === "COMPARE" && (
            <select
              value={compareTargetId}
              onChange={(e) => setCompareTargetId(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            >
              <option value="">비교할 용의자 선택…</option>
              {state.radar.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={120}
              className="min-w-0 flex-1"
              placeholder={
                aiMode === "DEDUCTION"
                  ? "예: 내 마니또는 활동적인 취미를 좋아해?"
                  : "예: 이 사람과 내 마니또는 성격이 비슷해?"
              }
            />
            <Button
              type="submit"
              iconOnly
              aria-label="AI 질문 전송"
              loading={asking}
              disabled={!canAskAi || !question.trim() || (aiMode === "COMPARE" && !compareTargetId)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </Button>
          </div>
          {aiCooldownLeftSec > 0 && state.me.aiCredits > 0 && (
            <p className="text-[11px] font-semibold text-brand">
              ⚡ 쿨타임 중이지만 즉시통과권 1개를 사용해 바로 질문할 수 있어요!
            </p>
          )}
          <ErrorText message={aiErr} />
        </form>

        {state.aiHistory.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-line pt-3">
            {state.aiHistory.slice(0, 6).map((h) => (
              <div key={h.id} className="rounded-xl bg-surface-2 p-2.5 text-xs">
                <div className="mb-1 flex items-center gap-1.5">
                  <Badge tone="neutral">
                    {h.mode === "DEDUCTION" ? "추리" : h.mode === "COMPARE" ? `비교:${h.compareTargetName}` : "방어"}
                  </Badge>
                  <span className="font-semibold text-ink">Q. {h.question}</span>
                </div>
                <p className="text-ink-soft">A. {h.answer}</p>
              </div>
            ))}
          </div>
        )}
      </FoldableCard>

      {/* 2. 나만의 추리 메모장 (접기/펼치기) */}
      <DeductionMemoCard state={state} />

      {/* 3. 보유 힌트 카드함 (접기/펼치기 + 이름별 필터 배지 + 페이지네이션) */}
      <FoldableCard
        title="🃏 내 힌트 카드함"
        badge={<Badge tone="brand">{state.hintCards.length}장</Badge>}
        summary={
          <span>
            보유 {state.hintCards.length}장 · 공용 덱 {state.session.deckRemaining} / {state.session.deckTotal}장 남음
          </span>
        }
      >
        {state.hintCards.length === 0 ? (
          <p className="text-xs text-ink-soft">
            아직 보유한 힌트 카드가 없어요. 미션이나 미니게임 보상으로 가챠를 뽑아보세요!
          </p>
        ) : (
          <>
            {/* 이름별 필터 배지 */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHintFilter("ALL");
                  setHintPage(1);
                }}
                className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                  activeFilter === "ALL"
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-surface-2 text-ink-soft"
                }`}
              >
                전체 {state.hintCards.length}
              </button>
              {filterLabels.map((label) => {
                const selected = activeFilter === label;
                const prefix = label === "내 정보" ? "🔒 " : "";
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setHintFilter(label);
                      setHintPage(1);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                      selected
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-surface-2 text-ink"
                    }`}
                  >
                    {prefix}
                    {label} {labelCounts.get(label)}
                  </button>
                );
              })}
            </div>

            {/* 페이지 카드 목록 */}
            <div className="space-y-2">
              {pageCards.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 ${
                    c.isSelfCard ? "border-accent/50 bg-accent/5" : "border-line bg-surface-2"
                  }`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    {c.isTeamBadge && <Badge tone="brand">[팀]</Badge>}
                    {c.isSelfCard ? (
                      <Badge tone="accent">🔒 내 정보(은폐)</Badge>
                    ) : (
                      <Badge tone="neutral">{c.targetLabel}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-ink-soft">
                    {c.questionIndex}. {c.questionLabel}
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink">“{c.answer || "미입력"}”</p>
                </div>
              ))}
            </div>

            {/* 페이지네이션 */}
            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                <Button
                  variant="secondary"
                  disabled={safePage <= 1}
                  onClick={() => setHintPage((p) => Math.max(1, p - 1))}
                  className="min-h-9 px-3 text-xs"
                >
                  ◀ 이전
                </Button>
                <span className="text-xs font-bold text-ink-soft">
                  {safePage} / {totalPages} 페이지
                </span>
                <Button
                  variant="secondary"
                  disabled={safePage >= totalPages}
                  onClick={() => setHintPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-9 px-3 text-xs"
                >
                  다음 ▶
                </Button>
              </div>
            )}
          </>
        )}
      </FoldableCard>

      {/* 4. 전체 유저 리스트 레이더 (접기/펼치기 — 내 마니또 힌트 수 비공개) */}
      <FoldableCard
        title="📡 전체 유저 힌트 레이더"
        badge={<Badge>{state.radar.length}명</Badge>}
        summary={<span>참가자별 힌트 보유 현황을 보고 1:1 교환을 신청해 보세요.</span>}
      >
        <div className="space-y-2">
          {state.radar.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-ink">{r.name}</span>
                  {r.isTeamMate && <Badge tone="brand">우리 팀</Badge>}
                  {r.isAway && <Badge tone="neutral">자리비움</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {r.totalHintCount === null ? (
                    <Badge tone="neutral">☁️ 위장 중</Badge>
                  ) : (
                    <Badge>🃏 총 {r.totalHintCount}장</Badge>
                  )}
                </div>
              </div>
              {!r.isTeamMate && (
                <Button
                  variant="secondary"
                  onClick={() => onStartTradeWith(r.id)}
                  className="shrink-0 px-3 text-xs"
                >
                  교환
                </Button>
              )}
            </div>
          ))}
        </div>
      </FoldableCard>
    </div>
  );
}
