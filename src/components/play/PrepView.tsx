"use client";

import { useState } from "react";
import { AGE_OPTIONS, PROFILE_QUESTIONS } from "@/lib/config";
import { api, ApiRequestError } from "@/lib/client/api";
import { uploadSelfiePhoto } from "@/lib/client/upload";
import type { ParticipantState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Input, SectionTitle } from "@/components/ui";
import { StoryContent } from "./StoryModal";

export function PrepView({
  state,
  refresh,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>(() => ({ ...state.me.profileAnswers }));
  const [selfiePreview, setSelfiePreview] = useState<string | null>(state.me.selfieUrl);
  const [uploadingSelfie, setUploadingSelfie] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readyLoading, setReadyLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const filledCount = PROFILE_QUESTIONS.filter((q) => (answers[q.index] ?? "").trim().length > 0).length;
  const hasSelfie = Boolean(selfiePreview || state.me.selfieUrl);
  const canReady = hasSelfie && filledCount === PROFILE_QUESTIONS.length;

  const handleSelfieChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSelfie(true);
    setErr(null);
    setMsg(null);
    try {
      const path = await uploadSelfiePhoto(file);
      await api("/api/me/profile", { answers, selfiePath: path });
      setSelfiePreview(URL.createObjectURL(file));
      setMsg("셀카가 등록되었어요!");
      await refresh();
    } catch (error) {
      setErr(error instanceof ApiRequestError || error instanceof Error ? error.message : "셀카 업로드 실패");
    } finally {
      setUploadingSelfie(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      await api("/api/me/profile", { answers });
      setMsg("프로필 11문항이 저장되었어요!");
      await refresh();
    } catch (error) {
      setErr(error instanceof ApiRequestError ? error.message : "저장에 실패했어요.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReady = async () => {
    setReadyLoading(true);
    setErr(null);
    try {
      if (!state.me.isReady) {
        await api("/api/me/profile", { answers });
      }
      await api("/api/me/ready", { ready: !state.me.isReady });
      await refresh();
    } catch (error) {
      setErr(error instanceof ApiRequestError ? error.message : "준비 상태 변경에 실패했어요.");
    } finally {
      setReadyLoading(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <Card>
        <SectionTitle>🎭 게임 스토리: 은밀한 섬김, 들키면 동역자!</SectionTitle>
        <StoryContent />
      </Card>

      <Card>
        <SectionTitle
          right={<Badge tone={hasSelfie ? "accent" : "warn"}>{hasSelfie ? "등록 완료" : "필수"}</Badge>}
        >
          1. 본인 셀카 촬영 (필수)
        </SectionTitle>
        <p className="mb-3 text-xs text-ink-soft">
          사진 미션 AI 자동 판정과 미니게임 프로필 카드로 사용돼요. 지금 얼굴이 잘 보이게 찍어 주세요!
        </p>
        <div className="flex items-center gap-4">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-2">
            {selfiePreview || state.me.selfieUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selfiePreview ?? state.me.selfieUrl ?? ""}
                alt="내 셀카"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-2xl">📸</div>
            )}
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-ink hover:brightness-95">
            {uploadingSelfie ? "업로드 중…" : hasSelfie ? "셀카 다시 찍기" : "카메라로 셀카 찍기"}
            <input
              type="file"
              accept="image/*"
              capture="user"
              disabled={uploadingSelfie}
              onChange={handleSelfieChange}
              className="hidden"
            />
          </label>
        </div>
      </Card>

      <Card>
        <SectionTitle
          right={
            <Badge tone={filledCount === PROFILE_QUESTIONS.length ? "accent" : "neutral"}>
              {filledCount} / {PROFILE_QUESTIONS.length}
            </Badge>
          }
        >
          2. 프로필 11문항 작성
        </SectionTitle>
        <p className="mb-3 text-xs text-ink-soft">
          0번 나이대는 AI 질문에만 모호하게 쓰이고 힌트 카드에는 나오지 않아요. 1~10번은 가챠 힌트 카드가 됩니다!
        </p>

        <div className="space-y-3">
          {PROFILE_QUESTIONS.map((q) => (
            <div key={q.index}>
              <label className="mb-1 block text-xs font-semibold text-ink">
                {q.index === 0 ? "기본" : `${q.index}.`} {q.label}
              </label>
              {q.index === 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {AGE_OPTIONS.map((opt) => {
                    const selected = answers[0] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, 0: opt }))}
                        className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition ${
                          selected
                            ? "border-brand bg-brand/15 text-brand"
                            : "border-line bg-surface-2 text-ink-soft"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Input
                  value={answers[q.index] ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.index]: e.target.value }))}
                  placeholder={q.placeholder}
                  maxLength={100}
                />
              )}
            </div>
          ))}
        </div>

        <ErrorText message={err} />
        {msg && <p className="mt-2 text-xs font-semibold text-accent">{msg}</p>}

        <div className="mt-4 flex gap-2">
          <Button variant="secondary" loading={saving} onClick={handleSave} className="flex-1">
            임시 저장
          </Button>
          <Button
            variant={state.me.isReady ? "secondary" : "primary"}
            loading={readyLoading}
            disabled={!state.me.isReady && !canReady}
            onClick={handleToggleReady}
            className="flex-1"
          >
            {state.me.isReady ? "준비 취소" : "✅ 준비 완료"}
          </Button>
        </div>
      </Card>

      <Card>
        <SectionTitle right={<Badge>{state.readyList.length}명 입장</Badge>}>참가자 준비 현황</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {state.readyList.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-line bg-surface-2 px-3 py-2"
            >
              <span className="truncate text-sm font-medium text-ink">
                {p.name}
                {p.isHost && <span className="ml-1 text-xs text-brand">🎙️</span>}
              </span>
              <Badge tone={p.isReady ? "accent" : "neutral"}>{p.isReady ? "준비" : "작성중"}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
