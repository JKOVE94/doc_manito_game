"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import type { AiMode, ParticipantState, PlayerItemView } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";

const HINT_PAGE_SIZE = 5;

export function DeductionTab({
  state,
  refresh,
  onStartTradeWith,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
  onStartTradeWith: (partnerId: string) => void;
}) {
  // 힌트 카드 필터 & 페이지네이션
  const [hintFilter, setHintFilter] = useState<string>("ALL");
  const [hintPage, setHintPage] = useState(1);

  // 아이템 사용 & 도감(족보) 상태
  const [showCodex, setShowCodex] = useState(false);
  const [codexFilter, setCodexFilter] = useState<"ALL" | "SR" | "R" | "N">("ALL");
  const [activeItem, setActiveItem] = useState<PlayerItemView | null>(null);
  const [itemTargetId, setItemTargetId] = useState("");
  const [itemReturnCardId, setItemReturnCardId] = useState("");
  const [usingItem, setUsingItem] = useState(false);
  const [itemMsg, setItemMsg] = useState<string | null>(null);
  const [itemErr, setItemErr] = useState<string | null>(null);

  // AI 질문 상태
  const [aiMode, setAiMode] = useState<AiMode>("DEDUCTION");
  const [compareTargetId, setCompareTargetId] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);

  const handleUseItem = async (item: PlayerItemView) => {
    if ((item.needsTarget || item.needsReturnCard) && activeItem?.id !== item.id) {
      setActiveItem(item);
      setItemTargetId("");
      setItemReturnCardId("");
      setItemErr(null);
      return;
    }
    setUsingItem(true);
    setItemErr(null);
    setItemMsg(null);
    try {
      const res = await api<{ message: string }>("/api/me/items/use", {
        itemId: item.id,
        targetId: item.needsTarget ? itemTargetId : undefined,
        returnCardId: item.needsReturnCard ? itemReturnCardId : undefined,
      });
      setItemMsg(res.message);
      setActiveItem(null);
      await refresh();
    } catch (e) {
      setItemErr(e instanceof ApiRequestError ? e.message : "아이템 사용에 실패했어요.");
    } finally {
      setUsingItem(false);
    }
  };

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

  return (
    <div className="space-y-4">
      {/* 공용 150장 덱 현황 + 보유 힌트 카드함 (이름별 필터 배지 + 페이지네이션) */}
      {(() => {
        // 보유 카드의 이름(대상)별 집계
        const labelCounts = new Map<string, number>();
        for (const c of state.hintCards) {
          labelCounts.set(c.targetLabel, (labelCounts.get(c.targetLabel) ?? 0) + 1);
        }
        const filterLabels = [...labelCounts.keys()].sort((a, b) => {
          if (a === "내 마니또") return -1;
          if (b === "내 마니또") return 1;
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
          <Card>
            <SectionTitle
              right={
                <Badge tone="brand">
                  공용 덱 {state.session.deckRemaining} / {state.session.deckTotal}장
                </Badge>
              }
            >
              🃏 내 힌트 카드함 ({state.hintCards.length}장)
            </SectionTitle>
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
                    const prefix = label === "내 마니또" ? "🎯 " : label === "내 정보" ? "🔒 " : "";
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
                        c.isMyManitoCard
                          ? "border-brand/50 bg-brand/5"
                          : c.isSelfCard
                            ? "border-accent/50 bg-accent/5"
                            : "border-line bg-surface-2"
                      }`}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        {c.isTeamBadge && <Badge tone="brand">[팀]</Badge>}
                        {c.isMyManitoCard && <Badge tone="danger">🎯 내 마니또</Badge>}
                        {c.isSelfCard && <Badge tone="accent">🔒 내 정보(은폐)</Badge>}
                        {!c.isMyManitoCard && !c.isSelfCard && <Badge tone="neutral">{c.targetLabel}</Badge>}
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
          </Card>
        );
      })()}

      {/* 성경 테마 아이템 인벤토리 */}
      <Card>
        <SectionTitle
          right={
            <div className="flex items-center gap-1.5">
              <Badge>{state.items.length}개 보유</Badge>
              <button
                type="button"
                onClick={() => setShowCodex(true)}
                className="min-h-8 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-bold text-ink hover:brightness-95"
              >
                📖 족보
              </button>
            </div>
          }
        >
          🎒 성경 테마 아이템
        </SectionTitle>
        {itemMsg && (
          <div className="mb-3 rounded-xl border border-accent/40 bg-accent/10 p-2.5 text-xs font-semibold text-accent">
            {itemMsg}
          </div>
        )}
        <ErrorText message={itemErr} />

        {state.items.length === 0 ? (
          <p className="text-xs text-ink-soft">보유 중인 아이템이 없어요.</p>
        ) : (
          <div className="space-y-2">
            {state.items.map((it) => {
              const isOpen = activeItem?.id === it.id;
              return (
                <div key={it.id} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={it.grade === "SR" ? "danger" : it.grade === "R" ? "brand" : "neutral"}>
                          {it.grade}
                        </Badge>
                        <span className="text-sm font-bold text-ink">
                          {it.emoji} {it.name}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-soft">{it.description}</p>
                    </div>
                    <Button
                      variant="secondary"
                      loading={usingItem && isOpen}
                      onClick={() => handleUseItem(it)}
                      className="shrink-0 px-3 text-xs"
                    >
                      {isOpen ? "실행" : "사용"}
                    </Button>
                  </div>

                  {isOpen && it.needsTarget && (
                    <div className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">
                      <p className="text-xs font-semibold text-ink">대상 참가자 선택:</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {state.radar.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setItemTargetId(r.id)}
                            className={`min-h-10 rounded-lg border px-2 text-xs font-semibold ${
                              itemTargetId === r.id
                                ? "border-brand bg-brand text-brand-ink"
                                : "border-line bg-surface text-ink"
                            }`}
                          >
                            {r.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isOpen && it.needsReturnCard && (
                    <div className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">
                      <p className="text-xs font-semibold text-ink">덱으로 반납할 내 카드 선택:</p>
                      <div className="space-y-1">
                        {state.hintCards.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setItemReturnCardId(c.id)}
                            className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs ${
                              itemReturnCardId === c.id
                                ? "border-brand bg-brand/15 font-bold text-brand"
                                : "border-line bg-surface text-ink"
                            }`}
                          >
                            {c.targetLabel} · {c.questionLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* 전체 유저 리스트 레이더 */}
      <Card>
        <SectionTitle>📡 전체 유저 힌트 레이더</SectionTitle>
        <p className="mb-3 text-xs text-ink-soft">
          내 비밀 마니또의 정보를 가진 사람을 찾아 1:1 맞교환을 신청해 보세요!
        </p>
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
                    <>
                      <Badge>🃏 총 {r.totalHintCount}장</Badge>
                      {(r.myManitoHintCount ?? 0) > 0 && (
                        <Badge tone="danger">🎯 내 마니또 힌트 {r.myManitoHintCount}장</Badge>
                      )}
                    </>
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
      </Card>

      {/* 확장 AI 질문 패널 (기본 + 용의자 비교 + 방어 방향) */}
      <Card>
        <SectionTitle right={<Badge tone="brand">남은 질문권 {state.me.aiCredits}회</Badge>}>
          🤖 AI 추리 질문 (모호·범위형)
        </SectionTitle>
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
                  : aiMode === "COMPARE"
                    ? "예: 이 사람과 내 마니또는 성격이 비슷해?"
                    : "예: 내 타깃이 내 취미 쪽을 알아냈어?"
              }
            />
            <Button
              type="submit"
              iconOnly
              aria-label="AI 질문 전송"
              loading={asking}
              disabled={state.me.aiCredits <= 0 || !question.trim() || (aiMode === "COMPARE" && !compareTargetId)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </Button>
          </div>
          <ErrorText message={aiErr} />
        </form>

        {state.aiHistory.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-line pt-3">
            {state.aiHistory.map((h) => (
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
      </Card>

      {/* 아이템 족보(도감) 모달 */}
      {showCodex && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-ink">📖 성경 테마 아이템 족보 (20종)</h3>
                <p className="text-[11px] text-ink-soft">SR은 게임 전체에서 각 1개씩만 등장합니다!</p>
              </div>
              <Button variant="ghost" onClick={() => setShowCodex(false)} className="px-2 text-xs">
                닫기
              </Button>
            </div>

            <div className="mb-3 grid grid-cols-4 gap-1.5">
              {(
                [
                  ["ALL", "전체 (20)"],
                  ["SR", "🏆 SR (5)"],
                  ["R", "✨ R (5)"],
                  ["N", "🌿 N (10)"],
                ] as const
              ).map(([g, label]) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setCodexFilter(g)}
                  className={`min-h-9 rounded-xl border text-[11px] font-bold ${
                    codexFilter === g
                      ? "border-brand bg-brand/15 text-brand"
                      : "border-line bg-surface-2 text-ink-soft"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {state.itemCodex
                .filter((it) => codexFilter === "ALL" || it.grade === codexFilter)
                .map((it) => (
                  <div
                    key={it.code}
                    className={`rounded-xl border p-3 ${
                      it.remaining === 0
                        ? "border-line bg-surface-2/60 opacity-60"
                        : it.grade === "SR"
                          ? "border-danger/40 bg-danger/5"
                          : it.grade === "R"
                            ? "border-brand/40 bg-brand/5"
                            : "border-line bg-surface-2"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={it.grade === "SR" ? "danger" : it.grade === "R" ? "brand" : "neutral"}>
                          {it.grade}
                        </Badge>
                        <span className="text-sm font-bold text-ink">
                          {it.emoji} {it.name}
                        </span>
                        <span className="text-[11px] text-ink-soft">· {it.category}</span>
                      </div>
                      <Badge tone={it.remaining === 0 ? "danger" : it.grade === "SR" ? "warn" : "accent"}>
                        {it.remaining === 0 ? "품절 0" : `남음 ${it.remaining}/${it.maxStock}`}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{it.description}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
