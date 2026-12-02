"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import { playAlertTone, useWakeLock } from "@/lib/client/fx";
import type { JosephStorehouseView, JsResource } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";

const RESOURCE_META: Array<{ key: JsResource; emoji: string; name: string }> = [
  { key: "wheat", emoji: "🌾", name: "밀 (곡물)" },
  { key: "livestock", emoji: "🐑", name: "가축 (양·소)" },
  { key: "oil", emoji: "🫒", name: "올리브유" },
  { key: "wine", emoji: "🍇", name: "포도주" },
];

const QUICK_TAGS = ["🌾밀 ↑", "🌾밀 ↓", "🐑가축 ↑", "🐑가축 ↓", "🫒기름", "🍇포도주", "⚠️사기의심"];

export function JosephStorehouseGame({
  game,
  isHost,
  nowMs,
  refresh,
}: {
  game: JosephStorehouseView;
  isHost: boolean;
  nowMs: number;
  refresh: () => Promise<void>;
}) {
  useWakeLock(game.phase !== "GAME_OVER");

  const [blurred, setBlurred] = useState(false);
  const [showRankModal, setShowRankModal] = useState(false);
  const [showMemoSheet, setShowMemoSheet] = useState(false);
  const [memoTab, setMemoTab] = useState<"MINE" | "TEAM">("MINE");
  const [memoTags, setMemoTags] = useState<string[]>([]);
  const [memoBody, setMemoBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const lastRevRef = useRef<string | null>(null);
  const advancedKeyRef = useRef<string | null>(null);

  // 직접 계시 브로드캐스트 수신 시 천둥 효과음!
  useEffect(() => {
    if (game.revelationAnnouncedAt && game.revelationAnnouncedAt !== lastRevRef.current) {
      lastRevRef.current = game.revelationAnnouncedAt;
      playAlertTone("THUNDER");
    }
  }, [game.revelationAnnouncedAt]);

  const remainSec = game.phaseEndsAt
    ? Math.max(0, Math.ceil((Date.parse(game.phaseEndsAt) - nowMs) / 1000))
    : 0;

  // 타이머 만료 시 자동 페이즈 전환 트리거
  useEffect(() => {
    const key = `${game.gameId}:${game.roundNo}:${game.phase}`;
    if (game.phase !== "GAME_OVER" && game.phaseEndsAt && remainSec === 0 && advancedKeyRef.current !== key) {
      advancedKeyRef.current = key;
      void api("/api/games/js/advance", {}).then(() => refresh()).catch(() => {});
    }
  }, [game.gameId, game.roundNo, game.phase, game.phaseEndsAt, remainSec, refresh]);

  const buy = async (level: 1 | 2 | 3) => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/js/buy", { level });
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "구매에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const submitMemo = async (isShared: boolean) => {
    if (memoTags.length === 0 && !memoBody.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/js/memo", { tags: memoTags, body: memoBody.trim(), isShared });
      setMemoTags([]);
      setMemoBody("");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "메모 저장에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const adjustAlloc = async (res: JsResource, delta: number | "ALL" | "RESET") => {
    const cur = { ...game.myTeam.allocations };
    const totalUsed = cur.wheat + cur.livestock + cur.oil + cur.wine;
    const freeCash = Math.max(0, game.myTeam.cash - totalUsed);
    if (delta === "RESET") cur[res] = 0;
    else if (delta === "ALL") cur[res] += freeCash;
    else cur[res] = Math.max(0, cur[res] + Math.min(delta, freeCash));

    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/js/invest", cur);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "투자 조절에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const confirmInvest = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/games/js/confirm", {});
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "투자 확정에 실패했어요.");
    } finally {
      setBusy(false);
    }
  };

  const phaseLabel: Record<JosephStorehouseView["phase"], string> = {
    SHOP: "정보 상점",
    NEGOTIATION: "자유 거래·외교",
    INVEST: "자원 투자",
    RESULT: "시세 정산",
    GAME_OVER: "최종 종료",
  };

  const investedTotal =
    game.myTeam.allocations.wheat +
    game.myTeam.allocations.livestock +
    game.myTeam.allocations.oil +
    game.myTeam.allocations.wine;
  const uninvestedCash = Math.max(0, game.myTeam.cash - investedTotal);

  return (
    <div className="space-y-3 pb-16">
      {/* 상단 고정 헤더 */}
      <div className="sticky top-14 z-20 rounded-2xl border border-line bg-surface p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Badge tone="brand">{game.myTeam.houseName}</Badge>
              {game.myTeam.initialBonus > 0 && <Badge tone="accent">+200 보정</Badge>}
            </div>
            <p className="mt-0.5 text-[11px] text-ink-soft">
              R{game.roundNo}/6 · {phaseLabel[game.phase]} ({remainSec}초)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBlurred((b) => !b)}
              className="min-h-9 rounded-lg border border-line bg-surface-2 px-2.5 text-xs font-semibold text-ink"
            >
              {blurred ? "👁️ 보기" : "🙈 가리기"}
            </button>
            <button
              type="button"
              onClick={() => setShowRankModal(true)}
              className="min-h-9 rounded-lg bg-brand/15 px-2.5 text-xs font-extrabold text-brand"
            >
              🪙 {game.myTeam.cash.toLocaleString()}
            </button>
          </div>
        </div>
      </div>

      {/* 직접 계시 속보 배너 */}
      {game.revelationSoldOut && game.revelationBuyerHouse && (
        <div className="rounded-xl border border-warn bg-warn/15 px-3 py-2 text-xs font-extrabold text-warn">
          ⚡ 속보! [{game.revelationBuyerHouse}]이 500 달란트를 바쳐 &lsquo;하나님의 직접 계시&rsquo;를 영접했습니다!
        </div>
      )}

      <ErrorText message={err} />

      {/* ================= SHOP PHASE ================= */}
      {game.phase === "SHOP" && (
        <div className="space-y-3">
          <Card>
            <p className="text-xs font-bold text-ink-soft">📜 Lv.0 길거리 찌라시 — {game.roundTheme}</p>
            <p className="mt-1 text-sm font-semibold text-ink">{game.streetRumor}</p>
          </Card>

          <Card>
            <SectionTitle>🏪 정보 상점 (팀 공동 자본)</SectionTitle>
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 p-3">
                <div>
                  <p className="text-sm font-bold text-ink">👳‍♂️ Lv.1 시장 상인의 소문</p>
                  <p className="text-xs text-ink-soft">정확도 50~60% · 라운드당 최대 2회 ({game.myTeam.lv1PurchasedThisRound}/2)</p>
                </div>
                <Button
                  variant="secondary"
                  loading={busy}
                  disabled={game.myTeam.cash < 100 || game.myTeam.lv1PurchasedThisRound >= 2}
                  onClick={() => buy(1)}
                  className="text-xs"
                >
                  100
                </Button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2 p-3">
                <div>
                  <p className="text-sm font-bold text-ink">🧙‍♂️ Lv.2 예언자의 예언</p>
                  <p className="text-xs text-ink-soft">정확도 85% · 성경적 비유 · 라운드당 1회</p>
                </div>
                <Button
                  variant="secondary"
                  loading={busy}
                  disabled={game.myTeam.cash < 250 || game.myTeam.lv2PurchasedThisRound}
                  onClick={() => buy(2)}
                  className="text-xs"
                >
                  250
                </Button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-warn/50 bg-warn/10 p-3">
                <div>
                  <p className="text-sm font-bold text-ink">⚡ Lv.3 하나님의 직접 계시</p>
                  <p className="text-xs text-ink-soft">확정 100% 시세 전체 공개 · 선착순 1팀 한정!</p>
                </div>
                <Button
                  loading={busy}
                  disabled={game.revelationSoldOut || game.myTeam.cash < 500}
                  onClick={() => buy(3)}
                  className="text-xs"
                >
                  {game.revelationSoldOut ? "품절" : "500"}
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <SectionTitle>🎒 우리 팀이 구매한 정보</SectionTitle>
            <div className={blurred ? "select-none blur-md" : ""}>
              {game.myTeamPurchases.length === 0 ? (
                <p className="text-xs text-ink-soft">아직 구매한 정보가 없어요.</p>
              ) : (
                <div className="space-y-2">
                  {game.myTeamPurchases.map((p) => (
                    <div key={p.id} className="rounded-xl bg-surface-2 p-2.5 text-xs">
                      <Badge tone={p.level === 3 ? "warn" : "brand"}>Lv.{p.level}</Badge>
                      <p className="mt-1 font-semibold text-ink">{p.contentText}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ================= NEGOTIATION PHASE ================= */}
      {game.phase === "NEGOTIATION" && (
        <div className="space-y-3">
          <div className="rounded-xl bg-brand/10 px-3 py-2.5 text-xs font-bold text-brand">
            🗣️ 자리에서 일어나 타 팀과 정보를 거래하세요! (스마트폰 화면 직접 보여주기 금지)
          </div>

          <Card>
            <SectionTitle>🎒 우리 팀 보유 정보 (원터치 가리기 지원)</SectionTitle>
            <div className={`space-y-2 ${blurred ? "select-none blur-md" : ""}`}>
              {game.myTeamPurchases.length === 0 ? (
                <p className="text-xs text-ink-soft">이번 라운드 구매 정보 없음</p>
              ) : (
                game.myTeamPurchases.map((p) => (
                  <div key={p.id} className="rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm font-bold text-ink">
                    {p.contentText}
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* 외교 타임에는 첩보 메모 입력창 기본 펼침 */}
          <Card>
            <SectionTitle>📝 빠른 첩보 메모 (팀 공유 가능)</SectionTitle>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK_TAGS.map((tag) => {
                const on = memoTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setMemoTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]))
                    }
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      on ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface-2 text-ink"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            <Input
              value={memoBody}
              onChange={(e) => setMemoBody(e.target.value)}
              placeholder="예: 멤피스 팀이 밀 오른다고 함 (거짓말 같음)"
              maxLength={200}
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="secondary" loading={busy} onClick={() => submitMemo(false)} className="text-xs">
                개인 메모 저장
              </Button>
              <Button loading={busy} onClick={() => submitMemo(true)} className="text-xs">
                팀 보드에 공유
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ================= INVEST PHASE ================= */}
      {game.phase === "INVEST" && (
        <div className="space-y-3">
          <Card>
            <SectionTitle right={<Badge tone="accent">미투자 현금 {uninvestedCash.toLocaleString()}</Badge>}>
              📊 4대 자원 실시간 공동 배팅
            </SectionTitle>
            <div className="space-y-2.5">
              {RESOURCE_META.map((r) => (
                <div key={r.key} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-bold text-ink">
                      {r.emoji} {r.name}
                    </span>
                    <span className="text-sm font-extrabold text-brand">
                      {game.myTeam.allocations[r.key].toLocaleString()} 달란트
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <Button variant="secondary" onClick={() => adjustAlloc(r.key, 100)} className="px-1 text-xs">
                      +100
                    </Button>
                    <Button variant="secondary" onClick={() => adjustAlloc(r.key, 300)} className="px-1 text-xs">
                      +300
                    </Button>
                    <Button variant="secondary" onClick={() => adjustAlloc(r.key, "ALL")} className="px-1 text-xs">
                      전액
                    </Button>
                    <Button variant="ghost" onClick={() => adjustAlloc(r.key, "RESET")} className="px-1 text-xs">
                      초기화
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <Button
              className="mt-3 w-full"
              loading={busy}
              disabled={game.myTeam.myConfirmed || game.myTeam.isConfirmed}
              onClick={confirmInvest}
            >
              {game.myTeam.isConfirmed
                ? "✅ 우리 팀 투자 확정 완료!"
                : `✅ 우리 팀 투자 확정하기 (${game.myTeam.confirmedCount}/${game.myTeam.neededConfirmCount})`}
            </Button>
          </Card>
        </div>
      )}

      {/* ================= RESULT PHASE ================= */}
      {game.phase === "RESULT" && game.revealedRates && (
        <div className="space-y-3">
          <Card>
            <SectionTitle>📈 R{game.roundNo} 실제 시세 발표 — {game.roundTheme}</SectionTitle>
            <div className="grid grid-cols-2 gap-2">
              {RESOURCE_META.map((r) => {
                const rate = game.revealedRates![r.key];
                const profit = game.myTeam.lastRoundProfit?.[r.key] ?? 0;
                return (
                  <div key={r.key} className="rounded-xl border border-line bg-surface-2 p-3 text-center">
                    <p className="text-xs font-bold text-ink">
                      {r.emoji} {r.name}
                    </p>
                    <p className={`mt-1 text-lg font-extrabold ${rate >= 0 ? "text-accent" : "text-danger"}`}>
                      {rate >= 0 ? `+${rate}%` : `${rate}%`}
                    </p>
                    <p className="text-[11px] text-ink-soft">
                      손익: {profit >= 0 ? `+${profit}` : profit}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <SectionTitle>🏆 실시간 4개 가문 순위</SectionTitle>
            <div className="space-y-2">
              {game.rankings.map((t, idx) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs">
                  <span className="font-bold text-ink">
                    {idx + 1}위 · {t.houseName} {t.isMyTeam && "(우리 팀)"}
                  </span>
                  <span className="font-extrabold text-brand">{t.totalAssets.toLocaleString()} 달란트</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* ================= GAME_OVER ================= */}
      {game.phase === "GAME_OVER" && (
        <div className="space-y-3">
          <Card className="border-brand/50 bg-brand/10 text-center">
            <p className="text-xs font-bold text-brand">🏆 요셉의 창고 최종 우승</p>
            <h2 className="mt-1 text-2xl font-extrabold text-ink">{game.winnerHouse}</h2>
            <p className="mt-1 text-xs text-ink-soft">1위 가문 팀원 전원에게 우승 선택 보상이 지급되었어요!</p>
          </Card>
          <Card>
            <SectionTitle>최종 자산 순위</SectionTitle>
            <div className="space-y-2">
              {game.rankings.map((t, idx) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs">
                  <span className="font-bold text-ink">
                    {idx + 1}위 · {t.houseName} ({t.members.map((m) => m.name).join(", ")})
                  </span>
                  <span className="font-extrabold text-brand">{t.totalAssets.toLocaleString()}</span>
                </div>
              ))}
            </div>
            {isHost && (
              <Button
                className="mt-4 w-full"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  await api("/api/host/js/start", {});
                  await refresh();
                  setBusy(false);
                }}
              >
                🔄 팀 다시 섞어서 새 게임 시작
              </Button>
            )}
          </Card>
        </div>
      )}

      {/* 진행자 비상 강제 전환 미니 컨트롤러 */}
      {isHost && game.phase !== "GAME_OVER" && (
        <Button
          variant="secondary"
          className="w-full text-xs"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            await api("/api/host/js/force-phase", {});
            await refresh();
            setBusy(false);
          }}
        >
          ⏭️ 다음 페이즈 강제 전환 (진행자 비상)
        </Button>
      )}

      {/* 플로팅 첩보 메모 버튼 */}
      <button
        type="button"
        onClick={() => setShowMemoSheet(true)}
        className="fixed bottom-20 right-4 z-30 flex min-h-12 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-extrabold text-brand-ink shadow-lg"
      >
        📝 첩보 메모
      </button>

      {/* 순위표 모달 */}
      {showRankModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-sm space-y-3">
            <SectionTitle>🏆 실시간 가문 순위</SectionTitle>
            <div className="space-y-2">
              {game.rankings.map((t, idx) => (
                <div key={t.id} className="rounded-xl bg-surface-2 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {idx + 1}위 · {t.houseName}
                    </span>
                    <span className="text-brand">{t.totalAssets.toLocaleString()} 달란트</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-soft">{t.members.map((m) => m.name).join(", ")}</p>
                </div>
              ))}
            </div>
            <Button variant="secondary" className="w-full" onClick={() => setShowRankModal(false)}>
              닫기
            </Button>
          </Card>
        </div>
      )}

      {/* 첩보 메모 바텀 시트 */}
      {showMemoSheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
          <div className="max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink">📝 첩보 메모장</h3>
              <Button variant="ghost" onClick={() => setShowMemoSheet(false)} className="px-2 text-xs">
                닫기
              </Button>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMemoTab("MINE")}
                className={`min-h-10 rounded-xl border text-xs font-bold ${
                  memoTab === "MINE" ? "border-brand bg-brand/15 text-brand" : "border-line bg-surface-2 text-ink-soft"
                }`}
              >
                내 개인 메모 ({game.myMemos.length})
              </button>
              <button
                type="button"
                onClick={() => setMemoTab("TEAM")}
                className={`min-h-10 rounded-xl border text-xs font-bold ${
                  memoTab === "TEAM" ? "border-brand bg-brand/15 text-brand" : "border-line bg-surface-2 text-ink-soft"
                }`}
              >
                팀 공유 첩보 보드 ({game.teamSharedMemos.length})
              </button>
            </div>

            {memoTab === "MINE" && (
              <div className="mb-4 space-y-2 border-b border-line pb-3">
                <div className="flex flex-wrap gap-1">
                  {QUICK_TAGS.map((tag) => {
                    const on = memoTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setMemoTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]))
                        }
                        className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${
                          on ? "border-brand bg-brand text-brand-ink" : "border-line bg-surface-2 text-ink"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <Input value={memoBody} onChange={(e) => setMemoBody(e.target.value)} placeholder="메모 입력…" />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" loading={busy} onClick={() => submitMemo(false)} className="text-xs">
                    개인 저장
                  </Button>
                  <Button loading={busy} onClick={() => submitMemo(true)} className="text-xs">
                    팀 공유
                  </Button>
                </div>
              </div>
            )}

            <div className={`space-y-2 ${blurred ? "blur-md" : ""}`}>
              {(memoTab === "MINE" ? game.myMemos : game.teamSharedMemos).map((m) => (
                <div key={m.id} className="rounded-xl bg-surface-2 p-2.5 text-xs">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-ink-soft">
                    <span className="font-bold text-ink">{m.authorName} (R{m.roundNo})</span>
                    {m.isShared && <Badge tone="brand">팀 공유</Badge>}
                  </div>
                  {m.tags.length > 0 && <p className="font-semibold text-brand">{m.tags.join(" · ")}</p>}
                  {m.body && <p className="mt-0.5 text-ink">{m.body}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
