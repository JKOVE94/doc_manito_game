"use client";

import { useState } from "react";
import type { EndingView as EndingData } from "@/lib/types";
import { Badge, Button, Card, SectionTitle } from "@/components/ui";

const PAGE_SIZE = 12;

export function EndingView({ ending }: { ending: EndingData }) {
  const [page, setPage] = useState(1);
  const visiblePhotos = ending.photoAlbum.slice(0, page * PAGE_SIZE);
  const hasMore = visiblePhotos.length < ending.photoAlbum.length;

  return (
    <div className="space-y-4 pb-10">
      {ending.winnerTeam && (
        <Card className="border-brand/50 bg-brand/10 text-center">
          <p className="text-xs font-bold text-brand">🏆 최종 우승 팀</p>
          <h2 className="mt-1 text-2xl font-extrabold text-ink">{ending.winnerTeam.leaderName} 팀</h2>
          <p className="mt-1 text-xs text-ink-soft">총 {ending.winnerTeam.members.length}명 세력 달성!</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {ending.winnerTeam.members.map((m) => (
              <Badge key={m.id} tone="brand">
                {m.name}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      {ending.bestManito && (
        <Card className="border-accent/50 bg-accent/10 text-center">
          <p className="text-xs font-bold text-accent">💖 베스트 마니또 (최고의 섬김상)</p>
          <h2 className="mt-1 text-2xl font-extrabold text-ink">{ending.bestManito.name}님</h2>
          <p className="mt-1 text-xs text-ink-soft">
            사진 미션 {ending.bestManito.missionsPassed}회 통과 · 익명 응원 쪽지 {ending.bestManito.notesSent}회 발송!
          </p>
        </Card>
      )}

      <Card>
        <SectionTitle>🛡️ 최종 팀 순위</SectionTitle>
        <div className="space-y-2">
          {ending.teams.map((t, idx) => (
            <div key={t.leaderId} className="rounded-xl border border-line bg-surface-2 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-bold text-ink">
                  {idx + 1}위 · {t.leaderName} 팀
                </span>
                <Badge tone={idx === 0 ? "brand" : "neutral"}>{t.size}명</Badge>
              </div>
              <p className="text-xs text-ink-soft">{t.members.map((m) => m.name).join(", ")}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle>🔄 최초 마니또 순환 고리</SectionTitle>
        <div className="space-y-1.5">
          {ending.initialRing.map((r) => (
            <div
              key={r.position}
              className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs"
            >
              <span className="font-bold text-ink">{r.giverName}</span>
              <span className="text-ink-soft">── 섬김 ──▶</span>
              <span className="font-bold text-brand">{r.receiverName}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle right={<Badge>{ending.photoAlbum.length}장</Badge>}>📸 오늘의 파티 포토 앨범</SectionTitle>
        {ending.photoAlbum.length === 0 ? (
          <p className="text-xs text-ink-soft">아직 등록된 통과 미션 사진이 없어요.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              {visiblePhotos.map((p) => (
                <div key={p.id} className="overflow-hidden rounded-xl border border-line bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.photoUrl}
                    alt={p.missionTitle}
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                  <div className="p-2">
                    <p className="truncate text-xs font-bold text-ink">{p.missionTitle}</p>
                    <p className="text-[11px] text-ink-soft">{p.participantName}</p>
                    {p.aiComment && <p className="mt-1 line-clamp-2 text-[11px] text-accent">“{p.aiComment}”</p>}
                  </div>
                </div>
              ))}
            </div>
            {hasMore && (
              <Button variant="secondary" className="mt-3 w-full text-xs" onClick={() => setPage((x) => x + 1)}>
                사진 더 보기 ({visiblePhotos.length} / {ending.photoAlbum.length})
              </Button>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
