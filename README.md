# 대현목장 시크릿 마니또 🎁

모바일 우선 파티 게임 웹앱 (**Next.js 16 · Supabase · Vercel**). 2026-10-03 마니또 파티에서 사용했다.

> 📚 **이어서 작업하려면 [`docs/2026/2026.11.24/`](docs/2026/2026.11.24/00-README.md) 의 인수인계 문서부터 읽으세요.**
> 현재 상태, 구현된 규칙, 아키텍처, API, 운영·테스트 절차, 알려진 문제, 컨셉 변경 가이드가 정리돼 있습니다.

## 주요 기능

이름+PIN 입장 · 키워드 3개와 [준비] · 단일 순환 마니또 매칭과 셔플 공개 연출 ·
**내가 섬기는 친구 / 나를 섬기는 비밀 마니또** 두 관계 · 미션 랜덤 자동 오픈 + 사진 인증 ·
힌트 포인트로 비밀 마니또 힌트 해금 · 수시 TMI 퀴즈 · 질문 우편함 · AI 스무고개(Gemini) ·
자리비움(미션 마감 유예) · 거짓·진실 게임 · 시크릿 히틀러 배팅과 한국어 룰북 · 최종 추리와 엔딩 · 호스트 콘솔 · 테스트 모드(봇)

- 참가자: `/` → `/play` · 호스트: `/admin` · 룰북: `/rules`

## 배포 (Vercel + Supabase)

1. **Supabase** 프로젝트 생성 → SQL Editor 에 [`supabase/schema.sql`](supabase/schema.sql) **전체** 실행 (재실행 안전).
2. Project Settings → API Keys 에서 URL / **Publishable key**(`sb_publishable_…`) / **Secret key**(`sb_secret_…`) 확인.
3. **Vercel** 에 저장소 import → Environment Variables:

   | 변수 | 필수 | 비고 |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | ✅ | |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | 레거시 `…_ANON_KEY` 도 인식 |
   | `SUPABASE_SECRET_KEY` | ✅ | 서버 전용. `NEXT_PUBLIC_` 금지. 레거시 `SUPABASE_SERVICE_ROLE_KEY` 도 인식 |
   | `GEMINI_API_KEY` | 선택 | 없으면 AI 스무고개만 꺼짐 |

   관리자 비밀번호와 쿠키 서명 키는 **DB 에 저장**되므로 환경변수가 필요 없습니다. 변수를 바꾸면 **재배포**해야 적용돼요.
4. 배포 후 **바로 `/admin` 에 접속해 관리자 비밀번호를 만드세요** (설정 전엔 먼저 접속한 사람이 가져갑니다).

자세한 환경변수·클라우드 DB 확인 SQL·문제 해결은 [`05-ops-deploy-and-testing.md`](docs/2026/2026.11.24/05-ops-deploy-and-testing.md).

## 로컬 개발

```bash
npm install
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta   # Docker 필요, 마이그레이션 자동 적용
npx supabase status -o env      # API_URL / PUBLISHABLE_KEY / SECRET_KEY → .env.local 에 (.env.example 참고)
npm run dev                     # http://localhost:3000
```

```bash
npm test             # 단위 테스트 (순수 함수)
npm run typecheck
npm run lint
```

통합 스모크(`scripts/smoke.mjs`)는 **게임 데이터를 RESET 합니다.** `.env.local` 이 클라우드를 가리킬 수 있으니 반드시
[로컬 전용 복사본 절차](docs/2026/2026.11.24/05-ops-deploy-and-testing.md#43-안전한-실행-절차-2026-12-02-에-이-순서로-통과-확인)로만 실행하세요.

> 이 프로젝트의 Next.js 는 학습 데이터와 다릅니다. 코드를 쓰기 전에 [`AGENTS.md`](AGENTS.md) 지시대로 `node_modules/next/dist/docs/` 를 확인하세요.

## 보안 모델 (요약)

- 모든 테이블 **RLS ON · 정책 없음** → 브라우저 키로는 매칭/키워드를 읽을 수 없습니다.
- 데이터는 서버 Route Handler 가 **secret key** 로만 접근하고, 참가자별로 필요한 정보만 가공해 응답합니다.
- `game_sessions` 만 읽기 허용(비밀 없음) → Realtime 변경 신호로 사용합니다.
- 사진은 비공개 버킷 + 서명 URL, AI 에는 이름·ID·TMI 를 보내지 않습니다.

⚠️ 이 저장소에 참가자 개인 정보(TMI)가 포함돼 있어 공개 여부 점검이 필요합니다 → [`06 문서`](docs/2026/2026.11.24/06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순).
