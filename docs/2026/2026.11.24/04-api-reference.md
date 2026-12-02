# 04. API 레퍼런스 (39개 라우트)

> 이 문서가 `docs/2026/2026.09.29/api-contract.md`(append-only 기록, 일부 낡음)를 대체한다.
> **응답 타입의 정본은 `src/lib/types.ts`**, 입력 검증의 정본은 각 서비스 코드다.

## 공통 규칙

- 요청/응답은 JSON. 클라이언트는 `api<T>(path, body?)` (`src/lib/client/api.ts`) — body 가 없으면 GET, 있으면 POST.
- 성공: `200` + 본문(없으면 `{ ok: true }`). 모든 응답에 `Cache-Control: no-store`.
- 실패: `{ "error": "사용자에게 보여줘도 되는 한국어 메시지", …추가필드 }` + 상태코드:

| 코드 | 의미 |
|---|---|
| 400 | 입력 형식/범위 오류 |
| 401 | 로그인 필요, PIN 불일치, 관리자 세션 만료(비밀번호 변경 포함) |
| 403 | 게임 시작 후 새 이름 가입 |
| 409 | 현재 상태에서 불가(단계 불일치, 이미 처리됨, 경합에서 짐). 시작 시 미준비자는 `missing: string[]` 동봉 |
| 429 | PIN 5회 오류 잠김, 질문/우편 횟수 소진 |
| 500 | 서버 오류. 환경변수 누락이면 **변수 이름이 포함된 메시지**(`ConfigError`) |
| 502 / 503 | AI 응답 실패 / `GEMINI_API_KEY` 없음 |

인증 쿠키: 참가자 `mp_session`(7일), 호스트 `mp_admin`(24시간). 표의 **인증** 열: `—` 없음, `참가자`, `호스트`.

## 1. 참가자

| 메서드 · 경로 | 인증 | 입력 | 응답 / 비고 |
|---|---|---|---|
| `POST /api/auth/join` | — | `{name 1~20자, pin "0000"~"9999"}` | `{ok, participantId}` + 쿠키. 이름이 있으면 PIN 검증(로그인), 없으면 **READY 일 때만** 신규 등록. 5회 오류 시 5분 잠금(429) |
| `POST /api/auth/logout` | — | — | `{ok}` |
| `GET /api/me/state` | 참가자 | — | `ParticipantState`. ⚠️ **스케줄러(퀴즈/미션/공개)를 실행하는 쓰기 동반 GET** |
| `POST /api/me/keywords` | 참가자 | `{keywords: [s,s,s]}` 각 1~30자 | READY 에서만. 저장하면 **준비 상태가 해제**됨 |
| `POST /api/me/ready` | 참가자 | `{ready: boolean}` | READY 에서만. 준비하려면 키워드 3개가 저장돼 있어야 함(409) |
| `POST /api/me/lie-turn` | 참가자 | `{lieTurn 1~4}` | 거짓·진실 타이머가 **IDLE** 일 때만(409) |
| `POST /api/me/mission/upload-url` | 참가자 | `{contentType}` (jpeg/png/webp/heic/heif/gif) | `{bucket, path, token}` 1회용 서명 업로드. ACTIVE 에서만. 클라이언트는 `uploadMissionPhoto(file)` 사용 |
| `POST /api/me/mission` | 참가자 | `{slot 1~8, note? ≤300, photoPath?}` | 메모 또는 사진 필수(400). `photoPath` 는 본인 접두사여야 함. **내 개인 마감**(자리비움 반영) 전·미승인일 때만. 재제출하면 PENDING 으로 초기화 |
| `POST /api/me/joker/start` | 참가자 | — | `JokerQuizView {question, options[4]}`. 미답이면 **같은 퀴즈 재반환**, 이미 풀었으면 409. 비밀 마니또의 잠긴 키워드 대상 |
| `POST /api/me/joker/answer` | 참가자 | `{optionIndex 0~3}` | `{correct, hint: string\|null}` (1회) |
| `POST /api/me/quiz/answer` | 참가자 | `{quizId, optionIndex 0~3}` | `{correct, correctAnswer, score}`. 이미 답함/시간 초과(5초 유예)면 409. 정답이면 힌트 포인트 +1 |
| `POST /api/me/mail/send` | 참가자 | `{to:"TARGET"\|"MANITO", question 2~200}` | `TARGET`=내가 섬기는 친구(익명 발신), `MANITO`=비밀 마니또(이름 공개). 방향별 3개, 초과 시 429 |
| `POST /api/me/mail/answer` | 참가자 | `{mailId, answer 1~300}` | 받은 사람만, 1회(409) |
| `POST /api/me/ask` | 참가자 | `{question 2~100}` | `AskResult {about:"MANITO", question, verdict, answer, createdAt, remaining}`. 비밀 마니또 전용(`about` 파라미터는 폐지). 잠긴 키워드가 드러난 답은 `UNKNOWN`+거절문, **횟수 미차감**, 저장 안 됨 |
| `POST /api/me/bet` | 참가자 | `{faction:"LIBERAL"\|"FASCIST", prediction:"WIN"\|"LOSE"}` | 배팅이 **OPEN** 일 때만(409) |
| `POST /api/me/guess` | 참가자 | `{participantId}` | **GUESSING** 에서만. "나를 섬긴 비밀 마니또" 지목, 변경 가능, 본인 불가(400) |
| `POST /api/me/away` | 참가자 | `{away: boolean}` | ACTIVE/GUESSING 에서만. 설정 시 대기 퀴즈 삭제, 복귀 시 퀴즈 재예약 |

## 2. 호스트

| 메서드 · 경로 | 인증 | 입력 | 응답 / 비고 |
|---|---|---|---|
| `GET /api/admin/status` | — | — | `{needsSetup}` — DB·환경변수 어디에도 비밀번호가 없으면 true |
| `POST /api/admin/setup` | — | `{password 4~100}` | `needsSetup` 일 때만(아니면 409). 설정 + 즉시 로그인 |
| `POST /api/admin/login` | — | `{password}` | 쿠키 발급. ⚠️ **시도 횟수 제한 없음** |
| `POST /api/admin/logout` | — | — | — |
| `POST /api/admin/password` | 호스트 | `{currentPassword, newPassword 4~100}` | 변경 즉시 **다른 기기 관리자 세션 무효화**, 현재 기기는 새 쿠키 |
| `GET /api/admin/state` | 호스트 | — | `AdminState` (사진 서명 URL 포함, 스케줄러 실행) |
| `POST /api/admin/session` | 호스트 | `{action:"start", force?}` \| `{action:"guessing"\|"finish"\|"back-to-active"}` \| `{action:"reset", confirm:"RESET", keepParticipants?}` | start: 4명↑·전원 준비(미준비 시 409+`missing`, `force` 로 강행). 허용 전이는 [01 §2](01-product-and-rules.md#2-게임-상태-머신) |
| `POST /api/admin/participant/remove` | 호스트 | `{participantId}` | **READY 에서만** |
| `POST /api/admin/timer` | 호스트 | `{action:"start", durationSec 10~10800}` \| `{action:"pause"\|"resume"\|"end"\|"reset"\|"reveal"\|"hide"}` | `end` 는 5분 뒤 자동 공개 예약, `reveal` 은 즉시 공개 |
| `POST /api/admin/mission/save` | 호스트 | `{slot 1~8, title 1~60, description ≤500}` | — |
| `POST /api/admin/mission/open` | 호스트 | `{slot, durationMin 1~720}` | 지금부터 N분 뒤 마감 |
| `POST /api/admin/mission/close` | 호스트 | `{slot}` | 즉시 마감(오픈된 슬롯만) |
| `POST /api/admin/mission/auto` | 호스트 | `{enabled: boolean}` \| `{action:"open-next"}` | 자동 오픈 켜기/끄기(켤 때 다음 예약 25~35분 후) / 다음 미오픈 슬롯을 지금 열기 |
| `POST /api/admin/submission/review` | 호스트 | `{submissionId, decision:"APPROVED"\|"REJECTED"\|"PENDING"}` | 제출자 힌트 포인트·해금 단계 자동 재계산 |
| `POST /api/admin/chain/unlock` | 호스트 | `{chainId, level 0~5}` | receiver 의 힌트 단계 수동 보정(`unlock_bonus`) |
| `POST /api/admin/bet` | 호스트 | `{action:"open"\|"lock"}` \| `{action:"result", winningFaction}` | — |
| `POST /api/admin/tmi` | 호스트 | `{text}` \| `{preset:"notion"}` | TMI **전체 교체**. 형식은 [03](03-data-model.md)·`parseTmiText` 참고(JSON / `이름: TMI` / `이름 \| TMI` / 탭). 응답 `{ok, factCount, quizCount}` |
| `POST /api/admin/quiz` | 호스트 | `{action:"send-now"}` | 모든 참가자의 `next_quiz_at` 을 지금으로 → 다음 조회 때 출제 |
| `POST /api/admin/away` | 호스트 | `{participantId, away: boolean}` | 참가자 대신 자리비움/복귀 |
| `POST /api/admin/test/bots` | 호스트 | `{action:"add", count 1~10}` \| `{action:"remove"}` | 🧪 READY 에서만 |
| `POST /api/admin/test/act` | 호스트 | — | 🧪 `{ok, summary}` 봇 전원이 현재 단계 행동(ACTIVE/GUESSING) |
| `POST /api/admin/test/impersonate` | 호스트 | `{participantId}` | 🧪 **봇만** 가능(아니면 409). 참가자 쿠키를 그 봇으로 발급 |

## 3. 상태 객체 개요 (정본: `src/lib/types.ts`)

**`ParticipantState`** — `serverNow`, `revision`, `session{status, participantCount, startedAt, readyCount}`, `roster[]`(이름 목록, 셔플 연출용), `me{id,name,keywords[],lieTurn,isReady,awaySince}`, `keywordSlots[]`, **`target`**(내가 섬기는 친구: id·이름·키워드), **`manito`**(비밀 마니또: unlockedLevel/maxLevel, hints[5], points, pointSources, nextUnlockAt — **정체 없음**), `missions[]`(오픈된 것만; `myDeadline`·`graceSec`·`isActive`·내 제출·`photoUrl`), `approvedMissionCount`, `joker`, `ask`, `quiz{pending, score, answered}`, `mailbox{limit, toTarget, toManito, inbox, unansweredCount}`, `truthLie{timer{…, revealAt}, reveal}`, `bet`, `guess`, `ending`.

**`AdminState`** — `session{status, startedAt, readyCount, missionAuto, nextMissionAt, minParticipants, canStart}`, `participants[]`(준비·키워드 수·거짓순번·배팅·추리·퀴즈점수·자리비움·봇), `missions[8]`, `submissions[]`(사진 서명 URL), `chains[]`(매칭 전체 — 호스트 콘솔에선 기본 접힘), `truthLie{timer, reveal}`, `bets`, `unlockThresholds`, `maxHintLevel`, `tmi{factCount, quizCount, subjects[{name,count,matched,matchedName}]}`, `quiz{pending/answered/correct}`, `botCount`.

**비밀 보호 규칙**: `ParticipantState` 어디에도 비밀 마니또의 이름·ID 가 들어가지 않는다(엔딩 `FINISHED` 에서만 `ending.mySecretManito`). 스모크가 `roster`(전원 이름 목록)를 제외하고 JSON 전체에서 이름/ID 부재를 검사한다.
