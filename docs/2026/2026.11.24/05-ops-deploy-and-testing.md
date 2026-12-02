# 05. 운영·배포·테스트

## 1. 환경 한눈에

| 환경 | 위치 | 비고 |
|---|---|---|
| 코드 | GitHub `JKOVE94/doc_manito_game` (⚠️ **PUBLIC**), 브랜치 `main` | `main` 푸시 → Vercel 자동 배포 |
| 호스팅 | Vercel (팀 `jkove-s-projects`) | 배포마다 고유 URL이 생김. 프로덕션 도메인은 Vercel 대시보드에서 확인 |
| DB | Supabase 클라우드 프로젝트 `dojiccsplcmivwntcjyb` (URL 은 대시보드 Project Settings) | 마이그레이션 적용 상태 **미확인** → §3 |
| AI | Google AI Studio 키 → `GEMINI_API_KEY` | 실제 호출 검증 **미완** |
| 로컬 | Docker(OrbStack) + `supabase start` | `.env.local` 은 gitignore. 개발자의 `.env.local` 은 **클라우드**를 가리킬 수 있음 |

## 2. 환경변수

`.env.example` 이 템플릿. **값은 절대 커밋하지 않는다**(`.env*` 는 gitignore, `.env.example` 만 예외이며 값 비워둠).

| 변수 | 필수 | 설명 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Project URL. 브라우저에 공개되는 값 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | `sb_publishable_…`. Realtime 신호·사진 업로드에 사용. (레거시 이름 `NEXT_PUBLIC_SUPABASE_ANON_KEY` 도 인식) |
| `SUPABASE_SECRET_KEY` | ✅ | `sb_secret_…`. **서버 전용, `NEXT_PUBLIC_` 금지.** (레거시 `SUPABASE_SERVICE_ROLE_KEY` 도 인식) |
| `GEMINI_API_KEY` | 선택 | 없으면 AI 스무고개만 꺼짐(503) |
| `GEMINI_MODEL` | 선택 | 기본 `gemini-3.8-flash` |
| `GEMINI_BASE_URL` | 테스트용 | 가짜 Gemini 서버 주소 지정 시에만 |
| `ADMIN_PASSWORD` | 선택 | **DB에 관리자 비밀번호가 없을 때만 쓰이는 fallback.** 보통 불필요 |
| `SESSION_SECRET` | 선택 | 쿠키 서명 키(16자 이상). 없으면 DB에 자동 생성 |
| `SUPABASE_URL` | 선택 | `NEXT_PUBLIC_SUPABASE_URL` 대체 |

- 값 앞뒤 공백·따옴표는 `env.ts` 가 자동 제거. 누락 시 응답 메시지에 **어떤 변수가 없는지** 나온다.
- Vercel: `NEXT_PUBLIC_*` 는 **빌드 시 코드에 박힌다** → 추가/변경 후 반드시 **Redeploy**. Config/Secret(Sensitive) 구분은 — 브라우저에 노출되는 값(URL, publishable, MODEL)은 Config, 서버 비밀(secret key, GEMINI 키)은 Secret. Sensitive 는 Development 환경에 지정 불가(Production+Preview 만).

## 3. 클라우드 Supabase 준비

**새 프로젝트일 때**: SQL Editor 에 [`supabase/schema.sql`](../../../supabase/schema.sql) **전체**를 붙여넣고 Run. (`schema.sql` 은 재실행 안전 — 이미 일부/전부 적용된 DB에서도 오류 없이 같은 결과, 2026-12-02 로컬 검증)

**기존 프로젝트의 적용 상태 확인** (SQL Editor, 모두 `true` 여야 최신):

```sql
select
  to_regclass('public.app_settings')        is not null as settings,        -- 0002_settings
  to_regclass('public.away_periods')        is not null as away,            -- 0001_away
  to_regclass('public.mails')               is not null as mails,           -- v2
  to_regclass('public.tmi_quizzes')         is not null as quizzes,         -- v2
  exists(select 1 from information_schema.columns where table_name='tmi_quizzes'    and column_name='kind')           as blank_quiz,
  exists(select 1 from information_schema.columns where table_name='game_sessions'  and column_name='mission_auto')   as mission_auto,
  exists(select 1 from information_schema.columns where table_name='participants'   and column_name='is_ready')       as ready,
  exists(select 1 from information_schema.columns where table_name='participants'   and column_name='is_bot')         as bots,
  exists(select 1 from information_schema.columns where table_name='game_sessions'  and column_name='tl_reveal_at')   as reveal_delay,
  exists(select 1 from storage.buckets where id='mission-photos')                                                     as photo_bucket;
```

하나라도 `false` 면 `schema.sql` 전체를 다시 실행하면 된다.

**키 확인**: Project Settings → API Keys 의 Publishable key / Secret keys(눈 아이콘 Reveal, 없으면 Create new secret key).

**처음 접속**: 배포 후 **바로** `/admin` 에 들어가 관리자 비밀번호를 만든다(설정 전엔 먼저 접속한 사람이 가져감).

## 4. 테스트

### 4.1 단위 테스트
`npm test` → `src/lib/game/game.test.ts` 33개. 순수 함수만(매칭 사이클·초성·퀴즈 보기·별명·TMI 파서/부분 일치/퀴즈 생성·자리비움 마감·유출 필터). DB 불필요.

### 4.2 통합 스모크 (`scripts/smoke.mjs`)

실제 HTTP 로 **게임 한 판 전체**를 돈다(18 시나리오): 관리자 비밀번호 변경·탈취 방지 · 준비 흐름 · TMI 임포트 · 미션 자동 오픈(예약·간격·동시성) · 단일 순환 검증 · 두 관계/비밀 마니또 비노출 · 수시 퀴즈 · 사진 업로드(비공개 버킷·서명 URL) · 자리비움 · 우편함 · 조커 · AI(비밀 마니또 전용·**유출 차단**) · 수동 해금 · 거짓말 순번 5분 후 공개 · 타이머/배팅 · 최종 추리/엔딩 · 테스트 봇.

| 환경변수 | 효과 |
|---|---|
| `BASE_URL` | 대상 서버(기본 `http://localhost:3000`) |
| `ADMIN_PASSWORD` | 관리자 로그인에 사용(필수) |
| `DB_URL=1` | 시간 의존 시나리오 활성화 — **로컬 컨테이너 `supabase_db_doc_manito_game` 에 `docker exec psql`** 로 예약 컬럼을 과거로 당김 |
| `SMOKE_AI=1` | AI 시나리오 활성화 — 앱 서버가 `GEMINI_BASE_URL` 로 `scripts/mock-gemini.mjs` 를 보고 있어야 함 |
| `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY` | 사진 업로드/비공개 검증 활성화 |

> ⚠️ **이 스크립트는 `RESET` 을 여러 번 호출해 대상 서버의 게임 데이터를 지운다.** 현재 **로컬/클라우드 구분 안전장치가 없다**(`BASE_URL` 이 클라우드면 그대로 지움). 반드시 아래 절차(로컬 전용 복사본)로만 실행. 가드 추가는 [06 §3](06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순) 의 TODO.

### 4.3 안전한 실행 절차 (2026-12-02 에 이 순서로 통과 확인)

`.env.local` 이 클라우드를 가리키고 `next dev` 는 한 디렉터리에서 중복 실행이 안 되므로, **로컬 Supabase 만 가리키는 복사본**을 만들어 돌린다.

```bash
# 0) 로컬 Supabase (Docker). 마이그레이션 10개가 자동 적용됨
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta
#   (깨끗한 DB 로 시작하려면: npx supabase db reset  ← 로컬 전용)

# 1) 로컬 전용 복사본 — .env.local 은 복사하지 않는다. node_modules 는 링크 말고 복사(macOS: -c = APFS 클론)
W=$(mktemp -d)
rsync -a --delete --exclude node_modules --exclude .next --exclude .git --exclude .env.local ./ $W/
cp -Rc node_modules $W/node_modules
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
printf "NEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nSUPABASE_SECRET_KEY=%s\nADMIN_PASSWORD=local-admin\n" \
  "$API_URL" "$PUBLISHABLE_KEY" "$SECRET_KEY" > $W/.env.local

# 2) 가짜 Gemini + 앱 서버(포트 3100)
node scripts/mock-gemini.mjs &                                   # 포트 3999
(cd $W && GEMINI_API_KEY=fake GEMINI_BASE_URL=http://localhost:3999 npx next dev -p 3100) &

# 3) 스모크
DB_URL=1 SMOKE_AI=1 SUPABASE_URL=$API_URL SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY \
BASE_URL=http://localhost:3100 ADMIN_PASSWORD=local-admin node scripts/smoke.mjs
# → "🎉 smoke test v2 passed"
```

- 소스를 고친 뒤에는 `rsync` 를 다시 돌려 복사본에 반영(dev 서버가 핫리로드).
- 끝나면 `kill` 로 3100/3999 서버 정리, `.env.local` 이 든 `$W` 삭제.

### 4.4 화면 확인 (수동)
컴포넌트/브라우저 자동 테스트는 없다. 개발 중에는 headless Chrome(puppeteer-core)으로 **360px 폭** 스크린샷을 찍어 가로 스크롤·레이아웃을 확인했다(스크립트는 저장소에 없음). 새 화면은 최소 360px 에서 직접 확인할 것.

### 4.5 테스트 모드(봇)로 손 테스트
호스트 콘솔 → **🧪 테스트 도구**: 봇 추가(내 계정 + 봇 3 = 4명) → 시작 → "봇 자동 행동" → 엔딩까지. **RESET 하면 봇은 자동 삭제.** 실제 파티 전에는 RESET 필수(봇이 있으면 콘솔 상단에 경고).

## 5. 당일 운영 체크리스트 (호스트)

**전날/직전**
1. `/admin` 로그인. 비밀번호를 잃어버렸다면 DB `app_settings` 에서 `admin_password_hash` 행을 삭제한다. 그러면 `ADMIN_PASSWORD` 환경변수가 **있으면 그 값으로 로그인**되고, **없으면 "비밀번호 만들기" 화면**이 나온다(이때는 먼저 접속한 사람이 설정하게 되니 삭제 직후 바로 본인이 설정할 것).
2. (필요 시) 콘솔 **TMI 데이터**에 TMI 붙여넣기/불러오기 → 각 이름이 **참가자와 연결**됐는지(노란 "연결된 참가자 없음" 배지 없는지) 확인. 참가자가 등록할 이름과 TMI 주인공 이름이 같거나 **부분 일치**해야 퀴즈에 나온다.
3. **미션 관리**에서 슬롯 8개의 제목·설명 수정(기본 문구는 `config.ts`). 클라우드의 기존 문구는 RESET 해도 유지됨.
4. 테스트 봇으로 리허설 → **RESET**(봇 삭제 확인).

**당일 흐름**

| 시점 | 호스트 | 참가자 |
|---|---|---|
| 입장 | 참가자 표의 **준비 n/m** 확인 | 이름+PIN → 키워드 3개 → [✅ 준비 완료] |
| 시작 | **마니또 셔플 & 게임 시작**(≥4명, 미준비자 있으면 이름 안내 → "그래도 시작") | 셔플 연출 → 내가 섬길 친구 공개 |
| 진행 | 미션은 **자동 오픈**(콘솔에서 카운트다운 확인, 필요 시 "다음 미션 지금 열기"/끄기). 제출을 **승인/반려**. 필요 시 "지금 전원에게 퀴즈 보내기" | 사진 인증 → 포인트 → 비밀 마니또 힌트, 수시 퀴즈, 우편함, AI 질문 |
| 자리 비움 | 참가자 표에서 **자리비움/복귀** 대신 처리 가능 | 헤더 🚶 자리비움 |
| 레크 1 | 거짓·진실 타이머 **시작** → 종료 후 5분 뒤 자동 공개(즉시 공개 버튼도) | 거짓말 순번을 거짓·진실 탭에서 선택 |
| 레크 2 | 배팅 **잠금** → 게임 후 승리 진영 **결과 발표** | 진영·승패 배팅, 히든 퀘스트 |
| 마무리 | **최종 추리 오픈** → **결과 공개** | 비밀 마니또 지목 → 엔딩 |

- 폰 와이파이가 불안해도 **5초 폴링**으로 복구된다. 호스트 화면은 계속 열어 두기(스케줄러는 열린 화면이 있을 때 돈다).

## 6. 문제 해결

| 증상 | 원인 | 해결 |
|---|---|---|
| `/admin` 로그인 500 + "환경변수 ○○ 가 설정되지 않았습니다" | Vercel 변수 누락/재배포 안 함 | 변수 추가 → **Redeploy** |
| `[db] … column "…" does not exist` / RESET·입장 오류 | 클라우드 마이그레이션 미적용 | §3 확인 SQL → `schema.sql` 재실행 |
| 사진 업로드 "업로드 설정이 없어요" | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`(또는 ANON) 누락/재배포 안 함 | 변수 추가 후 재배포 |
| 실시간 반영이 5초씩 늦음 | Realtime 연결 실패(폴링만 동작) | 정상 범위. 키·URL 확인 |
| AI 503 / 502 | `GEMINI_API_KEY` 없음 / Gemini 오류·모델명 | 변수 추가 / 서버 로그 `[gemini]` 확인, `GEMINI_MODEL` |
| 퀴즈가 안 나옴 | TMI 미등록 · 이름 연결 실패 · 아직 예약 시각 전 · 자리비움 중 | 콘솔 TMI 카드 확인, "지금 전원에게 퀴즈 보내기" |
| 미션이 안 열림 | 자동 끔 · 이미 8개 오픈 · 아무도 화면을 안 열어 둠 | 콘솔 "다음 미션 지금 열기" |
| Vercel 배포가 안 뜸 | Git 연동/권한/Production Branch/Ignored Build Step | Settings → Git 확인, GitHub App 이 이 저장소에 접근 가능한지 |
| `Another next dev server is already running` | 같은 디렉터리 중복 실행 | 기존 프로세스 종료 또는 복사본 디렉터리에서 실행 |
| Turbopack "points out of the filesystem root" | `node_modules` 심볼릭 링크 | 링크 대신 복사 |
| 로컬 Supabase 가 안 뜸 | Docker 꺼짐 / DB 컨테이너 준비 중 | Docker 시작 → `pg_isready` 대기 후 `supabase start` 재시도 |
