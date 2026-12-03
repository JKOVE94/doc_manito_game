"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiRequestError } from "@/lib/client/api";
import { Button, Card, ErrorText, Input } from "@/components/ui";
import type { ParticipantState } from "@/lib/types";

export default function EntryPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    let active = true;
    api<ParticipantState>("/api/me/state")
      .then(() => {
        if (active) router.replace("/play");
      })
      .catch(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("이름을 입력해주세요.");
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMsg("PIN 번호는 4자리 숫자여야 합니다.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      await api("/api/auth/join", { name: trimmedName, pin });
      router.push("/play");
    } catch (err) {
      setErrorMsg(err instanceof ApiRequestError ? err.message : "입장에 실패했습니다. 네트워크 상태를 확인해주세요.");
    } finally {
      setLoading(false);
    }
  };

  if (checkingAuth) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-ink-soft">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />
          <p className="text-sm font-medium">로그인 확인 중…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">
            🎭 시크릿 마니또 × 꼬리잡기
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">사랑은 알아볼 때 완성된다</h1>
          <p className="mt-1.5 text-sm text-ink-soft">이름과 4자리 PIN으로 바로 입장하세요</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-semibold text-ink">
                이름
              </label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="실명 또는 닉네임 (예: 홍길동)"
                maxLength={20}
                autoComplete="name"
              />
            </div>

            <div>
              <label htmlFor="pin" className="mb-1.5 block text-sm font-semibold text-ink">
                비밀번호 (숫자 4자리)
              </label>
              <Input
                id="pin"
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="0000"
                autoComplete="current-password"
              />
              <p className="mt-1 text-xs text-ink-soft">재접속 시 같은 이름+PIN을 입력하면 이어서 할 수 있어요.</p>
            </div>

            <ErrorText message={errorMsg} />

            <Button type="submit" loading={loading} className="w-full">
              입장하기
            </Button>
          </form>
        </Card>

        <div className="mt-5 text-center">
          <Link href="/admin" className="text-xs font-medium text-ink-soft underline-offset-4 hover:underline">
            관리자 콘솔 →
          </Link>
        </div>
      </div>
    </main>
  );
}
