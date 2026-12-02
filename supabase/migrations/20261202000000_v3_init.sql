-- =====================================================================
-- 마니또 × 꼬리잡기 (v3) — Supabase PostgreSQL 초기 스키마
-- 신규 Supabase 프로젝트의 SQL Editor에 전체 붙여넣고 실행하세요. (재실행 안전)
--
-- 보안 모델
--   * 모든 테이블 RLS ON + 정책 없음 → anon/authenticated 키로는 읽기/쓰기 불가.
--   * 서버(Next.js Route Handler)만 service_role 키로 접근.
--   * 예외: game_sessions 는 비밀 정보가 없으므로 anon SELECT 허용 →
--     클라이언트가 Realtime 으로 "변경 신호(revision)"만 구독하고,
--     실제 개인화 데이터는 서버 API(/api/me/state)로 다시 가져옴.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. 앱 설정 (관리자 비밀번호 해시, 쿠키 서명 키, 관리자 로그인 잠금)
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. 게임 세션 (단일 행 운영: code = 'main')
-- ---------------------------------------------------------------------
create table if not exists public.game_sessions (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique default 'main',
  status          text not null default 'READY'
                  check (status in ('READY','ACTIVE','FINISHED')),
  revision        bigint not null default 0,
  active_game     text not null default 'NONE'
                  check (active_game in ('NONE','DANGEROUS_MANITO','JOSEPH_STOREHOUSE')),
  is_break_time   boolean not null default false,
  mission_auto    boolean not null default true,
  next_mission_at timestamptz,
  started_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. 참가자 (최대 15명, 이름 + 4자리 PIN, 진행자 is_host, 꼬리잡기 팀 team_leader_id)
-- ---------------------------------------------------------------------
create table if not exists public.participants (
  id                         uuid primary key default gen_random_uuid(),
  session_id                 uuid not null references public.game_sessions(id) on delete cascade,
  name                       text not null check (char_length(name) between 1 and 20),
  pin_hash                   text not null,
  selfie_path                text,
  is_ready                   boolean not null default false,
  is_bot                     boolean not null default false,
  is_host                    boolean not null default false,
  team_leader_id             uuid references public.participants(id) on delete set null,
  failed_pin_attempts        int not null default 0,
  locked_until               timestamptz,
  -- AI 질문권 · 꼬리잡기 밸런스 · 아이템 버프/디버프
  ai_credits                 int not null default 3 check (ai_credits >= 0),
  fail_count                 int not null default 0 check (fail_count >= 0),
  guess_cooldown_until       timestamptz,
  immune_until               timestamptz,
  cloaked_until              timestamptz,
  required_hints_delta       int not null default 0,
  radar_detect_until         timestamptz,
  hide_fail_alert_once       boolean not null default false,
  mission_boost_until        timestamptz,
  extra_cooldown_penalty_min int not null default 0 check (extra_cooldown_penalty_min >= 0),
  next_quiz_at               timestamptz,
  next_photo_mission_at      timestamptz,
  created_at                 timestamptz not null default now(),
  unique (session_id, name)
);
create index if not exists participants_session_idx on public.participants (session_id);

-- ---------------------------------------------------------------------
-- 4. 프로필 답변 (총 11문항: 0=나이대 기본정보[덱 제외], 1~10=가챠 힌트 카드용 10문항)
-- ---------------------------------------------------------------------
create table if not exists public.profile_answers (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.game_sessions(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  question_index  int not null check (question_index between 0 and 10),
  answer          text not null check (char_length(answer) between 1 and 100),
  updated_at      timestamptz not null default now(),
  unique (participant_id, question_index)
);
create index if not exists profile_answers_session_idx on public.profile_answers (session_id, participant_id);

-- ---------------------------------------------------------------------
-- 5. 마니또 고리 (giver → receiver, 꼬리잡기 종속 시 재연결)
-- ---------------------------------------------------------------------
create table if not exists public.manito_links (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.game_sessions(id) on delete cascade,
  position    int not null,
  giver_id    uuid not null references public.participants(id) on delete cascade,
  receiver_id uuid not null references public.participants(id) on delete cascade,
  status      text not null default 'ACTIVE'
              check (status in ('ACTIVE','CAPTURED','REASSIGNED')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists manito_links_session_status_idx on public.manito_links (session_id, status);

-- ---------------------------------------------------------------------
-- 6. 꼬리잡기 지목 시도 로그
-- ---------------------------------------------------------------------
create table if not exists public.capture_logs (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.game_sessions(id) on delete cascade,
  catcher_id       uuid not null references public.participants(id) on delete cascade,
  guessed_id       uuid not null references public.participants(id) on delete cascade,
  actual_manito_id uuid references public.participants(id) on delete set null,
  result           text not null check (result in ('SUCCESS','WRONG','IMMUNE_BLOCKED')),
  cooldown_min     int not null default 0,
  created_at       timestamptz not null default now()
);
create index if not exists capture_logs_session_idx on public.capture_logs (session_id, created_at desc);

-- ---------------------------------------------------------------------
-- 7. 유한 덱 힌트 카드 (참가자 수 × 10장, 15명 기준 유일 150장 고정)
--    owner_id가 NULL이면 공용 가챠 덱에 남아있는 카드
-- ---------------------------------------------------------------------
create table if not exists public.hint_cards (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.game_sessions(id) on delete cascade,
  subject_id     uuid not null references public.participants(id) on delete cascade,
  question_index int not null check (question_index between 1 and 10),
  owner_id       uuid references public.participants(id) on delete set null,
  acquired_via   text not null default 'DECK'
                 check (acquired_via in ('DECK','GACHA','TRADE','CAPTURE','ITEM','BABYLON')),
  is_team_badge  boolean not null default false,
  updated_at     timestamptz not null default now(),
  unique (session_id, subject_id, question_index)
);
create index if not exists hint_cards_owner_idx on public.hint_cards (session_id, owner_id);

-- ---------------------------------------------------------------------
-- 8. 대기 보상 선택함 (일반/특수 미션, 미니게임 우승 → 아이템 뽑기 vs 힌트 뽑기 택1)
-- ---------------------------------------------------------------------
create table if not exists public.pending_rewards (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.game_sessions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  tier           text not null check (tier in ('GENERAL','SPECIAL','WINNER')),
  source_label   text not null,
  claimed_at     timestamptz,
  chosen_type    text check (chosen_type in ('ITEM','HINT')),
  result_json    jsonb,
  created_at     timestamptz not null default now()
);
create index if not exists pending_rewards_participant_idx on public.pending_rewards (participant_id, claimed_at);

-- ---------------------------------------------------------------------
-- 9. 성경 테마 아이템 인벤토리 (SR 5 + R 5 + N 10 = 20종)
-- ---------------------------------------------------------------------
create table if not exists public.player_items (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  owner_id   uuid not null references public.participants(id) on delete cascade,
  item_code  text not null,
  grade      text not null check (grade in ('SR','R','N')),
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists player_items_owner_idx on public.player_items (owner_id, used_at);

-- ---------------------------------------------------------------------
-- 10. 1:1 힌트 카드 맞교환 (단방향 전송 불가, 양쪽 카드 모두 NOT NULL)
-- ---------------------------------------------------------------------
create table if not exists public.trade_offers (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references public.game_sessions(id) on delete cascade,
  from_id           uuid not null references public.participants(id) on delete cascade,
  to_id             uuid not null references public.participants(id) on delete cascade,
  offered_card_id   uuid not null references public.hint_cards(id) on delete cascade,
  requested_card_id uuid not null references public.hint_cards(id) on delete cascade,
  status            text not null default 'PENDING'
                    check (status in ('PENDING','ACCEPTED','REJECTED','CANCELLED')),
  created_at        timestamptz not null default now(),
  resolved_at       timestamptz,
  check (from_id <> to_id),
  check (offered_card_id <> requested_card_id)
);
create index if not exists trade_offers_session_status_idx on public.trade_offers (session_id, status);

-- ---------------------------------------------------------------------
-- 11. 1:1 협상 메신저 & 알림
-- ---------------------------------------------------------------------
create table if not exists public.direct_messages (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  from_id    uuid not null references public.participants(id) on delete cascade,
  to_id      uuid not null references public.participants(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index if not exists direct_messages_session_idx on public.direct_messages (session_id, created_at desc);

create table if not exists public.notifications (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.game_sessions(id) on delete cascade,
  recipient_id uuid references public.participants(id) on delete cascade, -- NULL = 전체 공지
  kind         text not null,
  message      text not null,
  is_read      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on public.notifications (session_id, recipient_id, created_at desc);

-- ---------------------------------------------------------------------
-- 12. 2계층 자동화 미션: 일반 미션(상식·성경 OX/객관식) & 특수 미션(사진 AI 판정)
-- ---------------------------------------------------------------------
create table if not exists public.general_quizzes (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.game_sessions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  quiz_key       text not null,
  category       text not null check (category in ('COMMON','BIBLE')),
  kind           text not null check (kind in ('OX','CHOICE')),
  question       text not null,
  options        jsonb not null,
  answer_index   int not null check (answer_index between 0 and 3),
  expires_at     timestamptz not null,
  answered_at    timestamptz,
  chosen_index   int,
  is_correct     boolean,
  created_at     timestamptz not null default now()
);
create unique index if not exists general_quizzes_one_pending
  on public.general_quizzes (participant_id) where answered_at is null;
create index if not exists general_quizzes_session_idx on public.general_quizzes (session_id, participant_id);

create table if not exists public.photo_missions (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.game_sessions(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  mission_code    text not null,
  requires_target boolean not null default false,
  opened_at       timestamptz not null default now(),
  deadline_at     timestamptz not null,
  photo_path      text,
  status          text not null default 'OPEN'
                  check (status in ('OPEN','PASSED','REJECTED','APPEALED')),
  ai_reason       text,
  ai_comment      text,
  submitted_at    timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists photo_missions_participant_idx on public.photo_missions (session_id, participant_id, opened_at desc);

-- ---------------------------------------------------------------------
-- 13. AI 질문 기록 & 자리비움
-- ---------------------------------------------------------------------
create table if not exists public.ai_questions (
  id                uuid primary key default gen_random_uuid(),
  session_id        uuid not null references public.game_sessions(id) on delete cascade,
  participant_id    uuid not null references public.participants(id) on delete cascade,
  mode              text not null default 'DEDUCTION'
                    check (mode in ('DEDUCTION','COMPARE','DEFENSE')),
  compare_target_id uuid references public.participants(id) on delete set null,
  question          text not null,
  verdict           text not null check (verdict in ('YES','NO','PARTLY','UNKNOWN')),
  answer            text not null,
  created_at        timestamptz not null default now()
);
create index if not exists ai_questions_participant_idx on public.ai_questions (participant_id, created_at desc);

create table if not exists public.away_periods (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.game_sessions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  started_at     timestamptz not null default now(),
  ended_at       timestamptz,
  set_by         text not null default 'SELF' check (set_by in ('SELF','ADMIN'))
);
create unique index if not exists away_periods_one_open
  on public.away_periods (participant_id) where ended_at is null;

-- ---------------------------------------------------------------------
-- 14. 미니게임 1: 위험한 마니또 (dm_*)
-- ---------------------------------------------------------------------
create table if not exists public.dm_rounds (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.game_sessions(id) on delete cascade,
  round_no            int not null default 1,
  phase               text not null default 'SETUP'
                      check (phase in ('SETUP','PLAYING','VOTING','GAME_OVER')),
  first_questioner_id uuid references public.participants(id) on delete set null,
  winner_id           uuid references public.participants(id) on delete set null,
  last_toast          text,
  started_at          timestamptz not null default now(),
  playing_started_at  timestamptz
);
create index if not exists dm_rounds_session_idx on public.dm_rounds (session_id, round_no desc);

create table if not exists public.dm_players (
  id               uuid primary key default gen_random_uuid(),
  round_id         uuid not null references public.dm_rounds(id) on delete cascade,
  participant_id   uuid not null references public.participants(id) on delete cascade,
  target_id        uuid not null references public.participants(id) on delete cascade,
  forbidden_word   text,
  forbidden_action text,
  submitted_at     timestamptz,
  yellow_cards     int not null default 0 check (yellow_cards between 0 and 2),
  is_out           boolean not null default false,
  out_reason       text check (out_reason in ('WORD','ACTION')),
  out_at           timestamptz,
  unique (round_id, participant_id)
);

create table if not exists public.dm_votes (
  id           uuid primary key default gen_random_uuid(),
  round_id     uuid not null references public.dm_rounds(id) on delete cascade,
  accuser_id   uuid not null references public.participants(id) on delete cascade,
  accused_id   uuid not null references public.participants(id) on delete cascade,
  kind         text not null check (kind in ('WORD','ACTION')),
  vote_ends_at timestamptz not null,
  status       text not null default 'OPEN' check (status in ('OPEN','PASSED','REJECTED')),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);
create unique index if not exists dm_votes_one_open
  on public.dm_votes (round_id) where status = 'OPEN';

create table if not exists public.dm_vote_ballots (
  vote_id    uuid not null references public.dm_votes(id) on delete cascade,
  voter_id   uuid not null references public.participants(id) on delete cascade,
  approve    boolean not null,
  created_at timestamptz not null default now(),
  primary key (vote_id, voter_id)
);

-- ---------------------------------------------------------------------
-- 15. 미니게임 2: 요셉의 창고 (js_*)
-- ---------------------------------------------------------------------
create table if not exists public.js_games (
  id                       uuid primary key default gen_random_uuid(),
  session_id               uuid not null references public.game_sessions(id) on delete cascade,
  game_no                  int not null default 1,
  scenario_set             text not null default 'A' check (scenario_set in ('A','B','C')),
  round_no                 int not null default 1 check (round_no between 1 and 6),
  phase                    text not null default 'SHOP'
                           check (phase in ('SHOP','NEGOTIATION','INVEST','RESULT','GAME_OVER')),
  phase_ends_at            timestamptz,
  revelation_buyer_team_id uuid,
  revelation_announced_at  timestamptz,
  winner_team_id           uuid,
  created_at               timestamptz not null default now()
);
create index if not exists js_games_session_idx on public.js_games (session_id, game_no desc);

create table if not exists public.js_teams (
  id                uuid primary key default gen_random_uuid(),
  game_id           uuid not null references public.js_games(id) on delete cascade,
  house_name        text not null,
  member_count      int not null default 0,
  initial_bonus     int not null default 0,
  cash              int not null default 1000 check (cash >= 0),
  alloc_wheat       int not null default 0 check (alloc_wheat >= 0),
  alloc_livestock   int not null default 0 check (alloc_livestock >= 0),
  alloc_oil         int not null default 0 check (alloc_oil >= 0),
  alloc_wine        int not null default 0 check (alloc_wine >= 0),
  is_confirmed      boolean not null default false,
  confirmed_voters  jsonb not null default '[]'::jsonb,
  last_round_profit jsonb,
  version           int not null default 0
);
create index if not exists js_teams_game_idx on public.js_teams (game_id);

create table if not exists public.js_members (
  game_id        uuid not null references public.js_games(id) on delete cascade,
  team_id        uuid not null references public.js_teams(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  primary key (game_id, participant_id)
);

create table if not exists public.js_purchases (
  id           uuid primary key default gen_random_uuid(),
  game_id      uuid not null references public.js_games(id) on delete cascade,
  round_no     int not null check (round_no between 1 and 6),
  team_id      uuid not null references public.js_teams(id) on delete cascade,
  buyer_id     uuid references public.participants(id) on delete set null,
  level        int not null check (level between 1 and 3),
  cost         int not null default 0,
  content_text text not null,
  created_at   timestamptz not null default now()
);
create index if not exists js_purchases_game_round_idx on public.js_purchases (game_id, round_no, team_id);

create table if not exists public.js_memos (
  id         uuid primary key default gen_random_uuid(),
  game_id    uuid not null references public.js_games(id) on delete cascade,
  round_no   int not null check (round_no between 1 and 6),
  team_id    uuid not null references public.js_teams(id) on delete cascade,
  author_id  uuid not null references public.participants(id) on delete cascade,
  tags       jsonb not null default '[]'::jsonb,
  body       text not null default '',
  is_shared  boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists js_memos_game_team_idx on public.js_memos (game_id, team_id, created_at desc);

-- ---------------------------------------------------------------------
-- 16. RPC 함수 (service_role 전용)
-- ---------------------------------------------------------------------
create or replace function public.bump_revision(p_session uuid)
returns void language sql security definer set search_path = public as $$
  update public.game_sessions
     set revision = revision + 1, updated_at = now()
   where id = p_session;
$$;
revoke all on function public.bump_revision(uuid) from public, anon, authenticated;
grant execute on function public.bump_revision(uuid) to service_role;

-- 1:1 힌트 카드 맞교환 원자적 스왑 RPC
create or replace function public.accept_hint_trade(p_trade_id uuid, p_accepter_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_trade record;
  v_offered_owner uuid;
  v_requested_owner uuid;
begin
  select * into v_trade
    from public.trade_offers
   where id = p_trade_id
     and to_id = p_accepter_id
     and status = 'PENDING'
     for update;

  if not found then
    return false;
  end if;

  select owner_id into v_offered_owner from public.hint_cards where id = v_trade.offered_card_id for update;
  select owner_id into v_requested_owner from public.hint_cards where id = v_trade.requested_card_id for update;

  if v_offered_owner <> v_trade.from_id or v_requested_owner <> v_trade.to_id then
    update public.trade_offers set status = 'CANCELLED', resolved_at = now() where id = p_trade_id;
    return false;
  end if;

  update public.hint_cards
     set owner_id = v_trade.to_id, acquired_via = 'TRADE', is_team_badge = false, updated_at = now()
   where id = v_trade.offered_card_id;

  update public.hint_cards
     set owner_id = v_trade.from_id, acquired_via = 'TRADE', is_team_badge = false, updated_at = now()
   where id = v_trade.requested_card_id;

  update public.trade_offers
     set status = 'ACCEPTED', resolved_at = now()
   where id = p_trade_id;

  -- 교환된 카드가 걸린 다른 대기 거래 자동 취소
  update public.trade_offers
     set status = 'CANCELLED', resolved_at = now()
   where status = 'PENDING'
     and id <> p_trade_id
     and (offered_card_id in (v_trade.offered_card_id, v_trade.requested_card_id)
       or requested_card_id in (v_trade.offered_card_id, v_trade.requested_card_id));

  return true;
end;
$$;
revoke all on function public.accept_hint_trade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_hint_trade(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------
-- 17. RLS (모든 테이블 활성화, 정책 없음 — 예외: game_sessions 신호 SELECT)
-- ---------------------------------------------------------------------
alter table public.app_settings    enable row level security;
alter table public.game_sessions   enable row level security;
alter table public.participants    enable row level security;
alter table public.profile_answers enable row level security;
alter table public.manito_links    enable row level security;
alter table public.capture_logs    enable row level security;
alter table public.hint_cards      enable row level security;
alter table public.pending_rewards enable row level security;
alter table public.player_items    enable row level security;
alter table public.trade_offers    enable row level security;
alter table public.direct_messages enable row level security;
alter table public.notifications   enable row level security;
alter table public.general_quizzes enable row level security;
alter table public.photo_missions  enable row level security;
alter table public.ai_questions    enable row level security;
alter table public.away_periods    enable row level security;
alter table public.dm_rounds       enable row level security;
alter table public.dm_players      enable row level security;
alter table public.dm_votes        enable row level security;
alter table public.dm_vote_ballots enable row level security;
alter table public.js_games        enable row level security;
alter table public.js_teams        enable row level security;
alter table public.js_members      enable row level security;
alter table public.js_purchases    enable row level security;
alter table public.js_memos        enable row level security;

drop policy if exists "public read session signal" on public.game_sessions;
create policy "public read session signal" on public.game_sessions
  for select to anon, authenticated using (true);

-- Realtime publication 등록 (재실행 안전)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'game_sessions'
  ) then
    alter publication supabase_realtime add table public.game_sessions;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 18. Storage 버킷 (비공개, 10MB, 이미지만) & 기본 세션 시드
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('party-photos', 'party-photos', false, 10485760, array['image/*'])
on conflict (id) do nothing;

insert into public.game_sessions (code) values ('main')
on conflict (code) do nothing;
