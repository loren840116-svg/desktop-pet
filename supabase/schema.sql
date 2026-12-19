-- 桌面寵物 連線版 (v2) — Supabase schema
-- Every app signs in anonymously. Two people pair by each entering the other's 6-letter code.
-- Paired people can see each other's pet status and send each other events (visits, pets, letters, games).

-- ---------- tables ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  code       text unique not null,
  dog        text not null default 'white' check (dog in ('white', 'bell')),
  mood       int  not null default 80 check (mood between 0 and 100),
  dirt       int  not null default 0  check (dirt between 0 and 100),
  hat_until  timestamptz,
  last_seen  timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.pair_requests (
  from_id    uuid not null references public.profiles(id) on delete cascade,
  to_id      uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id)
);

create table if not exists public.pairs (
  a          uuid not null references public.profiles(id) on delete cascade,
  b          uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

create table if not exists public.pair_tries (
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists pair_tries_user_at on public.pair_tries (user_id, at);

create table if not exists public.events (
  id         bigint generated always as identity primary key,
  from_id    uuid not null references public.profiles(id) on delete cascade,
  to_id      uuid not null references public.profiles(id) on delete cascade,
  kind       text not null,
  payload    jsonb not null default '{}'::jsonb check (pg_column_size(payload) < 4000),
  seen       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists events_inbox on public.events (to_id, seen, created_at);

create table if not exists public.rps_moves (
  game       uuid not null,
  round      int  not null check (round between 1 and 9),
  player     uuid not null references public.profiles(id) on delete cascade,
  move       text not null check (move in ('rock', 'paper', 'scissors')),
  created_at timestamptz not null default now(),
  primary key (game, round, player)
);

create table if not exists public.quiz_answers (
  quiz       uuid not null,
  player     uuid not null references public.profiles(id) on delete cascade,
  qset       int[] not null,
  self       int[] not null,
  guess      int[] not null,
  created_at timestamptz not null default now(),
  primary key (quiz, player),
  check (cardinality(qset) between 1 and 10 and cardinality(self) = cardinality(qset) and cardinality(guess) = cardinality(qset))
);

-- ---------- helpers ----------
create or replace function public.is_paired(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pairs where a = least(x, y) and b = greatest(x, y));
$$;

-- ---------- row level security ----------
alter table public.profiles      enable row level security;
alter table public.pair_requests enable row level security;
alter table public.pairs         enable row level security;
alter table public.pair_tries    enable row level security;
alter table public.events        enable row level security;
alter table public.rps_moves     enable row level security;
alter table public.quiz_answers  enable row level security;

drop policy if exists "see own or partner" on public.profiles;
create policy "see own or partner" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_paired(id, auth.uid()));
drop policy if exists "update own" on public.profiles;
create policy "update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "see my requests" on public.pair_requests;
create policy "see my requests" on public.pair_requests for select to authenticated
  using (from_id = auth.uid() or to_id = auth.uid());

drop policy if exists "see my pair" on public.pairs;
create policy "see my pair" on public.pairs for select to authenticated
  using (a = auth.uid() or b = auth.uid());

drop policy if exists "read my events" on public.events;
create policy "read my events" on public.events for select to authenticated
  using (to_id = auth.uid() or from_id = auth.uid());
drop policy if exists "send to partner" on public.events;
create policy "send to partner" on public.events for insert to authenticated
  with check (from_id = auth.uid() and public.is_paired(from_id, to_id)
              and kind in ('visit', 'pet', 'hug', 'letter', 'rps_invite', 'rps_accept', 'rps_cancel', 'quiz_invite'));
drop policy if exists "mark seen" on public.events;
create policy "mark seen" on public.events for update to authenticated
  using (to_id = auth.uid()) with check (to_id = auth.uid());
-- rps_moves, quiz_answers, pair_tries: no policies → only reachable through the functions below

-- column-level limits: profiles can only change pet status; events can only be marked seen
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (dog, mood, dirt, hat_until, last_seen) on public.profiles to authenticated;
revoke update on public.events from anon, authenticated;
grant select, insert on public.events to authenticated;
grant update (seen) on public.events to authenticated;
revoke all on public.pairs, public.pair_requests, public.pair_tries, public.rps_moves, public.quiz_answers from anon;
grant select on public.pairs, public.pair_requests to authenticated;

-- ---------- functions (the only way to create profiles, pair, play) ----------
create or replace function public.ensure_profile(p_dog text default 'white') returns public.profiles
language plpgsql security definer set search_path = public as $$
declare r profiles; c text; tries int := 0;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into r from profiles where id = auth.uid();
  if found then return r; end if;
  loop
    c := '';
    for j in 1..6 loop c := c || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1); end loop;
    begin
      insert into profiles (id, code, dog) values (auth.uid(), c, coalesce(nullif(p_dog, ''), 'white')) returning * into r;
      return r;
    exception when unique_violation then
      tries := tries + 1; if tries > 20 then raise; end if;
    end;
  end loop;
end $$;

-- Each side enters the other's code. Returns 'waiting' until both have, then 'paired'.
create or replace function public.pair_with_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); other profiles;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if (select count(*) from pair_tries where user_id = me and at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_tries';
  end if;
  insert into pair_tries (user_id) values (me);
  select * into other from profiles where code = upper(trim(p_code));
  if not found then raise exception 'code_not_found'; end if;
  if other.id = me then raise exception 'own_code'; end if;
  if is_paired(me, other.id) then return jsonb_build_object('status', 'paired', 'partner', other.id); end if;
  insert into pair_requests (from_id, to_id) values (me, other.id) on conflict do nothing;
  if exists (select 1 from pair_requests where from_id = other.id and to_id = me) then
    -- one partner at a time
    delete from pairs where a in (me, other.id) or b in (me, other.id);
    insert into pairs (a, b) values (least(me, other.id), greatest(me, other.id)) on conflict do nothing;
    delete from pair_requests where from_id in (me, other.id) or to_id in (me, other.id);
    return jsonb_build_object('status', 'paired', 'partner', other.id);
  end if;
  return jsonb_build_object('status', 'waiting');
end $$;

create or replace function public.unpair() returns void
language sql security definer set search_path = public as $$
  delete from pairs where a = auth.uid() or b = auth.uid();
  delete from pair_requests where from_id = auth.uid() or to_id = auth.uid();
$$;

-- rock-paper-scissors: a move stays hidden until both players of that round have played
create or replace function public.rps_reveal(p_game uuid, p_round int, p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mine text; theirs text;
begin
  if not is_paired(auth.uid(), p_partner) then raise exception 'not_paired'; end if;
  select move into mine   from rps_moves where game = p_game and round = p_round and player = auth.uid();
  select move into theirs from rps_moves where game = p_game and round = p_round and player = p_partner;
  return jsonb_build_object('round', p_round, 'mine', mine, 'theirs', case when mine is null then null else theirs end);
end $$;

create or replace function public.rps_play(p_game uuid, p_round int, p_move text, p_partner uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_paired(auth.uid(), p_partner) then raise exception 'not_paired'; end if;
  insert into rps_moves (game, round, player, move) values (p_game, p_round, auth.uid(), p_move) on conflict do nothing;
  insert into events (from_id, to_id, kind, payload)
    values (auth.uid(), p_partner, 'rps_moved', jsonb_build_object('game', p_game, 'round', p_round));
  return rps_reveal(p_game, p_round, p_partner);
end $$;

-- 默契大考驗: both answer the same questions about themselves and guess the other's answers
create or replace function public.quiz_result(p_quiz uuid, p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m quiz_answers; t quiz_answers;
begin
  if not is_paired(auth.uid(), p_partner) then raise exception 'not_paired'; end if;
  select * into m from quiz_answers where quiz = p_quiz and player = auth.uid();
  select * into t from quiz_answers where quiz = p_quiz and player = p_partner;
  if m.quiz is null or t.quiz is null then return jsonb_build_object('done', false, 'submitted', m.quiz is not null); end if;
  return jsonb_build_object('done', true, 'qset', m.qset,
    'mine', jsonb_build_object('self', m.self, 'guess', m.guess),
    'theirs', jsonb_build_object('self', t.self, 'guess', t.guess));
end $$;

create or replace function public.quiz_submit(p_quiz uuid, p_partner uuid, p_qset int[], p_self int[], p_guess int[]) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_paired(auth.uid(), p_partner) then raise exception 'not_paired'; end if;
  insert into quiz_answers (quiz, player, qset, self, guess) values (p_quiz, auth.uid(), p_qset, p_self, p_guess)
    on conflict (quiz, player) do nothing;
  insert into events (from_id, to_id, kind, payload)
    values (auth.uid(), p_partner, 'quiz_done', jsonb_build_object('quiz', p_quiz));
  return quiz_result(p_quiz, p_partner);
end $$;

revoke execute on function public.ensure_profile(text), public.pair_with_code(text), public.unpair(),
  public.rps_reveal(uuid, int, uuid), public.rps_play(uuid, int, text, uuid),
  public.quiz_result(uuid, uuid), public.quiz_submit(uuid, uuid, int[], int[], int[]), public.is_paired(uuid, uuid) from public, anon;
grant execute on function public.ensure_profile(text), public.pair_with_code(text), public.unpair(),
  public.rps_reveal(uuid, int, uuid), public.rps_play(uuid, int, text, uuid),
  public.quiz_result(uuid, uuid), public.quiz_submit(uuid, uuid, int[], int[], int[]), public.is_paired(uuid, uuid) to authenticated;

-- ---------- realtime: deliver events instantly ----------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'events') then
    alter publication supabase_realtime add table public.events;
  end if;
end $$;
-- ===== v3: visiting, guest mischief, chat, 海帶拳 =====
-- 海帶拳 reuses the hidden-move table: four directions, and longer games (first catch wins)
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.rps_moves'::regclass and contype = 'c' loop
    execute format('alter table public.rps_moves drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.rps_moves add constraint rps_moves_move_check check (move in ('rock', 'paper', 'scissors', 'up', 'down', 'left', 'right'));
alter table public.rps_moves add constraint rps_moves_round_check check (round between 1 and 30);

-- "my dog is over at your place"
alter table public.profiles add column if not exists visiting boolean not null default false;
grant update (dog, mood, dirt, hat_until, last_seen, visiting) on public.profiles to authenticated;

drop policy if exists "send to partner" on public.events;
create policy "send to partner" on public.events for insert to authenticated
  with check (from_id = auth.uid() and public.is_paired(from_id, to_id)
              and kind in ('visit', 'pet', 'hug', 'letter', 'rps_invite', 'rps_accept', 'rps_cancel', 'quiz_invite',
                           'visit_start', 'visit_end', 'guest_poop', 'guest_pee', 'chat',
                           'kelp_invite', 'kelp_accept', 'kelp_cancel')
              and (kind <> 'chat' or char_length(coalesce(payload->>'text', '')) between 1 and 500));
-- ===== v4: shared guest-mess counter, 海帶拳 上/下/左右 =====
alter table public.profiles add column if not exists guest_poops int not null default 0;
alter table public.profiles add column if not exists guest_pees int not null default 0;
grant update (dog, mood, dirt, hat_until, last_seen, visiting, guest_poops, guest_pees) on public.profiles to authenticated;
alter table public.rps_moves drop constraint if exists rps_moves_move_check;
alter table public.rps_moves add constraint rps_moves_move_check check (move in ('rock', 'paper', 'scissors', 'up', 'down', 'left', 'right', 'side'));
