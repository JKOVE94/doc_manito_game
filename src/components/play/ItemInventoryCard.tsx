"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import type { ParticipantState, PlayerItemView } from "@/lib/types";
import { Badge, Button, ErrorText } from "@/components/ui";
import { FoldableCard } from "@/components/ui/FoldableCard";

export function ItemInventoryCard({
  state,
  refresh,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
}) {
  const [showCodex, setShowCodex] = useState(false);
  const [codexFilter, setCodexFilter] = useState<"ALL" | "SR" | "R" | "N">("ALL");
  const [activeItem, setActiveItem] = useState<PlayerItemView | null>(null);
  const [itemTargetId, setItemTargetId] = useState("");
  const [itemReturnCardId, setItemReturnCardId] = useState("");
  const [usingItem, setUsingItem] = useState(false);
  const [itemMsg, setItemMsg] = useState<string | null>(null);
  const [itemErr, setItemErr] = useState<string | null>(null);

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

  return (
    <>
      <FoldableCard
        title={state.me.teamMembers.length > 1 ? "🎒 성경 테마 아이템 (팀 공유)" : "🎒 성경 테마 아이템"}
        badge={<Badge tone={state.items.length > 0 ? "brand" : "neutral"}>{state.items.length}개</Badge>}
        actions={
          <button
            type="button"
            onClick={() => setShowCodex(true)}
            className="min-h-8 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-bold text-ink hover:brightness-95"
          >
            📖 족보
          </button>
        }
        summary={
          state.items.length === 0 ? (
            <span>보유 중인 아이템이 없어요. 미션 보상으로 뽑아보세요!</span>
          ) : (
            <div className="flex flex-wrap gap-1">
              {state.items.slice(0, 4).map((it) => (
                <Badge key={it.id} tone={it.grade === "SR" ? "danger" : it.grade === "R" ? "brand" : "neutral"}>
                  {it.emoji} {it.name}
                </Badge>
              ))}
              {state.items.length > 4 && <Badge>+{state.items.length - 4}</Badge>}
            </div>
          )
        }
      >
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
      </FoldableCard>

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
    </>
  );
}
