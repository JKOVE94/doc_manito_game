# v3 기술 스펙 (아키텍처 · DB 스키마 · API 계약 · 타입 설계)

> 작성일: 2026-12-02  
> 작업 브랜치: `feat/tail-manito`  
> 참조 문서: [00-concept-plan.md](./00-concept-plan.md) · [01-minigame-dangerous-manito.md](./01-minigame-dangerous-manito.md) · [02-items-catalog.md](./02-items-catalog.md) · [03-minigame-joseph-storehouse.md](./03-minigame-joseph-storehouse.md)

---

## 1. 기술 스택 (확정)

| 영역 | 기술 / 버전 | 용도 및 원칙 |
|---|---|---|
| 프레임워크 | **Next.js 16.3.6** (App Router, Turbopack), **React 19.2.8**, **TypeScript 5** | SSR/UI + 서버리스 Route Handler (`/api/*`). 코드 작성 전 `node_modules/next/dist/docs/` 확인 |
| 스타일 | **Tailwind CSS v4** (`@theme inline`) + Pretendard | 360px 모바일 세로 뷰 우선, 터치 타깃 ≥ 44px, `alert/confirm` 금지 |
| DB / Realtime / Storage | **Supabase** *(신규 무료 프로젝트)*, `@supabase/supabase-js` 2.117 | 전 테이블 **RLS ON · 정책 없음**(서버 `secret key` 전용). `game_sessions`만 변경 신호용 SELECT 허용 |
| AI (텍스트 + Vision) | **Google Gemini 2.5 Flash** (`generateContent` REST 직접 `fetch`) | ① 11문항 기반 모호·범위형 추리/비교/방어 질문 ② 셀카 대조 사진 미션 자동 판정(512~768px) |
| 인증 / 보안 | Node `crypto` (`scrypt` + HMAC-SHA256), `httpOnly` 서명 쿠키 | 참가자(이름+4자리 PIN, 5회 실패 5분 잠금), 진행자(`is_host`), 관리자(DB 비밀번호 해시) |
| 브라우저 내장 API | `Screen Wake Lock API`, `Web Audio API`, `navigator.vibrate` | 화면 꺼짐 방지, 경고음·천둥 효과음, 진동/컬러 플래시 *(외부 패키지 0)* |
| 배포 / 테스트 | **Vercel** (Preview 브랜치), **Vitest 5** + **`scripts/smoke.mjs`** + `mock-gemini.mjs` | 순수 로직 단위 테스트 + 로컬 통합 스모크(클라우드 RESET 방지 가드 포함) |

---

## 2. DB 스키마 설계 (신규 Supabase 프로젝트 초기 스키마)

> 모든 테이블은 `session_id uuid not null references game_sessions(id) on delete cascade` 를 가지며 **RLS ENABLED · 정책 없음**이 기본이다. (예외: `game_sessions`의 신호용 SELECT 정책 1건)

### 2.1 핵심 세션 · 참가자 · 프로필
| 테이블 | 주요 컬럼 | 비고 / 제약 |
|---|---|---|
| **app_settings** | `key`(pk), `value`, `updated_at` | `admin_password_hash`, `session_secret`, `admin_failed_attempts`, `admin_locked_until` |
| **game_sessions** | `id`, `code`('main' unique), `status`(`READY`/`ACTIVE`/`FINISHED`), `revision`(bigint), `active_game`(`NONE`/`DANGEROUS_MANITO`/`JOSEPH_STOREHOUSE`), `is_break_time`(bool), `mission_auto`(bool), `next_mission_at`, `started_at` | `bump_revision(uuid)` RPC (`security definer`, `service_role` 전용) |
| **participants** | `id`, `session_id`, `name`(1~20자, unique), `pin_hash`, `selfie_path`, `is_ready`, `is_bot`, **`is_host`**(bool), **`team_leader_id`**(self FK, null=독립 리더), `failed_pin_attempts`, `locked_until`, `ai_credits`(int, 기본 3), `fail_count`(int), `guess_cooldown_until`, `immune_until`, `cloaked_until`, `required_hints_delta`(int, 기본 0), `radar_detect_until`, `hide_fail_alert_once`(bool), `mission_boost_until`, `extra_cooldown_penalty_min`(int), `next_quiz_at` | 최대 15명(봇 포함). `team_leader_id`가 null이면 본인 팀의 리더 |
| **profile_answers** | `id`, `session_id`, `participant_id`, `question_index`(0~10), `answer`(text) | `(participant_id, question_index)` unique. **`0` = 나이대(기본정보, 덱 제외)**, **`1~10` = 가챠 힌트 카드 10문항** |

### 2.2 마니또 × 꼬리잡기 · 유한 덱(150장) · 거래 · 아이템
| 테이블 | 주요 컬럼 | 비고 / 제약 |
|---|---|---|
| **manito_links** | `id`, `session_id`, `giver_id`, `receiver_id`, `position`, `status`(`ACTIVE`/`CAPTURED`/`REASSIGNED`), `created_at` | 기존 v2의 `manito_chains` 혼재 부채 해소. 활성 고리만 `status='ACTIVE'` |
| **capture_logs** | `id`, `session_id`, `catcher_id`, `guessed_id`, `actual_manito_id`, `result`(`SUCCESS`/`WRONG`/`IMMUNE_BLOCKED`), `cooldown_min`, `created_at` | 꼬리잡기 시도 이력 |
| **hint_cards** | `id`, `session_id`, `subject_id`(누구의 정보), `question_index`(1~10), `owner_id`(nullable — **NULL이면 공용 덱**), `acquired_via`(`DECK`/`GACHA`/`TRADE`/`CAPTURE`/`ITEM`/`BABYLON`), `is_team_badge`(bool), `updated_at` | **`(session_id, subject_id, question_index)` unique** → 15명 기준 정확히 **150장 유일 카드 불변식** DB 강제! |
| **pending_rewards** | `id`, `session_id`, `participant_id`, `tier`(`GENERAL`/`SPECIAL`/`WINNER`), `source_label`, `claimed_at`, `chosen_type`(`ITEM`/`HINT`), `result_json` | 미션/우승 보상 선택 대기함 (택1 선택 시 원자적 `claimed_at is null` 선점) |
| **player_items** | `id`, `session_id`, `owner_id`, `item_code`(20종 enum), `grade`(`SR`/`R`/`N`), `used_at`, `created_at` | 아이템 인벤토리 (종속 시 양도 정책에 따라 이전 가능) |
| **trade_offers** | `id`, `session_id`, `from_id`, `to_id`, `offered_card_id`, `requested_card_id`, `status`(`PENDING`/`ACCEPTED`/`REJECTED`/`CANCELLED`), `created_at`, `resolved_at` | **1:1 맞교환 전용** (`offered_card_id` & `requested_card_id` 둘 다 NOT NULL). 수락 시 DB 트랜잭션/RPC로 소유권 원자적 스왑 |
| **direct_messages** | `id`, `session_id`, `from_id`, `to_id`, `body`(≤300자), `created_at` | 참가자 간 1:1 협상 메신저 |
| **notifications** | `id`, `session_id`, `recipient_id`(null이면 전체 공지), `kind`, `message`, `is_read`, `created_at` | 오답 알림, 면역 방어 알림, 종속 알림, 바벨론 셔플, 직접 계시 속보 등 |

### 2.3 2계층 자동화 미션 · AI 질문 · 자리비움
| 테이블 | 주요 컬럼 | 비고 / 제약 |
|---|---|---|
| **general_quizzes** | `id`, `session_id`, `participant_id`, `category`(`COMMON`/`BIBLE`), `kind`(`OX`/`CHOICE`), `question`, `options`(jsonb), `answer_index`, `expires_at`, `answered_at`, `chosen_index`, `is_correct` | 참가자당 미응답 1개 부분 unique (`answered_at is null`). 쉬는시간(`is_break_time=true`)엔 출제 중지 |
| **photo_missions** | `id`, `session_id`, `participant_id`, `mission_code`(16종 풀), `requires_target`(bool), `opened_at`, `deadline_at`, `photo_path`, `status`(`OPEN`/`JUDGING`/`PASSED`/`REJECTED`/`APPEALED`), `ai_reason`, `ai_comment`, `submitted_at` | 개인별 랜덤 배정. 쉬는시간 집중 오픈. `PASSED` 사진이 엔딩 포토 앨범 구성 |
| **ai_questions** | `id`, `session_id`, `participant_id`, `mode`(`DEDUCTION`/`COMPARE`/`DEFENSE`), `compare_target_id`(nullable), `question`, `verdict`, `answer`, `created_at` | 모호·범위형 답변 기록 |
| **away_periods** | `id`, `session_id`, `participant_id`, `started_at`, `ended_at`, `set_by`(`SELF`/`ADMIN`) | 참가자당 열린 기록 1개 부분 unique (사진 미션 개인 마감 유예 + 일반 퀴즈 중지) |

### 2.4 미니게임 1 — 위험한 마니또 (`dm_*`)
| 테이블 | 주요 컬럼 | 비고 / 제약 |
|---|---|---|
| **dm_rounds** | `id`, `session_id`, `round_no`, `phase`(`SETUP`/`PLAYING`/`VOTING`/`GAME_OVER`), `first_questioner_id`, `winner_id`, `started_at`, `intro_dismiss_at` | 본게임과 독립된 라운드 상태 |
| **dm_players** | `id`, `round_id`, `participant_id`, `target_id`(내가 금기를 지정할 대상), `forbidden_word`, `forbidden_action`, `submitted_at`, `yellow_cards`(0~2), `is_out`, `out_reason`(`WORD`/`ACTION`) | 생존 중 본인 행의 `forbidden_word/action`은 서버 응답에서 `null` 차단 |
| **dm_votes** | `id`, `round_id`, `accuser_id`, `accused_id`, `kind`(`WORD`/`ACTION`), `vote_ends_at`, `status`(`OPEN`/`PASSED`/`REJECTED`), `resolved_at` | `round_id`당 `status='OPEN'` 1건 부분 unique → 동시 고발 락! |
| **dm_vote_ballots** | `vote_id`, `voter_id`, `approve`(bool), `created_at` | `(vote_id, voter_id)` PK. 고발자 자동 찬성 1표, 피고발자 투표 불가 |

### 2.5 미니게임 2 — 요셉의 창고 (`js_*`)
| 테이블 | 주요 컬럼 | 비고 / 제약 |
|---|---|---|
| **js_games** | `id`, `session_id`, `game_no`, `scenario_set`(`A`/`B`/`C`), `round_no`(1~6), `phase`(`SHOP`/`NEGOTIATION`/`INVEST`/`RESULT`/`GAME_OVER`), `phase_ends_at`, `revelation_buyer_team_id`(nullable), `revelation_announced_at`, `winner_team_id` | `revelation_buyer_team_id is null` 조건부 update로 `⚡ 직접 계시` 선착순 1팀 원자적 락 |
| **js_teams** | `id`, `game_id`, `house_name`(`고센`/`멤피스`/`온`/`라암셋`), `cash`(int), `alloc_wheat`, `alloc_livestock`, `alloc_oil`, `alloc_wine`, `is_confirmed`, `confirmed_voters`(uuid[]), `last_round_profit`(jsonb), `version`(int) | 3인 팀 초기 자본 1,200 / 4인 팀 1,000. `version` 낙관적 락으로 공동 배팅·구매 정합성 보장 |
| **js_members** | `game_id`, `team_id`, `participant_id` | `(game_id, participant_id)` PK. 4팀 무작위 균등 배분 |
| **js_purchases** | `id`, `game_id`, `round_no`, `team_id`, `buyer_id`, `level`(1~3), `cost`, `content_json`, `created_at` | 팀 공용 정보 카드 (팀원 전원 동기화, 타 팀 비공개) |
| **js_memos** | `id`, `game_id`, `round_no`, `team_id`, `author_id`, `tags`(text[]), `body`, `is_shared`(bool), `created_at` | 개인 메모 + `[팀 공유]` 첩보 보드 |

### 2.6 Storage 버킷
- **`party-photos`** (비공개, 10MB 제한, `image/*`):
  - 사전 셀카: `{sessionId}/selfies/{participantId}.jpg`
  - 사진 미션: `{sessionId}/missions/{participantId}/{uuid}.jpg`
  - **`resetGame` 시 Storage 일괄 삭제 로직 포함** (기존 v2 P0-2 부채 해결).

---

## 3. API 엔드포인트 계약

> 모든 라우트는 `handle(async (req) => ...)` 래퍼 + 쿠키 인증(`requireParticipantId` / `requireHost` / `requireAdmin`) + 입력 검증 + 서비스 호출 + `bump(sessionId)` 패턴을 따른다.

### 3.1 인증 & 상태
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| `POST` | `/api/join` | 공개 | 이름 + 4자리 PIN 입장/재입장 (최대 15명, 시작 후 신규 불가) |
| `POST` | `/api/logout` | 참가자 | 세션 쿠키 삭제 |
| `GET` | `/api/me/state` | 참가자 | `ParticipantState` 반환 (lazy 스케줄러 포함: 일반 퀴즈/사진 미션/타이머 만료) |
| `GET/POST` | `/api/admin/setup`, `/api/admin/login`, `/api/admin/password` | 관리자 | 관리자 최초 비밀번호 설정·로그인(5회 실패 잠금 추가)·변경 |
| `GET` | `/api/admin/state` | 관리자 | `AdminState` 전체 현황 반환 |

### 3.2 준비 · 프로필 · 꼬리잡기 · 거래 · 아이템
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| `POST` | `/api/me/selfie/upload-url` | 참가자 | 본인 셀카 1회용 서명 업로드 URL 발급 |
| `POST` | `/api/me/profile` | 참가자 | 11문항(기본정보 1 + 힌트용 10) + `selfiePath` 저장 (`READY` 전용) |
| `POST` | `/api/me/ready` | 참가자 | `[준비]` 토글 (셀카 + 11문항 완료 필수) |
| `POST` | `/api/me/away` | 참가자 | 자리비움 / 복귀 토글 |
| `POST` | `/api/me/capture` | 참가자 | 꼬리잡기 지목 시도 (내 마니또 힌트 ≥ `3 + delta` 검사, 면역·오답 지수 쿨타임·성공 시 힌트/티켓 전량 양도 & 팀 합류 & 고리 재연결) |
| `POST` | `/api/me/reward/claim` | 참가자 | 대기 보상(`GENERAL`/`SPECIAL`/`WINNER`)에서 `[아이템 뽑기]` vs `[힌트 뽑기]` 택1 실행 |
| `POST` | `/api/me/items/use` | 참가자 | 보유 아이템 1개 사용 (`itemId`, 필요 시 `targetParticipantId` / `returnCardId`) |
| `POST` | `/api/me/trades` | 참가자 | 1:1 힌트 카드 맞교환 신청 (`toId`, `offeredCardId`, `requestedCardId`) |
| `POST` | `/api/me/trades/[id]/respond` | 참가자 | 교환 `ACCEPT` / `REJECT` / `CANCEL` (수락 시 원자적 소유권 스왑) |
| `POST` | `/api/me/messages` | 참가자 | 1:1 협상 메시지 전송 |
| `POST` | `/api/me/notifications/read` | 참가자 | 알림 읽음 처리 |

### 3.3 2계층 자동화 미션 & AI 질문
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| `POST` | `/api/me/quiz/answer` | 참가자 | 일반 미션(OX/객관식) 제출 → 정답 시 `GENERAL` 보상 지급 |
| `POST` | `/api/me/photo-mission/upload-url` | 참가자 | 사진 미션 1회용 서명 업로드 URL 발급 |
| `POST` | `/api/me/photo-mission/submit` | 참가자 | 사진 제출 → **Gemini Vision 자동 판정** → 통과 시 `SPECIAL` 보상 지급 |
| `POST` | `/api/me/photo-mission/appeal` | 참가자 | AI 오판 시 관리자 이의제기 요청 |
| `POST` | `/api/me/ask` | 참가자 | AI 질문 (`mode`: `DEDUCTION` / `COMPARE` / `DEFENSE`, `compareTargetId?`, `question`) — 모호·범위형 답변 + 2차 유출 필터 |

### 3.4 미니게임 1 (위험한 마니또) & 미니게임 2 (요셉의 창고)
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| `POST` | `/api/games/dm/setup` | 참가자 | 내 지정 대상의 금지어 1개 + 금지행동 1개 제출 (전원 완료 시 자동 `PLAYING`) |
| `POST` | `/api/games/dm/accuse` | 참가자 | 대상 고발 (`accusedId`, `kind`: `WORD`/`ACTION`) — 동시성 락 + 고발자 자동 찬성 1표 |
| `POST` | `/api/games/dm/vote` | 참가자 | 배심원 투표 (`approve`: true/false) — 50% 달성 시 즉시 조기 가결 |
| `POST` | `/api/games/dm/resolve` | 참가자 | 10초 만료 시 투표 판정 트리거 (조건부 update 1회만 실행) |
| `POST` | `/api/games/js/buy` | 참가자 | 정보 상점 구매 (`level`: 1~3) — Lv.3 선착순 1팀 원자적 락 + 전체 속보 알림 |
| `POST` | `/api/games/js/memo` | 참가자 | 첩보 메모 작성 / `[팀 공유]` 토글 |
| `POST` | `/api/games/js/invest` | 참가자 | 팀 4대 자원 배팅 금액 조절 (팀원 실시간 동기화) |
| `POST` | `/api/games/js/confirm` | 참가자 | `[우리 팀 투자 확정]` 동의 (과반수 달성 시 확정) |
| `POST` | `/api/games/js/advance` | 참가자 | 페이즈 타이머 만료 시 자동 전환 트리거 (조건부 update 1회만 실행) |

### 3.5 진행자 (`is_host`, 스포일러 0) & 관리자 (`/api/admin/*`)
| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| `POST` | `/api/host/active-game` | **진행자 또는 관리자** | 활성 미니게임 전환 (`NONE` / `DANGEROUS_MANITO` / `JOSEPH_STOREHOUSE`) |
| `POST` | `/api/host/break-time` | **진행자 또는 관리자** | 쉬는시간(자유시간) ON/OFF (ON 시 일반 미션 중지 + 사진 미션 집중 오픈) |
| `POST` | `/api/host/dm/start`, `/api/host/dm/next-round` | **진행자 또는 관리자** | 위험한 마니또 시작 / 같은 멤버로 다음 판 재시작 |
| `POST` | `/api/host/js/start`, `/api/host/js/force-phase`, `/api/host/js/next-round` | **진행자 또는 관리자** | 요셉의 창고 시작 / 비상 다음 페이즈 강제 전환 / 팀 재편성 재시작 |
| `POST` | `/api/admin/start`, `/api/admin/finish`, `/api/admin/reset` | **관리자 전용** | 전체 게임 시작(150장 덱 생성 + 순환 매칭), 종료, 리셋(Storage 사진 정리 포함) |
| `POST` | `/api/admin/host-role` | **관리자 전용** | 특정 참가자에게 진행자 권한(`is_host`) 부여/해제 |
| `POST` | `/api/admin/appeals/[id]` | **관리자 전용** | 사진 미션 AI 오판 이의제기 수동 승인/반려 |
| `POST` | `/api/admin/bots/*` | **관리자 전용** | 15명 리허설용 테스트 봇 생성·자동 행동 |

---

## 4. 핵심 뷰 모델 계약 (`src/lib/types.ts` 개요)

UI는 오직 `ParticipantState` / `AdminState`만 소비한다.

```ts
export type ActiveGame = "NONE" | "DANGEROUS_MANITO" | "JOSEPH_STOREHOUSE";

export interface ParticipantState {
  serverNow: string;
  session: {
    status: "READY" | "ACTIVE" | "FINISHED";
    revision: number;
    activeGame: ActiveGame;
    isBreakTime: boolean;
    deckRemaining: number; // 공용 150장 덱 잔여 수량
    startedAt: string | null;
  };
  me: {
    id: string;
    name: string;
    selfieUrl: string | null;
    isReady: boolean;
    isHost: boolean; // true일 때만 하단 🎙️ 진행 탭 노출
    isAway: boolean;
    teamLeaderId: string | null;
    teamMembers: { id: string; name: string; selfieUrl: string | null }[];
    aiCredits: number;
    requiredHintsToCapture: number; // 기본 3 + delta
    guessCooldownUntil: string | null;
    immuneUntil: string | null;
    cloakedUntil: string | null;
    profileAnswers: Record<number, string>; // 0..10 (본인 것만)
  };
  target: {
    id: string;
    name: string;
    selfieUrl: string | null;
    exposureHintCount: number; // 대시보드 상시 노출: 내 타깃이 보유한 내 힌트 수 (구름기둥 시 숨김/왜곡)
  } | null;
  radar: Array<{
    id: string;
    name: string;
    selfieUrl: string | null;
    totalHintCount: number;       // 구름기둥 사용 중이면 null/비공개
    myManitoHintCount: number;    // 내 비밀 마니또 힌트 보유 개수
    isTeamMate: boolean;
  }>;
  hintCards: Array<{
    id: string;
    targetLabel: string;          // "[OO님의 비밀 마니또]" (실명 절대 미노출!)
    isSelfCard: boolean;          // 내 자신의 정보 카드 여부 (자기 정보 독점 전략용)
    questionIndex: number;        // 1..10
    questionLabel: string;
    answer: string;
    isTeamBadge: boolean;         // [팀] 배지 여부
  }>;
  pendingRewards: PendingRewardView[];
  items: PlayerItemView[];
  trades: TradeOfferView[];
  messages: DirectMessageView[];
  notifications: NotificationView[];
  generalQuiz: GeneralQuizView | null;
  photoMissions: PhotoMissionView[];
  aiHistory: AiQuestionView[];
  activeGameState: DangerousManitoView | JosephStorehouseView | null;
  ending: EndingView | null;      // FINISHED 시 전체 고리 + 최종 팀 + 포토 앨범
}
```

---

## 5. 반드시 지켜야 할 보안·동시성 불변식

1. **스포일러 0 불변식 (스모크 테스트에서 JSON 전체 검사)**:
   - `ParticipantState`(진행자 `isHost=true` 포함)에 **비밀 마니또의 실명/ID**, **타인의 미획득 프로필 답변**, **위험한 마니또 생존 중 본인 금지어·금지행동**, **요셉의 창고 미공개 등락률·타 팀 구매 정보**가 절대 포함되지 않는다.
2. **150장 유한 덱 불변식**:
   - `(session_id, subject_id, question_index)` unique 제약으로 중복 카드 생성을 DB 레벨에서 원천 차단. 모든 힌트 이동(가챠·1:1 스왑·강제 탈취·종속 양도·바벨론 셔플)은 서버 원자적 업데이트/RPC로 처리.
3. **동시성 원자적 락**:
   - 게임 시작(`READY→ACTIVE`), 보상 택1(`claimed_at is null`), 1:1 교환 수락(`status='PENDING'`), 위험한 마니또 고발(`dm_votes` OPEN 1건 unique), 요셉의 창고 `⚡ 직접 계시`(`revelation_buyer_team_id is null`), 페이즈 타이머 만료 전환.
4. **클라우드 안전 가드**:
   - `scripts/smoke.mjs`는 `localhost`가 아닌 URL에 대한 `RESET` 실행을 기본 거부한다.

---

## 6. 구현 진행 순서 (Phase 2 ~ Phase 4)

1. **Step 1 — 기반 정리 & v3 DB 스키마**: 개인정보 파일(`tmi-notion.json`) 제거, v3 `supabase/schema.sql` 및 초기 마이그레이션 작성, `src/lib/types.ts`·`src/lib/config.ts`(11문항·16종 사진 미션·20종 아이템·상식/성경 퀴즈 풀) 정의.
2. **Step 2 — 본게임 코어 서버 & UI**: 3단계 권한(관리자/진행자 `🎙️ 진행` 탭/참가자), 사전 셀카+11문항 준비, 순환 매칭+150장 덱 생성, 꼬리잡기(3장+·지수 쿨타임·종속 양도·팀 결성), 1:1 맞교환+레이더+메신저, 20종 아이템, 2계층 자동화 미션(OX/객관식 + Gemini Vision 셀카 대조), 모호·범위형 AI 질문, 엔딩 포토 앨범.
3. **Step 3 — 미니게임 1 (위험한 마니또)**: 단일 게임 탭 슬롯에 탑재 + 10초 투표 0.5초 실시간 동기화 + Wake Lock·경고음·진동 + 우승 보상 연동.
4. **Step 4 — 미니게임 2 (요셉의 창고)**: 단일 게임 탭 슬롯에 탑재 + 4팀 보정·상점·직접 계시 선착순 락·첩보 메모장·공동 배팅 + 우승 팀 전원 보상 연동.
5. **Step 5 — 검증 & 리허설**: Vitest 단위 테스트 + 15인 봇 시뮬레이션 + `scripts/smoke.mjs` 스포일러/동시성 검증 + 실제 Gemini(텍스트+Vision) 호출 테스트 + 360px 모바일 검수 → Vercel Preview 확인 후 `main` 병합.
