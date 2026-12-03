"use client";

import { Button, Card } from "@/components/ui";

export function StoryContent() {
  return (
    <div className="space-y-3 text-xs leading-relaxed text-ink">
      <div className="rounded-xl border border-brand/30 bg-brand/10 p-3 text-center">
        <p className="text-[11px] font-bold text-brand">마태복음 6장 3절 모티브</p>
        <p className="mt-0.5 text-sm font-extrabold text-ink">
          “왼손이 하는 것을 오른손이 모르게 하라!”
        </p>
      </div>

      <p className="text-ink-soft">
        오늘 우리 모두는 <strong className="text-ink">보이지 않는 하나의 사랑의 고리</strong>로 연결되었습니다.
        여러분은 누군가를 몰래 챙기는 <strong className="text-brand">비밀 천사(마니또)</strong>이자, 동시에 누군가의
        은밀한 섬김을 받고 있는 주인공입니다.
      </p>

      <div className="rounded-xl bg-surface-2 p-3 space-y-1.5">
        <p className="font-extrabold text-ink">🐾 왜 ‘마니또 × 꼬리잡기’인가요?</p>
        <p className="text-ink-soft">
          진짜 비밀 천사라면 <strong className="text-ink">끝까지 들키지 않고 섬겨야</strong> 합니다! 만약 여러분이{" "}
          <strong className="text-brand">나를 몰래 섬기는 비밀 마니또의 정체</strong>를 추리해 꼬리를 잡아낸다면,
          들켜버린 비밀 천사는 여러분의 <strong className="text-ink">든든한 동역자(한 팀)</strong>로 합류합니다.
        </p>
      </div>

      <div className="space-y-2">
        <p className="font-extrabold text-ink">🎯 오늘의 두 가지 목표</p>
        <div className="rounded-xl border border-line bg-surface-2 p-2.5">
          <p className="font-bold text-accent">1. 💖 은밀하고 따뜻하게 섬기기 (베스트 마니또)</p>
          <p className="mt-0.5 text-ink-soft">
            내가 섬기는 친구에게 익명 응원 쪽지를 보내고, 정체가 들키지 않게 자연스럽게 챙겨주세요!
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2 p-2.5">
          <p className="font-bold text-brand">2. 🔎 나를 섬기는 마니또 꼬리 잡기 (최종 우승 팀)</p>
          <p className="mt-0.5 text-ink-soft">
            미션·미니게임으로 <strong className="text-ink">유일한 힌트 카드</strong>와{" "}
            <strong className="text-ink">성경 테마 아이템</strong>을 얻고, 다른 사람들과{" "}
            <strong className="text-ink">1:1 맞교환</strong>하며 나를 섬기는 마니또의 정체를 밝혀 한 팀으로
            영입하세요!
          </p>
        </div>
      </div>
    </div>
  );
}

export function StoryModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <Card className="max-h-[85dvh] w-full max-w-sm overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-ink">🎭 게임 스토리 & 룰</h3>
          <Button variant="ghost" onClick={onClose} className="px-2 text-xs">
            닫기
          </Button>
        </div>
        <StoryContent />
        <Button className="w-full" onClick={onClose}>
          이해했어요!
        </Button>
      </Card>
    </div>
  );
}
