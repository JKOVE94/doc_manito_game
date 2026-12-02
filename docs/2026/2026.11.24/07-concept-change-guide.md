# 07. 컨셉 변경 가이드

새 컨셉은 아직 정해지지 않았으므로 이 문서는 **컨셉을 가정하지 않고**, 현재 코드를 "컨셉과 무관한 기반"과 "마니또 전용"으로 나눠 보여준다. 먼저 §0 → §4(질문)로 방향을 정한 뒤 §2 표로 유지/제거를 확정하는 순서를 권장한다.

## 0. 시작 전에 (필수)

1. [06 §3 P0-1](06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순): 공개 저장소의 개인정보 처리 방침을 먼저 정한다.
2. [06 §3 P0-2](06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순): 클라우드 DB/Storage 의 기존 참가자 데이터를 어떻게 할지 정한다. **새 Supabase 프로젝트로 시작하면 이 문제와 `schema.sql` 누적 정리가 한 번에 해결**된다(권장).
3. 새 브랜치에서 작업: `git switch -c <새-컨셉>`. `main` 은 Vercel 프로덕션이므로 푸시하면 바로 배포된다(자동 푸시 선호가 있었다 — 컨셉 작업 중에는 브랜치 푸시 + Vercel Preview 로 확인하는 편이 안전).

## 1. 레이어 구분

```
[A] 범용 기반      인증·실시간·스케줄러·사진·우편·AI 클라이언트·UI 키트·테스트 하네스   → 대부분 그대로
[B] 마니또 전용    순환 매칭·두 관계·힌트 사다리·조커·최종 추리·엔딩 고리              → 컨셉에 따라 교체/삭제
[C] 이벤트 콘텐츠  TMI 데이터·미션 문구·히든 퀘스트·시크릿 히틀러·거짓진실·'목장' 문구  → 새 컨셉 내용으로 교체
```

## 2. 모듈별 유지/수정/제거 판단

### [A] 범용 기반 — 유지 권장

| 모듈 | 위치 | 판단 · 메모 |
|---|---|---|
| 참가자 인증(이름+PIN), 관리자 비밀번호 DB화, 쿠키 서명 | `server/auth.ts`, `settings.ts`, `AdminGate`, `AdminPasswordCard` | 유지. 컨셉 무관 |
| HTTP 래퍼·입력 검증·환경변수 | `server/http.ts`, `env.ts`, `supabase.ts` | 유지 |
| 실시간(신호+폴링)·뷰 모델 패턴 | `client/useLiveState.ts`, `bump_revision`, `views.ts` | 유지. "서버가 사람별 뷰를 가공"하는 패턴을 새 컨셉에도 적용 |
| 세션 생명주기 + 호스트 콘솔 뼈대 | `admin.ts`(start/phase/reset), `SessionControl`, `ParticipantTable`, `DangerZone` | 유지. 단계 이름·전이만 컨셉에 맞게 |
| **lazy 스케줄러 패턴** | `repo.ts getSession()` 의 `autoOpenMission/autoReveal`, `quiz.ts ensureQuiz` | 유지(패턴 재사용). 새 "시간 기반 이벤트"는 이 패턴으로 |
| 미션(과제) 스케줄 + 마감 + 자리비움 유예 | `hourly_missions`, `MissionManager`, `MissionAutoControl`, `away.ts` | 유지 가능. "미션"을 "라운드/과제" 등으로 일반화 가능 |
| **사진 제출 + 검토** | `storage.ts`, `client/upload.ts`, `MissionList`, `SubmissionReview` | 유지. **삭제/정리 로직 추가 필요**(P0-2) |
| **퀴즈 엔진** (사실 → 4지선다, 부분 일치 연결) | `game/tmi.ts`, `server/quiz.ts`, `tmi.ts`, `QuizModal`, `TmiManager` | 유지. 데이터(`tmi_facts`)만 교체. "사람에 대한 사실로 퀴즈" 개념이 아니면 일반 문제 은행으로 단순화 |
| 질문 우편함 | `server/mail.ts`, `MailboxPanel` | 유지 가능. 방향 의미는 관계 모델에 종속(`TO_TARGET/TO_MANITO`) → 새 관계에 맞게 재정의 |
| **AI 클라이언트 + 유출 방지 패턴** | `server/gemini.ts`, `ask.ts`, `game/leak.ts`, `AskPanel` | 유지. "모델에는 최소 정보만, 서버가 2차 필터, 유출 시 비과금" 원칙을 새 용도에도 |
| UI 키트·테마·연출 | `components/ui`, `globals.css`, `ShuffleReveal`, `RevealCountdown`, `MyInfoModal`, `TimerBanner` | 유지. 문구/아이콘만 교체 |
| 테스트 하네스 | `scripts/smoke.mjs`, `mock-gemini.mjs`, 봇(`testmode.ts`, `TestTools`) | 유지 + 새 흐름에 맞게 확장. **클라우드 보호 가드 추가 권장**(06 P1-5) |

### [B] 마니또 전용 — 컨셉이 바뀌면 교체/삭제

| 모듈 | 위치 | 판단 · 메모 |
|---|---|---|
| 단일 순환 매칭 | `game/cycle.ts`, `manito_chains`, `startGame` | 매칭 구조(순환/그룹/팀/없음)에 따라 교체. 순환이 필요 없으면 테이블째 제거 |
| 두 관계 모델 + 비밀 마니또 | `views.ts`(target/manito), `TargetCard`, `ManitoCard` | 관계가 다르면 재설계. **receiver 행에 진행 상태를 섞은 구조는 이번에 분리 권장**([03 §3](03-data-model.md#3-manito_chains-의-의미-혼동-주의)) |
| 힌트 사다리·포인트 | `config.ts UNLOCK_THRESHOLDS`, `repo.ts recomputeUnlock`, `hintPoints` | "정체를 단계적으로 공개"하는 메커니즘이 남는지에 따라 |
| 조커 찬스 | `player.ts jokerStart/Answer`, `JokerModal`, `game/quiz.ts` | 힌트 사다리에 종속 |
| 최종 추리·엔딩·베스트 마니또 | `player.ts makeGuess`, `GuessCard`, `EndingView`, `ChainRing`, `views.ts bestManitos` | 결말 방식에 따라 |
| 익명 별명 | `game/alias.ts`, `participants.alias` | **이미 미사용** → 삭제 후보 |

### [C] 이벤트 콘텐츠 — 새 컨셉 내용으로 교체

| 항목 | 위치 | 메모 |
|---|---|---|
| Notion TMI 프리셋(개인정보 ⚠️) | `src/data/tmi-notion.json`, `/api/admin/tmi {preset}`, `TmiManager` 프리셋 버튼 | **저장소에서 제거**(06 P0-1). 데이터는 호스트 입력창으로 |
| 미션 기본 문구, 히든 퀘스트, 봇 키워드 풀 | `config.ts` | 교체 |
| 시크릿 히틀러(배팅·히든 퀘스트·룰북) | `faction_bets`, `bet_*`, `BetPanel`, `BetController`, `app/rules`, `HIDDEN_QUESTS` | 새 컨셉에 없으면 통째로 제거 |
| 거짓·진실 게임 | `truth_lie_settings`, `tl_*`, `TruthLiePanel`, `TruthLieController`, `TimerBanner` | 이벤트 특화. 다른 레크 게임으로 대체하거나 제거. (타이머+지연 공개 패턴은 재사용 가치) |
| 브랜딩·문구 | `layout.tsx` metadata, 페이지 제목, "목장"/"마니또" 문구 | 교체 |

## 3. 권장 진행 순서

1. **새 컨셉 한 장 정리**: 참가자/호스트 역할, 핵심 루프, 상태 머신, 데이터 관계. (§4 질문에 답하기)
2. **§2 표를 유지/수정/제거로 확정**하고 이 문서에 반영.
3. **계약 먼저**: `src/lib/types.ts` 와 스키마(새 마이그레이션 또는 새 Supabase 프로젝트의 새 `init`).
4. 서비스(`lib/server`) → 라우트 → `views.ts` → UI 순. ([02 §8](02-architecture.md#8-기능-추가-레시피-이-프로젝트에서-반복한-순서) 레시피)
5. **스모크 시나리오를 같이 수정**하며 항상 초록 상태 유지(로컬 전용 절차, [05 §4.3](05-ops-deploy-and-testing.md#43-안전한-실행-절차-2026-12-02-에-이-순서로-통과-확인)).
6. 360px 화면 확인, 문서 갱신, Preview 배포로 점검 → `main`.

**지켜야 할 불변식**(깨지면 비밀이 새거나 경합이 생김)
- 클라이언트는 테이블을 직접 읽지 않는다. 새 테이블도 **RLS ON·정책 없음**.
- 새 응답 필드는 `views.ts` 에서 **사람별로 가공**한다. 남의 비밀 정보를 응답에 싣지 않는다(스모크가 JSON 전체 검사).
- 상태를 바꾸는 서비스는 끝에 `bump(sessionId)`.
- 시간·1회성·중복 방지는 **조건부 update(`.eq(...).is(...)`) 또는 unique 제약으로 원자화**.
- 마이그레이션은 재실행 안전하게 + `schema.sql` 끝에도 추가.

## 4. 새 컨셉을 시작하기 전에 사용자에게 확인할 질문

다음 도구가 가장 먼저 물어볼 만한 것들이다(답을 이 문서나 새 문서에 기록).

1. 새 컨셉의 **한 줄 정의**와 핵심 게임 루프는?
2. **다음 행사 일정과 규모**(인원), 1회성인가 반복 사용인가? (단일 세션 가정 유지 가능한지)
3. **참가자 간 관계 구조**가 있나(순환/그룹/팀/없음)? "비밀 정체 추리" 요소를 유지하나?
4. 유지할 기능은? — 미션+사진 인증 / 수시 퀴즈 / 질문 우편함 / AI 스무고개 / 자리비움 / 거짓·진실 / 시크릿 히틀러 배팅 / 셔플 연출
5. **AI(Gemini)** 를 계속 쓰나? 쓴다면 역할과 키 보유 여부. (실호출 검증이 아직 안 됨)
6. **개인정보·데이터 정책**: 저장소 비공개 전환, 새 Supabase 프로젝트, 사진 보관 기간, 이름/TMI 입력 방식.
7. **배포/브랜딩**: 도메인, 서비스 이름·문구, Vercel 프로젝트를 새로 만들지.
8. 호스트가 직접 조정하길 원하는 수치(간격·임계값 등)가 있나? (현재는 코드 상수라 재배포 필요)
