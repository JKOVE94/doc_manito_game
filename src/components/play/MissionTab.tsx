"use client";

import { useState } from "react";
import { api, ApiRequestError } from "@/lib/client/api";
import { uploadMissionPhoto } from "@/lib/client/upload";
import type { ParticipantState } from "@/lib/types";
import { Badge, Button, Card, ErrorText, SectionTitle } from "@/components/ui";

export function MissionTab({
  state,
  refresh,
  nowMs,
}: {
  state: ParticipantState;
  refresh: () => Promise<void>;
  nowMs: number;
}) {
  const [answeringQuiz, setAnsweringQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [appealingId, setAppealingId] = useState<string | null>(null);
  const [missionMsg, setMissionMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleQuizAnswer = async (idx: number) => {
    if (!state.generalQuiz) return;
    setAnsweringQuiz(true);
    setErr(null);
    setQuizResult(null);
    try {
      const res = await api<{ correct: boolean; expired: boolean; correctAnswer: string }>(
        "/api/me/quiz/answer",
        { quizId: state.generalQuiz.id, chosenIndex: idx },
      );
      setQuizResult(
        res.correct
          ? "🎉 정답! 홈 탭에서 일반 보상(아이템 뽑기 vs 힌트 1장)을 선택하세요!"
          : res.expired
            ? "⏰ 시간이 초과되었어요."
            : `❌ 아쉽지만 오답! 정답은 「${res.correctAnswer}」입니다.`,
      );
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "답변 제출에 실패했어요.");
    } finally {
      setAnsweringQuiz(false);
    }
  };

  const handlePhotoUpload = async (missionId: string, file: File) => {
    setSubmittingId(missionId);
    setErr(null);
    setMissionMsg(null);
    try {
      const photoPath = await uploadMissionPhoto(file);
      const res = await api<{ pass: boolean; reason: string; comment: string }>(
        "/api/me/photo-mission/submit",
        { missionId, photoPath },
      );
      setMissionMsg(
        res.pass
          ? `🎉 AI 자동 통과! "${res.comment}" (홈 탭에서 특수 보상을 선택하세요!)`
          : `❌ AI 반려: ${res.reason}`,
      );
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError || e instanceof Error ? e.message : "사진 제출에 실패했어요.");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleAppeal = async (missionId: string) => {
    setAppealingId(missionId);
    setErr(null);
    try {
      await api("/api/me/photo-mission/appeal", { missionId });
      setMissionMsg("관리자에게 이의제기가 접수되었어요.");
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiRequestError ? e.message : "이의제기에 실패했어요.");
    } finally {
      setAppealingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {state.session.isBreakTime && (
        <div className="rounded-2xl border border-brand/40 bg-brand/10 px-4 py-3 text-xs font-bold text-brand">
          📸 지금은 쉬는시간(자유시간)! 일반 퀴즈가 잠시 멈추고 사진 미션이 집중 오픈됩니다!
        </div>
      )}

      {quizResult && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs font-semibold text-accent">
          {quizResult}
        </div>
      )}
      {missionMsg && (
        <div className="rounded-xl border border-brand/40 bg-brand/10 px-3.5 py-2.5 text-xs font-semibold text-brand">
          {missionMsg}
        </div>
      )}
      <ErrorText message={err} />

      {/* 일반 미션 (상식·성경 OX / 객관식) */}
      <Card>
        <SectionTitle
          right={
            <Badge tone={state.generalQuiz ? "brand" : "neutral"}>
              {state.session.isBreakTime ? "쉬는시간 휴식" : state.generalQuiz ? "출제됨" : "대기 중"}
            </Badge>
          }
        >
          ⚡ 일반 미션 (상식 · 성경 퀴즈)
        </SectionTitle>
        {state.generalQuiz ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-ink-soft">
              <span>{state.generalQuiz.category === "BIBLE" ? "📖 성경 지식" : "💡 일반 상식"}</span>
              <span>
                남은 시간: {Math.max(0, Math.ceil((Date.parse(state.generalQuiz.expiresAt) - nowMs) / 1000))}초
              </span>
            </div>
            <p className="text-sm font-bold text-ink">{state.generalQuiz.question}</p>
            <div className="grid grid-cols-2 gap-2">
              {state.generalQuiz.options.map((opt, idx) => (
                <Button
                  key={opt}
                  variant="secondary"
                  loading={answeringQuiz}
                  onClick={() => handleQuizAnswer(idx)}
                  className="text-xs"
                >
                  {opt}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink-soft">
            {state.session.isBreakTime
              ? "쉬는시간 동안은 사진 미션에 집중해 주세요!"
              : "잠시 후 새로운 상식·성경 퀴즈가 도착해요. 정답 시 일반 아이템(N95/R5) 또는 힌트 1장 선택!"}
          </p>
        )}
      </Card>

      {/* 특수 미션 (사진 16종 풀 AI Vision 자동 판정) */}
      <Card>
        <SectionTitle right={<Badge>{state.photoMissions.length}개</Badge>}>
          📸 특수 사진 미션 (AI 자동 판정 · 앨범 기록)
        </SectionTitle>
        {state.photoMissions.length === 0 ? (
          <p className="text-xs text-ink-soft">아직 오픈된 사진 미션이 없어요. 쉬는시간에 집중적으로 열립니다!</p>
        ) : (
          <div className="space-y-3">
            {state.photoMissions.map((m) => {
              const leftMin = Math.max(0, Math.ceil((Date.parse(m.myDeadlineAt) - nowMs) / 60_000));
              const isBusy = submittingId === m.id;
              return (
                <div key={m.id} className="rounded-xl border border-line bg-surface-2 p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-ink">{m.title}</span>
                    <Badge
                      tone={
                        m.status === "PASSED"
                          ? "accent"
                          : m.status === "REJECTED"
                            ? "danger"
                            : m.status === "APPEALED"
                              ? "warn"
                              : "brand"
                      }
                    >
                      {m.status === "PASSED"
                        ? "통과"
                        : m.status === "REJECTED"
                          ? "반려"
                          : m.status === "APPEALED"
                            ? "이의제기 중"
                            : `진행 중 (${leftMin}분)`}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-soft">{m.description}</p>
                  {m.graceSec > 0 && (
                    <p className="mt-1 text-[11px] text-accent">자리비움 유예 +{Math.round(m.graceSec / 60)}분 적용</p>
                  )}

                  {m.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={m.photoUrl}
                      alt={m.title}
                      loading="lazy"
                      className="mt-2 max-h-48 w-full rounded-xl object-cover"
                    />
                  )}
                  {m.aiComment && <p className="mt-2 text-xs font-medium text-accent">🤖 “{m.aiComment}”</p>}
                  {m.status === "REJECTED" && m.aiReason && (
                    <p className="mt-1 text-xs text-danger">사유: {m.aiReason}</p>
                  )}

                  {m.isActive && (
                    <div className="mt-2.5 flex gap-2">
                      <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl bg-brand px-3 text-xs font-semibold text-brand-ink">
                        {isBusy ? "AI 자동 판정 중…" : m.status === "REJECTED" ? "다시 찍어 제출" : "📷 사진 찍어 제출"}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          disabled={isBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handlePhotoUpload(m.id, f);
                          }}
                          className="hidden"
                        />
                      </label>
                      {m.status === "REJECTED" && (
                        <Button
                          variant="secondary"
                          loading={appealingId === m.id}
                          onClick={() => handleAppeal(m.id)}
                          className="text-xs"
                        >
                          이의제기
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
