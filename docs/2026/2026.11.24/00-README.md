# 인수인계 문서 — 대현목장 시크릿 마니또 (`doc_manito_game`)

> 모바일 우선 파티 게임 웹앱 · **Next.js 16 + Supabase + Vercel**
> 작성 2026-12-02 · 기준 커밋 `d4bd0aa` 이후 · 폴더명은 요청에 따라 `2026.11.24`
> 대상: 이 프로젝트를 이어받아 **컨셉을 바꿔 계속 개발할 다른 AI 도구/개발자**

이 폴더가 **최신 기준 문서**입니다. `docs/2026/2026.09.29/`, `docs/2026/2026.10.03/` 는 당시 작업 기록(에이전트 지시서·보고서)이라 일부 낡았어요. 충돌하면 이 폴더와 **코드**를 믿으세요.

---

## ⚠️ 먼저 읽을 4가지

1. **저장소가 PUBLIC 인데 실제 참가자 6명의 개인 TMI가 올라가 있어요.**
   `src/data/tmi-notion.json`, `docs/2026/2026.10.03/tmi-cleaned.md` (git 이력 포함). 이 폴더의 문서에는 그 내용을 옮기지 않았어요.
   → 조치 옵션은 [06 문서 §3 P0-1](06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순) 참고. **컨셉을 바꾸기 전에 먼저 결정**하세요.
2. **`scripts/smoke.mjs` 는 대상 서버의 게임 데이터를 RESET 합니다.** 로컬의 `.env.local` 은 **클라우드 Supabase**를 가리킬 수 있어요. 스모크 테스트는 반드시 *로컬 Supabase 전용 복사본*에서만 실행하세요 → [05 문서 §4](05-ops-deploy-and-testing.md#4-테스트).
3. **이 Next.js(16.3.x)는 학습 데이터와 다릅니다.** `AGENTS.md` 지시대로 코드 작성 전에 `node_modules/next/dist/docs/` 의 해당 가이드를 읽으세요.
4. **클라우드 DB의 마이그레이션 적용 상태는 확인되지 않았어요.** 마지막으로 안내한 건 `20261003000006` 까지이고, 10/3 파티가 잘 끝났다고 했으니 적용됐을 가능성이 높지만 검증은 못 했습니다. [05 문서 §3](05-ops-deploy-and-testing.md#3-클라우드-supabase-준비) 의 확인 SQL로 점검하세요.

---

## 읽는 순서

| 파일 | 내용 | 언제 읽나 |
|---|---|---|
| [01-product-and-rules.md](01-product-and-rules.md) | 제품 개요, 화면, **구현된 규칙과 수치**, 기획서 대비 변경점 | 가장 먼저 |
| [02-architecture.md](02-architecture.md) | 구조, 보안 모델, 실시간, **lazy 스케줄러**, 코드 지도, 기능 추가 레시피 | 코드를 건드리기 전 |
| [03-data-model.md](03-data-model.md) | 테이블·컬럼 의미, 마이그레이션 순서, RLS, Storage | DB를 바꾸기 전 |
| [04-api-reference.md](04-api-reference.md) | 전체 엔드포인트(인증·입력·오류) | API를 쓰거나 바꿀 때 |
| [05-ops-deploy-and-testing.md](05-ops-deploy-and-testing.md) | 환경변수, 배포, 로컬 개발, 테스트, 당일 운영, 문제 해결 | 실행·배포할 때 |
| [06-history-decisions-and-issues.md](06-history-decisions-and-issues.md) | 작업 이력, 설계 결정(ADR), **알려진 문제·미검증 항목** | 왜 이렇게 됐는지 궁금할 때 |
| [07-concept-change-guide.md](07-concept-change-guide.md) | **컨셉 변경 시 무엇을 유지/수정/제거할지**, 진행 순서, 확인할 질문 | 컨셉 작업 시작 시 |

---

## 현재 상태 (2026-12-02 확인)

| 항목 | 상태 |
|---|---|
| 기능 | 계획한 기능 **전부 구현·배포됨** (아래 목록). 마지막 기능 커밋 `d4bd0aa` (10/4) |
| 운영 이력 | 2026-10-03 실제 파티에서 사용. 사용자가 "잘 마쳤다"고 보고 (상세 장애 기록은 없음) |
| `tsc --noEmit` / `eslint src` | ✅ 오류 0 |
| 단위 테스트 (`vitest`) | ✅ 33개 통과 (`src/lib/game/game.test.ts`, 순수 함수만) |
| 통합 스모크 (`scripts/smoke.mjs`) | ✅ 18개 시나리오 통과 — **마이그레이션 10개로 처음부터 재구성한 로컬 DB**, 가짜 Gemini, `DB_URL=1 SMOKE_AI=1` |
| `supabase/schema.sql` | ✅ 이미 마이그레이션된 DB에 재실행해도 오류 없고 결과 스키마 동일 (확인함) |
| **미검증** | 실제 Gemini API 호출(목 서버로만 검증) · 클라우드 DB 마이그레이션 상태 · 다수 실기기 부하 · 컴포넌트/브라우저 자동 테스트(없음, 수동 스크린샷 확인만) |

**구현된 기능**: 이름+PIN 입장 · 키워드 3개 + [준비] · 호스트 시작(≥4명) · 단일 순환 매칭 · 셔플 공개 연출 · **두 관계(내가 섬기는 친구 / 나를 섬기는 비밀 마니또)** · 미션 8슬롯 랜덤 자동 오픈 + 사진 인증 + 승인/반려 · 힌트 포인트로 비밀 마니또 힌트 5단계 해금 · 조커 퀴즈 · 수시 TMI 퀴즈(빈칸/누구 TMI) · 질문 우편함 · AI 스무고개(Gemini) · 자리비움(미션 마감 유예) · 거짓·진실 타이머와 종료 5분 후 순번 공개 · 시크릿 히틀러 진영 배팅/히든 퀘스트/한국어 룰북 · 최종 추리 · 엔딩 순환 고리 애니메이션 · 내 정보 모달 · 호스트 콘솔 · 테스트 모드(봇) · 관리자 비밀번호 DB 관리.

---

## 5분 시작 (로컬)

```bash
npm install
# Docker(OrbStack 등) 필요. 마이그레이션 10개가 자동 적용됨
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta
npx supabase status -o env        # API_URL / PUBLISHABLE_KEY / SECRET_KEY 출력
cp .env.example .env.local        # 위 값으로 채우기 (05 문서 §2) — 로컬 값만 넣을 것
npm run dev                       # http://localhost:3000  (참가자 /, 호스트 /admin)
npm run typecheck && npm run lint && npm test
```

처음 `/admin` 에 들어가면 **관리자 비밀번호 만들기** 화면이 나옵니다(DB에 저장). 테스트 모드로 혼자 돌려보려면 호스트 콘솔 맨 아래 **🧪 테스트 도구**에서 봇을 추가하세요.

---

## 한눈에 보는 위치

```
src/app/           페이지 4개 (/ 입장, /play 참가자, /admin 호스트, /rules 룰북) + api/ (라우트 39개)
src/lib/server/    서버 도메인 로직 (admin, player, quiz, mail, ask, away, auth, repo, views …)
src/lib/game/      순수 함수 (매칭 사이클, 초성, TMI 파서/퀴즈 생성, 자리비움 마감, 유출 필터) + 테스트
src/lib/types.ts   서버↔클라이언트 계약 (ParticipantState / AdminState) — 타입의 단일 진실
src/lib/config.ts  게임 수치·문구·풀을 한곳에 (조정 시 가장 먼저 볼 파일)
src/components/    play/ (참가자 UI), admin/ (호스트 UI), ui/ (공용 프리미티브)
supabase/          schema.sql (누적본, 재실행 안전) + migrations/ (10개)
scripts/           smoke.mjs (통합 테스트, ⚠️RESET), mock-gemini.mjs (가짜 Gemini)
docs/2026/         기록 (이 폴더가 최신)
```
