# 02. 아키텍처

## 1. 스택

| 영역 | 선택 | 비고 |
|---|---|---|
| 프레임워크 | **Next.js 16.3 (App Router, Turbopack)**, React 19.2 | ⚠️ 학습 데이터와 다름. `AGENTS.md` → `node_modules/next/dist/docs/` 먼저 |
| 스타일 | Tailwind CSS v4 (`@theme inline` 토큰), 폰트 Pretendard(CDN) | 라이트/다크는 `prefers-color-scheme` 토큰으로 자동 |
| DB/Realtime/Storage | Supabase (Postgres, Realtime, Storage) | `@supabase/supabase-js` 2.117 |
| 호스팅 | Vercel (GitHub `main` 푸시 시 배포) | 서버리스 Route Handler |
| AI | Google Gemini `generateContent` REST (직접 fetch) | SDK 미사용 |
| 테스트 | Vitest(순수 함수) + `scripts/smoke.mjs`(통합) | 컴포넌트/E2E 브라우저 테스트 없음 |
| 외부 라이브러리 | 최소화. UI는 React + Tailwind 만 | `server-only`, `vitest` 외 런타임 의존 없음 |

## 2. 전체 구조와 데이터 흐름

```
┌────────── 브라우저 (참가자/호스트) ──────────┐
│  fetch(JSON, httpOnly 쿠키)   Realtime 구독    │
└────────┬─────────────────────────┬────────────┘
         │                         │ game_sessions UPDATE 신호만 (publishable key, RLS select 허용)
         ▼                         │
 Next.js Route Handler  ───────────┘ 신호 수신 → /api/*/state 재조회
 (src/app/api/**, handle() 래퍼)
   ├─ requireParticipantId / requireAdmin  (서명 쿠키)
   ├─ 서비스 (src/lib/server/*)  ── secret key 로 Supabase 접근 ──▶ Postgres (RLS ON, 정책 없음)
   └─ 뷰 빌더 (views.ts)  ── 사람별로 가공한 ParticipantState / AdminState 만 응답
```

- **클라이언트는 테이블을 직접 읽지 않는다.** 비밀(매칭·키워드)이 클라이언트 쿼리로 새는 것을 원천 차단하기 위해 모든 테이블 RLS ON + 정책 없음. 예외는 `game_sessions` 한 곳(비밀 없음)으로, **Realtime "변경 신호" 용도**.
- 모든 변경은 서버가 처리하고 끝에 `bump(sessionId)` → `bump_revision` RPC(`security definer`, service_role 전용) 가 `game_sessions.revision` 을 +1 → 구독 중인 모든 클라이언트가 자기 상태를 다시 가져온다.
- **폴링 보강**: 클라이언트 훅 `useLiveState`(`src/lib/client/useLiveState.ts`)는 Realtime 신호 + **5초 폴링** + 탭이 다시 보일 때(`visibilitychange`) 재조회. 신호가 누락돼도 5초 내 자가 복구.
- **서버 시각 보정**: 응답의 `serverNow` 로 `clockOffsetMs` 계산 → 타이머는 `endsAt` 기준으로 클라이언트에서 카운트다운(기기 시계 오차 무관).
- 뷰 모델 패턴: UI 는 `src/lib/types.ts` 의 `ParticipantState` / `AdminState` 만 믿는다. **타입의 단일 진실**이므로 필드를 바꾸면 서버(`views.ts`)와 UI 를 같이 고친다.

## 3. 코드 지도

```
src/lib/
  config.ts        게임 수치·기본 문구·풀 (조정은 여기서)
  types.ts         서버↔클라이언트 계약
  client/          api.ts(fetch 래퍼, ApiRequestError), useLiveState.ts, upload.ts(사진 리사이즈+직접 업로드), supabase-browser.ts
  game/            순수 함수 + game.test.ts
                   cycle(단일 순환), alias(별명), choseong(초성/힌트), quiz(조커 보기), tmi(파서·부분일치·퀴즈 생성),
                   away(개인 마감), leak(AI 유출 필터)
  server/          ⚠️ 전부 `import "server-only"`
    supabase.ts    service 클라이언트 + must()/mustOne() 헬퍼
    http.ts        HttpError, handle() 래퍼, 입력 검증기(str/int/oneOf)
    env.ts         환경변수 접근자 (누락 시 ConfigError — 변수 이름만 노출)
    settings.ts    app_settings (관리자 해시, 세션 서명 키)
    auth.ts        PIN/비밀번호 해시(scrypt), 서명 쿠키, 관리자 로그인/설정/변경
    repo.ts        행 타입, 조회 헬퍼, getSession()(lazy 스케줄러 포함), 규칙(해금 계산)
    views.ts       buildParticipantState / buildAdminState
    admin.ts       호스트 액션 (시작·단계·리셋·타이머·미션·검토·배팅)
    player.ts      참가자 액션 (입장·키워드·준비·미션·조커·배팅·추리)
    quiz.ts mail.ts ask.ts gemini.ts away.ts tmi.ts storage.ts testmode.ts
src/app/api/**     얇은 라우트: 인증 → 입력 검증 → 서비스 호출 (로직 없음)
src/components/    play/ admin/ ui/  + RevealCountdown.tsx
```

**규약**
- 라우트는 `handle(async (req) => …)` 로 감싼다. `HttpError` → `{error}` + 상태코드, `ConfigError` → 500(변수 이름 포함 메시지), 그 외 → 500 일반 메시지.
- DB 호출은 `must()`(error 시 throw) / `mustOne()`(`.single()` 결과 non-null 보장) 로 감싼다. ※ 이 supabase-js 버전에서 `.single()` 의 `data` 가 nullable 로 타입돼 캐스팅 대신 `mustOne` 을 둠.
- 서버 오류 문구는 **사용자에게 그대로 보여도 되는 한국어**로 작성(클라이언트가 `ErrorText` 로 그대로 표시). 문구는 코드에 인라인(i18n 계층 없음).
- UI 규칙: 터치 타깃 ≥ 44px, 360px 폭 가로 스크롤 없음, `alert/confirm` 금지(인라인 2단계 확인), 모든 액션은 `loading` + `ErrorText` + 성공 시 `await refresh()`.

## 4. Lazy 스케줄러 (크론 없음)

시간 기반 동작은 **서버 크론이 아니라 "요청이 들어올 때 지났는지 확인"** 하는 방식이다. 모든 참가자/호스트 화면이 5초마다 상태 API를 부르므로 사실상 5초 해상도.

| 동작 | 실행 위치 | 조건 | 동시 요청 보호 |
|---|---|---|---|
| 거짓·진실 타이머 만료 → `ENDED` + 5분 뒤 공개 예약 | `repo.ts getSession()` | `RUNNING` 이고 `tl_ends_at` 경과 | `.eq(tl_status,'RUNNING').eq(tl_ends_at,<읽은 값>)` 조건부 update |
| 순번 자동 공개 | `getSession()` → `autoReveal` | `ENDED` · 미공개 · `tl_reveal_at` 경과 | `.eq(tl_revealed,false)` |
| 미션 자동 오픈 | `getSession()` → `autoOpenMission` | `ACTIVE` · `mission_auto` · `next_mission_at` 경과 | `.eq(next_mission_at,<읽은 값>)` 로 선점 후 `opened_at is null` 인 슬롯만 오픈 → **동시 4요청에도 슬롯 1개** (스모크로 검증) |
| 수시 퀴즈 출제/만료 | `quiz.ts ensureQuiz()` (`buildParticipantState` 안) | `next_quiz_at` 경과 · 대기 퀴즈 없음 · 자리비움 아님 | `tmi_quizzes_one_pending` 부분 unique 인덱스 (23505 무시) |

⚠️ 결과적으로 **`GET /api/me/state` 가 쓰기를 동반**한다(스케줄러). 아무도 앱을 열고 있지 않으면 시간이 지나도 아무 일도 안 일어나고, 누군가 열 때 **한 번에 1개씩** 처리된다(밀린 미션이 한꺼번에 열리지 않음).

테스트에서는 예약 컬럼(`next_mission_at`, `tl_reveal_at`, `tl_ends_at`)을 DB에서 직접 과거로 당겨 시간 경과를 흉내낸다(`DB_URL=1`).

**다른 원자적 선점 지점**: 게임 시작(`READY→ACTIVE`), 조커 사용(`hint_used=false` 조건), 조커/퀴즈 답(`answered_at is null` 조건), 우편 답장(`answer is null` 조건). 그 외는 unique 제약에 의존.

## 5. 인증과 비밀

| 대상 | 방식 |
|---|---|
| 참가자 | 이름 + PIN 4자리 → `participants.pin_hash`(scrypt+salt). 쿠키 `mp_session` = `p:<id>.<HMAC>` (httpOnly, 7일). 5회 실패 시 5분 잠금 |
| 호스트 | 비밀번호는 **DB**(`app_settings.admin_password_hash`, scrypt). 쿠키 `mp_admin` = `admin:<만료>:<자격버전>.<HMAC>` (24시간). **자격 버전**(해시의 일부)이 쿠키에 들어가 **비밀번호를 바꾸면 다른 기기의 관리자 세션이 즉시 무효화**됨 |
| 최초 설정 | DB에도 환경변수에도 비밀번호가 없으면 `/admin` 이 "비밀번호 만들기" 화면 → 설정 후엔 다시 못 함(409). ⚠️ 설정 전엔 **먼저 접속한 사람이 가져감** |
| fallback | `ADMIN_PASSWORD` 환경변수는 DB에 값이 없을 때만 사용 |
| 쿠키 서명 키 | `SESSION_SECRET` 환경변수가 있으면 사용, 없으면 `app_settings.session_secret` 에 **자동 생성**(서버 인스턴스 메모리 캐시) |
| 키 위치 | 실제 키는 Vercel 환경변수와 로컬 `.env.local`(gitignore)에만. 저장소 이력에서 비밀 패턴 스캔 결과 없음(확인함) |
| Supabase 키 | 신규 형식 `sb_publishable_…`(브라우저) / `sb_secret_…`(서버). 레거시 anon/service_role 이름도 인식(`env.ts`) |

## 6. AI (Gemini)

- `src/lib/server/gemini.ts`: `POST {GEMINI_BASE_URL}/v1beta/models/{model}:generateContent`, 헤더 `x-goog-api-key`. `systemInstruction` + `responseMimeType: application/json` + `responseSchema`(verdict enum, answer) + `thinkingConfig.thinkingLevel: "low"`. 타임아웃 20초. 모델 기본값 `gemini-3.8-flash`(`GEMINI_MODEL` 로 변경).
- 오류 매핑: 키 없음 503, 네트워크/상태 오류 502(429 는 "요청이 많아요"), JSON 파싱 실패 502.
- 프롬프트 설계(`ask.ts`): 규칙 우회 시도는 `UNKNOWN`+거절, 잠긴 키워드는 단어·초성·첫 글자·동의어까지 금지. **이름/ID/TMI 는 아예 보내지 않아** 프롬프트 인젝션으로도 이름이 새지 않음. 서버가 2차로 `leaksLockedKeyword` 검사.
- ⚠️ **실제 Gemini API 로는 이 저장소에서 한 번도 호출 검증하지 못했다.** 연동은 2026-10-03 당시 공식 문서 기준이고, 테스트는 `scripts/mock-gemini.mjs` 로만 했다. 모델 id·`thinkingConfig` 필드는 실제 키로 재확인할 것.

## 7. 사진 (Supabase Storage)

1. 클라이언트가 `uploadMissionPhoto(file)`: 긴 변 1600px JPEG 로 축소(디코딩 불가 시 원본) → `POST /api/me/mission/upload-url` 로 **1회용 서명 업로드 토큰** 수령 → Supabase Storage 로 **직접 업로드**(서버리스 본문 크기 제한 회피).
2. 경로 규칙 `{sessionId}/{participantId}/{uuid}.{ext}`. 제출 시 서버가 `photoPath` 가 **본인 접두사로 시작하는지** 검증.
3. 버킷 `mission-photos` 는 **비공개**(10MB, `image/*`). 조회는 서버가 만든 1시간 서명 URL. 공개 키로는 직접 다운로드 불가(스모크로 검증).
4. ⚠️ 삭제 로직이 없다(RESET 해도 파일 잔존).

## 8. 기능 추가 레시피 (이 프로젝트에서 반복한 순서)

1. **마이그레이션** `supabase/migrations/<타임스탬프>_이름.sql` 작성 (재실행 안전하게: `if not exists`, `drop constraint if exists`) → 로컬 적용 → **`supabase/schema.sql` 끝에도 같은 내용을 붙임**(누적본 유지).
2. **계약**: `src/lib/types.ts` 에 뷰 타입 추가/수정.
3. **서비스**: `src/lib/server/*.ts` 에 로직(상태 확인 → 조건부 update 로 원자화 → `bump()`).
4. **라우트**: `src/app/api/.../route.ts` (인증 + 입력 검증 + 서비스 호출).
5. **뷰**: `views.ts` 의 `buildParticipantState`/`buildAdminState` 에 노출.
6. **UI**: `src/components/play|admin` (+ `config.ts` 의 수치).
7. **테스트**: 순수 로직은 `game.test.ts`, 흐름은 `scripts/smoke.mjs` 에 시나리오 추가. 시간 의존이면 DB 예약 컬럼을 당겨 검증.
8. **문서**: 이 폴더의 해당 파일 갱신.

## 9. 알아두면 시간 아끼는 함정

- **Next 16**: `LayoutProps<"/">` 같은 전역 타입은 `next typegen`(또는 dev/build)이 생성한다. `cookies()` 는 async. 파일 규약 변화는 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/` 참고.
- **Turbopack 은 프로젝트 밖을 가리키는 `node_modules` 심볼릭 링크를 거부**한다("points out of the filesystem root"). 복사본 테스트 시 링크 대신 복사(`cp -Rc`, macOS APFS 클론).
- `next dev` 는 같은 디렉터리에서 **중복 실행을 거부**한다("Another next dev server is already running"). 포트를 바꿔도 마찬가지 → 복사본 디렉터리에서 실행.
- React 19 lint(`react-hooks/set-state-in-effect`): effect 본문에서 동기 `setState` 금지 → `setTimeout(fn, 0)` 으로 미루거나 상태 설계를 바꿈(코드 곳곳에 그 패턴).
- 5초 폴링으로 부모가 재렌더돼도 **애니메이션이 재시작되지 않도록** 마운트 시점 값 고정(`ShuffleReveal` 의 `pool`).
- `zsh` 에서 `$VAR` 로 `-H "A: b"` 같은 다중 인자를 넘기면 분리되지 않는다(스크립트에 쓰는 curl 헤더는 직접 따옴표로).
