"use client";

import { Button, Card } from "@/components/ui";

export function StoryContent() {
  return (
    <div className="space-y-3 text-xs leading-relaxed text-ink">
      <div className="rounded-xl border border-brand/30 bg-brand/10 p-3 text-center">
        <p className="text-[11px] font-bold text-brand">시크릿 마니또 × 꼬리잡기</p>
        <p className="mt-0.5 text-sm font-extrabold text-ink">
          “사랑은 받기만 할 때가 아니라,
          <br />
          나를 사랑한 사람을 알아볼 때 완성됩니다.”
        </p>
      </div>

      <p className="text-ink-soft">
        오늘 우리 모두는 <strong className="text-ink">보이지 않는 사랑의 고리</strong>로 연결되었습니다. 여러분은
        누군가를 몰래 챙기는 <strong className="text-brand">비밀 천사(마니또)</strong>이자, 동시에 누군가의 은밀한
        섬김을 받고 있는 주인공입니다.
      </p>

      <div className="space-y-1.5 rounded-xl bg-surface-2 p-3">
        <p className="font-extrabold text-ink">🐑 왜 나를 섬기는 마니또를 찾아야 할까요?</p>
        <p className="text-ink-soft">
          가만히 섬김만 받고 있으면, 어느새 <strong className="text-ink">내가 섬기던 앞사람이 나를 먼저 알아봐</strong>{" "}
          그 팀으로 합류하게 됩니다.
        </p>
        <p className="text-ink-soft">
          반대로, <strong className="text-brand">나를 몰래 사랑하고 섬겨준 그 사람의 얼굴을 먼저 알아보고 이름을 불러주는 순간</strong>,
          숨어 있던 두 사람은 비로소 <strong className="text-ink">한 팀(동역자)</strong>이 되어 더 큰 공동체로 하나
          됩니다!
        </p>
      </div>

      <div className="space-y-2">
        <p className="font-extrabold text-ink">🎯 오늘의 두 가지 목표</p>
        <div className="rounded-xl border border-line bg-surface-2 p-2.5">
          <p className="font-bold text-accent">1. 💖 베스트 마니또 (최고의 섬김상)</p>
          <p className="mt-0.5 text-ink-soft">
            내가 섬기는 친구에게 익명 응원 쪽지를 보내고, 정체가 들키지 않게 따뜻하게 섬겨주세요!
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface-2 p-2.5">
          <p className="font-bold text-brand">2. 🏆 최종 우승 팀 (가장 큰 공동체)</p>
          <p className="mt-0.5 text-ink-soft">
            미션·미니게임으로 <strong className="text-ink">유일한 힌트 카드</strong>와{" "}
            <strong className="text-ink">성경 테마 아이템</strong>을 모아 서로{" "}
            <strong className="text-ink">1:1 맞교환</strong>하고, 앞사람에게 들키기 전에 나를 섬겨준 동역자를 먼저
            찾아 가장 큰 팀을 이루세요!
          </p>
        </div>
      </div>
    </div>
  );
}

export function StoryModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <Card className="max-h-[85dvh] w-full max-w-sm space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-ink">🐑 사랑은 알아볼 때 완성된다</h3>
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
