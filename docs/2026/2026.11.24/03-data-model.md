# 03. 데이터 모델

DB는 Supabase Postgres, **public 스키마 14개 테이블** + Storage 버킷 1개 + RPC 1개. 단일 세션(`game_sessions.code = 'main'`) 운영을 전제로 모든 행이 `session_id` 를 가진다.

## 1. 보안 설정 요약

- **모든 테이블 RLS ON, 정책 없음** → 브라우저의 publishable key 로는 읽기/쓰기 불가. 서버가 secret key(service_role 권한)로만 접근.
- 예외: `game_sessions` 에 `"public read session signal"` SELECT 정책(anon/authenticated) + `supabase_realtime` publication 에 포함 → **Realtime 변경 신호** 용도(비밀 없음).
- `bump_revision(p_session uuid)` 는 `security definer`, `anon/authenticated` 실행 권한 회수, `service_role` 만 실행.
- 확인함: publishable key 로 `participants`, `manito_chains`, `user_keywords`, `truth_lie_settings` 조회 시 데이터가 있어도 빈 배열, `bump_revision` 호출은 거부(42501).

## 2. 테이블

### 세션/참가자
| 테이블 | 주요 컬럼 · 의미 |
|---|---|
| **game_sessions** | `code`(unique, 'main'), `status`(READY/ACTIVE/GUESSING/FINISHED), `revision`(변경 신호), 거짓·진실 타이머 `tl_status`(IDLE/RUNNING/PAUSED/ENDED)·`tl_duration_sec`·`tl_ends_at`·`tl_remaining_sec`·`tl_revealed`·**`tl_reveal_at`**(자동 공개 시각), 배팅 `bet_status`(OPEN/LOCKED/RESULT)·`winning_faction`, `started_at`, **`mission_auto`**(기본 true)·**`next_mission_at`**(다음 자동 오픈 시각) |
| **participants** | `name`(1~20자, 세션 내 unique), `pin_hash`(scrypt), `alias`(익명 별명, 시작 시 부여 — **현재 화면에서 미사용**), `role`(**미사용**), `failed_pin_attempts`·`locked_until`(PIN 잠금), **`is_bot`**, **`is_ready`**, **`next_quiz_at`**(다음 퀴즈 출제 예정) |
| **user_keywords** | 참가자 키워드 3개: `slot_index`(1~3), `keyword_value`(≤30자), `initial_consonants`. (participant, slot) unique |
| **app_settings** | key/value. 현재 키: `admin_password_hash`, `session_secret` |

### 매칭/진행
| 테이블 | 주요 컬럼 · 의미 |
|---|---|
| **manito_chains** | 순환 고리의 한 칸 `giver → receiver`, `position`. ⚠️ 아래 §3 참고 |
| **truth_lie_settings** | 참가자별 `lie_turn`(1~4). (session, participant) unique |
| **hourly_missions** | `hour_slot`(1~8, 이름은 옛 "시간제"), `title`, `description`, `opened_at`(null=미오픈), `deadline_time`. 세션당 8행이 `listMissions()` 에서 지연 시드됨 |
| **mission_submissions** | (mission, participant) unique. `note`, **`photo_path`**(Storage 경로), `status`(PENDING/APPROVED/REJECTED), `reviewed_at` |
| **faction_bets** | `faction`(LIBERAL/FASCIST) × `prediction`(WIN/LOSE). (session, participant) unique |
| **away_periods** | `started_at`, `ended_at`(null = 현재 자리비움 중), `set_by`(SELF/ADMIN). 참가자당 **열린 기록 1개**만(부분 unique) |

### 퀴즈/소통/AI
| 테이블 | 주요 컬럼 · 의미 |
|---|---|
| **tmi_facts** | 호스트가 넣은 TMI. `subject_name`(원문 이름, 참가자와 부분 일치로 연결), `fact`, **`quiz`**(jsonb, nullable: `{question, answer, decoys[3]}`) |
| **tmi_quizzes** | 출제된 수시 퀴즈. `kind`(WHO/BLANK), `subject`(BLANK 의 주인공 이름), `question`, `options`(jsonb), `answer_index`(0~3), `expires_at`, `answered_at`, `chosen_index`, `is_correct`, `fact_id`(set null). **참가자당 미응답 1개**(부분 unique `tmi_quizzes_one_pending`) |
| **mails** | 질문 우편함. `chain_id`(체인 칸), `direction`, `question`(≤200), `answer`(≤300, 1회), `answered_at`. 방향 의미는 §4 |
| **ai_questions** | AI 스무고개 기록. `question`, `verdict`(YES/NO/PARTLY/UNKNOWN), `answer`, `about`(기본 `MANITO`; 체크 제약에 `TARGET` 이 남아 있으나 **미사용**) |

### Storage
- 버킷 `mission-photos`: **비공개**, 파일 10MB 제한, `image/*`. 경로 `{sessionId}/{participantId}/{uuid}.{ext}`.

### RPC
- `public.bump_revision(p_session uuid)` — `revision + 1`, `updated_at = now()`.

## 3. manito_chains 의 의미 (혼동 주의)

한 행 = `giver → receiver`. **행의 일부 컬럼은 giver 쪽, 일부는 receiver 쪽 정보**라 처음엔 헷갈린다.

| 컬럼 | 누구의 정보인가 | 설명 |
|---|---|---|
| `giver_id`, `receiver_id`, `position` | — | giver 가 receiver 를 섬긴다 |
| `hidden_quest` | **giver** | giver 가 섬기는 친구(receiver)에 대한 히든 퀘스트 |
| `unlocked_level`, `unlock_bonus` | **receiver** | **receiver 가 자신의 비밀 마니또(=giver)에 대해 해금한 힌트 단계**(0~5). `level = clamp(포인트기반단계 + bonus)` |
| `hint_used`, `hint_slot`, `hint_quiz`, `hint_solved` | **receiver** | receiver 가 비밀 마니또(giver)의 키워드에 대해 쓴 조커 |
| `final_guess_id`, `is_guess_correct` | **receiver** | receiver 가 "나를 섬긴 사람은 누구?" 로 지목한 사람. 정답 = `final_guess_id == giver_id` |

그래서 코드에서 참가자 P 의 두 체인은 이렇게 찾는다 (`views.ts`, `player.ts`):
- `giveChain` = `giver_id = P` → P 가 **섬기는 친구**(receiver)와 `hidden_quest`, 우편(`TO_TARGET` 발신)
- `recvChain` = `receiver_id = P` → P 의 **비밀 마니또**(giver)와 `unlocked_level`·조커·최종 추리·AI 질문 대상

> 컨셉을 바꿀 때 이 "한 행에 양쪽 정보를 섞은" 구조가 가장 큰 리팩터링 후보다([07 문서](07-concept-change-guide.md)).

## 4. mails 방향 의미 (`mail.ts`)

체인 `giver → receiver` 기준:

| direction | 보내는 사람 | 받는 사람 | 익명성 |
|---|---|---|---|
| `TO_TARGET` | giver (섬기는 쪽) | receiver (섬김받는 쪽) | 받는 쪽은 보낸 사람을 **모름** → "🎭 비밀 마니또" 로 표시 |
| `TO_MANITO` | receiver | giver (비밀 마니또) | giver 는 보낸 사람 **이름을 앎** |

참가자 P 입장: `toTarget`(내가 섬기는 친구에게 보낸 것) = giveChain+`TO_TARGET`, `toManito`(비밀 마니또에게 보낸 것) = recvChain+`TO_MANITO`, 받은 편지함 = recvChain+`TO_TARGET` + giveChain+`TO_MANITO`.

## 5. 삭제 연쇄(cascade)

세션 삭제 → 전부 삭제. 참가자 삭제 → 그 사람의 키워드·거짓말 순번·배팅·미션 제출·AI 질문·퀴즈·자리비움·**체인(양쪽)**·우편이 함께 삭제. 그래서 **게임 시작 후 참가자 삭제는 막혀 있다**(고리가 끊어짐, READY 에서만 가능). `final_guess_id` 는 `on delete set null`.

## 6. 마이그레이션

`supabase/migrations/` 가 정본(10개), `supabase/schema.sql` 은 **초기 DDL + 이후 마이그레이션을 이어붙인 누적본**. 클라우드 SQL Editor 에는 보통 `schema.sql` 전체를 붙여넣는다.

| 파일 | 내용 |
|---|---|
| `20260929000000_init.sql` | 핵심 테이블 8개, RLS, Realtime publication, `bump_revision`, 기본 세션 행 |
| `20260929000001_ai_questions.sql` | `ai_questions` |
| `20260929000002_bots.sql` | `participants.is_bot` |
| `20261003000000_v2.sql` | v2: 힌트 단계 0~5 제약, `photo_path`, `next_quiz_at`, `ai_questions.about`, `tmi_facts`, `tmi_quizzes`, `mails`, 사진 버킷 |
| `20261003000001_away.sql` | `away_periods` |
| `20261003000002_settings.sql` | `app_settings` |
| `20261003000003_tmi_blank_quiz.sql` | `tmi_facts.quiz`, `tmi_quizzes.kind/subject` |
| `20261003000004_mission_auto.sql` | `game_sessions.mission_auto/next_mission_at` |
| `20261003000005_ready.sql` | `participants.is_ready` |
| `20261003000006_reveal_delay.sql` | `game_sessions.tl_reveal_at` |

**검증한 것 (2026-12-02, 로컬)**
- `supabase db reset` 으로 위 10개를 **처음부터 순서대로** 적용 → 오류 없음.
- 그 위에 `schema.sql` 전체를 **다시 실행** → 오류 없음, 결과 스키마(컬럼 정의 해시)가 동일 → **`schema.sql` 은 재실행 안전**하고 마이그레이션과 같은 결과.

**알아둘 점**
- `schema.sql` 앞부분의 주석/정의는 옛 버전이다(예: `manito_chains.unlocked_level` 은 처음엔 `0~3` 체크였다가 v2 마이그레이션이 `0~5` 로 교체, `participants` 주석의 "관리자는 환경변수" 도 옛말). **이어붙인 뒤쪽 ALTER 가 최종**이다.
- 새 마이그레이션은 위 §8(02 문서)처럼 **파일 + schema.sql 끝**에 둘 다 추가한다.

## 7. 개인정보가 들어가는 곳

`participants`(이름, PIN 해시), `user_keywords`, `tmi_facts`(⚠️ 실제 인물 TMI), `tmi_quizzes`, `mission_submissions`(메모·**사진**), `mails`, `ai_questions`, Storage `mission-photos`. 컨셉 전환·재사용 전에 **보관/삭제 정책**을 정할 것 → [06 문서 §3](06-history-decisions-and-issues.md#3-알려진-문제와-위험-우선순위순).
