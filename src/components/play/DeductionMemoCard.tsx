"use client";

import { useEffect, useState } from "react";
import type { ParticipantState } from "@/lib/types";
import { Badge, Button, Input } from "@/components/ui";
import { FoldableCard } from "@/components/ui/FoldableCard";

type SuspectStatus = "MAYBE" | "TOP" | "CLEARED";

interface PairGuess {
  id: string;
  giverName: string;
  receiverName: string;
  note: string;
}

interface DeductionMemoData {
  suspects: Record<string, SuspectStatus>;
  pairs: PairGuess[];
  freeNote: string;
}

const EMPTY_MEMO: DeductionMemoData = {
  suspects: {},
  pairs: [],
  freeNote: "",
};

function nextSuspectStatus(cur: SuspectStatus | undefined): SuspectStatus | undefined {
  if (!cur) return "MAYBE";
  if (cur === "MAYBE") return "TOP";
  if (cur === "TOP") return "CLEARED";
  return undefined;
}

export function DeductionMemoCard({ state }: { state: ParticipantState }) {
  const storageKey = `manito_v3_deduction_memo:${state.session.startedAt ?? "ready"}:${state.me.id}`;

  const [memo, setMemo] = useState<DeductionMemoData>(() => {
    if (typeof window === "undefined") return EMPTY_MEMO;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return EMPTY_MEMO;
      const parsed = JSON.parse(raw) as Partial<DeductionMemoData>;
      return {
        suspects: parsed.suspects ?? {},
        pairs: Array.isArray(parsed.pairs) ? parsed.pairs : [],
        freeNote: typeof parsed.freeNote === "string" ? parsed.freeNote : "",
      };
    } catch {
      return EMPTY_MEMO;
    }
  });

  const [giverName, setGiverName] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [pairNote, setPairNote] = useState("");

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(memo));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, memo]);

  const candidates = state.radar.filter((r) => !r.isTeamMate);
  const allNames = [state.me.name, ...state.radar.map((r) => r.name)];

  const topSuspects = candidates.filter((c) => memo.suspects[c.id] === "TOP");
  const maybeSuspects = candidates.filter((c) => memo.suspects[c.id] === "MAYBE");

  const toggleSuspect = (id: string) => {
    setMemo((prev) => {
      const next = { ...prev.suspects };
      const status = nextSuspectStatus(next[id]);
      if (status) {
        next[id] = status;
      } else {
        delete next[id];
      }
      return { ...prev, suspects: next };
    });
  };

  const handleAddPair = (e: React.FormEvent) => {
    e.preventDefault();
    if (!giverName || !receiverName || giverName === receiverName) return;
    const item: PairGuess = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      giverName,
      receiverName,
      note: pairNote.trim(),
    };
    setMemo((prev) => ({ ...prev, pairs: [item, ...prev.pairs] }));
    setPairNote("");
  };

  const removePair = (id: string) => {
    setMemo((prev) => ({ ...prev, pairs: prev.pairs.filter((p) => p.id !== id) }));
  };

  return (
    <FoldableCard
      title="📝 나만의 추리 메모장"
      badge={
        <Badge tone={topSuspects.length > 0 ? "danger" : "neutral"}>
          용의자 {topSuspects.length + maybeSuspects.length}명
        </Badge>
      }
      summary={
        topSuspects.length > 0 || maybeSuspects.length > 0 || memo.pairs.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {topSuspects.map((c) => (
              <Badge key={c.id} tone="danger">
                🎯 {c.name}
              </Badge>
            ))}
            {maybeSuspects.map((c) => (
              <Badge key={c.id} tone="warn">
                🤔 {c.name}
              </Badge>
            ))}
            {memo.pairs.length > 0 && <Badge tone="neutral">관계 추리 {memo.pairs.length}건</Badge>}
          </div>
        ) : (
          <span>의심 인물과 마니또 관계 추리를 기록해 두세요 (내 폰 자동저장)</span>
        )
      }
    >

      {/* 1. 내 마니또 의심 인물 (용의자 보드) */}
      <div className="mb-4">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-ink">🎯 내 마니또 의심 인물</p>
          <span className="text-[11px] text-ink-soft">탭: 🤔의심 → 🎯유력 → ❌제외</span>
        </div>

        {(topSuspects.length > 0 || maybeSuspects.length > 0) && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-brand/30 bg-brand/5 px-2.5 py-2">
            <span className="text-[11px] font-bold text-brand">현재 용의자:</span>
            {topSuspects.map((c) => (
              <Badge key={c.id} tone="danger">
                🎯 {c.name}
              </Badge>
            ))}
            {maybeSuspects.map((c) => (
              <Badge key={c.id} tone="warn">
                🤔 {c.name}
              </Badge>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {candidates.map((c) => {
            const st = memo.suspects[c.id];
            const style =
              st === "TOP"
                ? "border-danger bg-danger/15 text-danger font-extrabold"
                : st === "MAYBE"
                  ? "border-warn bg-warn/15 text-warn font-bold"
                  : st === "CLEARED"
                    ? "border-line bg-surface-2/60 text-ink-soft line-through opacity-60"
                    : "border-line bg-surface-2 text-ink";
            const prefix = st === "TOP" ? "🎯 " : st === "MAYBE" ? "🤔 " : st === "CLEARED" ? "❌ " : "";
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleSuspect(c.id)}
                className={`rounded-full border px-2.5 py-1 text-xs transition ${style}`}
              >
                {prefix}
                {c.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. 마니또 관계 추리 메모 ("A → B의 마니또인 것 같다") */}
      <div className="mb-4 border-t border-line pt-3">
        <p className="mb-2 text-xs font-bold text-ink">🔗 관계 추리 기록 (누가 누구의 마니또?)</p>
        <form onSubmit={handleAddPair} className="space-y-2">
          <div className="flex items-center gap-1.5">
            <select
              value={giverName}
              onChange={(e) => setGiverName(e.target.value)}
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
            >
              <option value="">마니또 (주는 사람)</option>
              {allNames.map((n) => (
                <option key={`g-${n}`} value={n}>
                  {n === state.me.name ? `${n} (나)` : n}
                </option>
              ))}
            </select>
            <span className="shrink-0 text-xs font-extrabold text-brand">→</span>
            <select
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
            >
              <option value="">대상 (받는 사람)</option>
              {allNames.map((n) => (
                <option key={`r-${n}`} value={n}>
                  {n === state.me.name ? `${n} (나)` : n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              value={pairNote}
              onChange={(e) => setPairNote(e.target.value)}
              maxLength={80}
              placeholder="추리 근거 메모 (선택 · 예: 아까 간식 챙겨줌)"
              className="min-h-10 min-w-0 flex-1 text-xs"
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={!giverName || !receiverName || giverName === receiverName}
              className="min-h-10 shrink-0 px-3 text-xs"
            >
              추가
            </Button>
          </div>
        </form>

        {memo.pairs.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {memo.pairs.map((p) => (
              <div
                key={p.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink">
                    {p.giverName === state.me.name ? `${p.giverName}(나)` : p.giverName}{" "}
                    <span className="text-brand">→</span>{" "}
                    {p.receiverName === state.me.name ? `${p.receiverName}(나)` : p.receiverName}
                    <span className="ml-1 font-normal text-ink-soft">의 마니또 추측</span>
                  </p>
                  {p.note && <p className="mt-0.5 text-ink-soft">“{p.note}”</p>}
                </div>
                <button
                  type="button"
                  onClick={() => removePair(p.id)}
                  aria-label="추리 메모 삭제"
                  className="shrink-0 rounded-lg px-1.5 py-0.5 text-xs font-bold text-ink-soft hover:bg-surface hover:text-danger"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. 자유 메모 */}
      <div className="border-t border-line pt-3">
        <p className="mb-1.5 text-xs font-bold text-ink">✏️ 자유 추리 메모</p>
        <textarea
          rows={3}
          value={memo.freeNote}
          onChange={(e) => setMemo((prev) => ({ ...prev, freeNote: e.target.value }))}
          maxLength={600}
          placeholder="AI 답변 요약, 현장 목격담, 힌트 조합 등을 자유롭게 적어두세요..."
          className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-brand"
        />
      </div>
    </FoldableCard>
  );
}
