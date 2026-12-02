"use client";

import { useEffect, useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import type { ParticipantState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";

interface PartnerCardMeta {
  id: string;
  targetLabel: string;
  questionLabel: string;
}

export function TradeTab({
  state,
  refresh,
  initialPartnerId,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
  initialPartnerId: string;
}) {
  const [partnerId, setPartnerId] = useState(initialPartnerId);
  const [partnerCards, setPartnerCards] = useState<PartnerCardMeta[]>([]);
  const [partnerCloaked, setPartnerCloaked] = useState(false);
  const [loadingPartner, setLoadingPartner] = useState(false);

  const [offeredCardId, setOfferedCardId] = useState("");
  const [requestedCardId, setRequestedCardId] = useState("");
  const [submittingTrade, setSubmittingTrade] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const [msgPartnerId, setMsgPartnerId] = useState(initialPartnerId);
  const [msgText, setMsgText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (initialPartnerId) {
      setTimeout(() => {
        setPartnerId(initialPartnerId);
        setMsgPartnerId(initialPartnerId);
      }, 0);
    }
  }, [initialPartnerId]);

  useEffect(() => {
    if (!partnerId) return;
    let active = true;
    setTimeout(() => {
      if (active) setLoadingPartner(true);
    }, 0);
    api<{ cloaked: boolean; cards: PartnerCardMeta[] }>(
      `/api/me/trades/partner-cards?partnerId=${encodeURIComponent(partnerId)}`,
    )
      .then((res) => {
        if (!active) return;
        setPartnerCloaked(res.cloaked);
        setPartnerCards(res.cards);
        setRequestedCardId("");
      })
      .catch(() => {
        if (active) setPartnerCards([]);
      })
      .finally(() => {
        if (active) setLoadingPartner(false);
      });
    return () => {
      active = false;
    };
  }, [partnerId]);

  const handlePropose = async () => {
    if (!partnerId || !offeredCardId || !requestedCardId) return;
    setSubmittingTrade(true);
    setErr(null);
    setFeedback(null);
    try {
      await api("/api/me/trades", { toId: partnerId, offeredCardId, requestedCardId });
      setFeedback("🤝 1:1 힌트 카드 교환 신청을 보냈어요!");
      setOfferedCardId("");
      setRequestedCardId("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "교환 신청에 실패했어요.");
    } finally {
      setSubmittingTrade(false);
    }
  };

  const handleRespond = async (tradeId: string, action: "ACCEPT" | "REJECT" | "CANCEL") => {
    setRespondingId(tradeId);
    setErr(null);
    setFeedback(null);
    try {
      await api(`/api/me/trades/${tradeId}/respond`, { action });
      setFeedback(action === "ACCEPT" ? "🎉 1:1 카드 교환이 성사되었어요!" : "처리되었어요.");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "처리에 실패했어요.");
    } finally {
      setRespondingId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgPartnerId || !msgText.trim()) return;
    setSendingMsg(true);
    setErr(null);
    try {
      await api("/api/me/messages", { toId: msgPartnerId, body: msgText.trim() });
      setMsgText("");
      await refresh();
    } catch (error) {
      setErr(error instanceof ApiRequestError ? error.message : "메시지 전송에 실패했어요.");
    } finally {
      setSendingMsg(false);
    }
  };

  const others = state.radar.filter((r) => !r.isTeamMate);

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs font-semibold text-accent">
          {feedback}
        </div>
      )}
      <ErrorText message={err} />

      {/* 대기 중인 1:1 교환 신청 */}
      {state.trades.length > 0 && (
        <Card className="border-brand/40">
          <SectionTitle right={<Badge tone="brand">{state.trades.length}건</Badge>}>
            🔄 진행 중인 1:1 교환 신청
          </SectionTitle>
          <div className="space-y-2.5">
            {state.trades.map((t) => (
              <div key={t.id} className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-bold text-ink">
                    {t.direction === "INCOMING" ? `📩 ${t.partnerName}님의 신청` : `📤 ${t.partnerName}님에게 보냄`}
                  </span>
                  <Badge tone="warn">대기 중</Badge>
                </div>
                <p className="text-ink-soft">
                  {t.direction === "INCOMING" ? "상대가 주는 카드" : "내가 주는 카드"}:{" "}
                  <strong className="text-ink">
                    {t.offeredCard.targetLabel} ({t.offeredCard.questionLabel})
                  </strong>
                </p>
                <p className="mt-0.5 text-ink-soft">
                  {t.direction === "INCOMING" ? "내가 주는 카드" : "상대가 주는 카드"}:{" "}
                  <strong className="text-ink">
                    {t.requestedCard.targetLabel} ({t.requestedCard.questionLabel})
                  </strong>
                </p>
                <div className="mt-2.5 flex gap-2">
                  {t.direction === "INCOMING" ? (
                    <>
                      <Button
                        loading={respondingId === t.id}
                        onClick={() => handleRespond(t.id, "ACCEPT")}
                        className="flex-1 text-xs"
                      >
                        ✅ 수락 (맞교환)
                      </Button>
                      <Button
                        variant="secondary"
                        loading={respondingId === t.id}
                        onClick={() => handleRespond(t.id, "REJECT")}
                        className="flex-1 text-xs"
                      >
                        거절
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      loading={respondingId === t.id}
                      onClick={() => handleRespond(t.id, "CANCEL")}
                      className="w-full text-xs"
                    >
                      신청 취소
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 새 1:1 맞교환 신청 */}
      <Card>
        <SectionTitle>🤝 1:1 힌트 카드 맞교환 신청</SectionTitle>
        <p className="mb-3 text-xs text-ink-soft">
          일방 전송은 불가하며, 내 카드 1장과 상대 카드 1장의 1:1 맞교환만 가능해요.
        </p>

        <div className="space-y-3">
          <select
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
          >
            <option value="">교환할 상대 선택…</option>
            {others.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.totalHintCount !== null ? `(총 ${r.totalHintCount}장)` : "(위장 중)"}
              </option>
            ))}
          </select>

          {partnerId && (
            <>
              <div>
                <p className="mb-1 text-xs font-semibold text-ink">1) 내가 내놓을 카드 선택</p>
                {state.hintCards.length === 0 ? (
                  <p className="text-xs text-ink-soft">보유 중인 내 카드가 없어요.</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {state.hintCards.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setOfferedCardId(c.id)}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs ${
                          offeredCardId === c.id
                            ? "border-brand bg-brand/15 font-bold text-brand"
                            : "border-line bg-surface-2 text-ink"
                        }`}
                      >
                        {c.targetLabel} · {c.questionLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold text-ink">2) 상대방에게 요청할 카드 선택</p>
                {loadingPartner ? (
                  <p className="text-xs text-ink-soft">상대 카드 목록 불러오는 중…</p>
                ) : partnerCloaked ? (
                  <p className="text-xs text-warn">☁️ 상대가 구름기둥 위장 중이라 카드 목록이 보이지 않아요.</p>
                ) : partnerCards.length === 0 ? (
                  <p className="text-xs text-ink-soft">상대방이 보유한 카드가 없어요.</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {partnerCards.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setRequestedCardId(c.id)}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs ${
                          requestedCardId === c.id
                            ? "border-brand bg-brand/15 font-bold text-brand"
                            : "border-line bg-surface-2 text-ink"
                        }`}
                      >
                        {c.targetLabel} · {c.questionLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button
                className="w-full"
                loading={submittingTrade}
                disabled={!offeredCardId || !requestedCardId}
                onClick={handlePropose}
              >
                1:1 교환 신청 보내기
              </Button>
            </>
          )}
        </div>
      </Card>

      {/* 1:1 협상 메신저 */}
      <Card>
        <SectionTitle>💬 1:1 협상 메신저</SectionTitle>
        <form onSubmit={handleSendMessage} className="space-y-2">
          <select
            value={msgPartnerId}
            onChange={(e) => setMsgPartnerId(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
          >
            <option value="">대화 상대 선택…</option>
            {state.radar.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <Input
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              maxLength={300}
              placeholder="예: 내 마니또 카드랑 교환할래요?"
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              iconOnly
              aria-label="메시지 전송"
              loading={sendingMsg}
              disabled={!msgPartnerId || !msgText.trim()}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-5 w-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </Button>
          </div>
        </form>

        <div className="mt-3 max-h-60 space-y-2 overflow-y-auto border-t border-line pt-3">
          {state.messages.length === 0 ? (
            <p className="text-xs text-ink-soft">아직 주고받은 메시지가 없어요.</p>
          ) : (
            state.messages.map((m) => {
              const mine = m.fromId === state.me.id;
              return (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    mine ? "ml-6 bg-brand/15 text-ink" : "mr-6 bg-surface-2 text-ink"
                  }`}
                >
                  <p className="mb-0.5 text-[11px] font-bold text-ink-soft">
                    {mine ? `나 → ${m.toName}` : `${m.fromName} → 나`}
                  </p>
                  <p>{m.body}</p>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
