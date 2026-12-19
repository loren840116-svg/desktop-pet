-- ===== v4: shared guest-mess counter, 海帶拳 上/下/左右 =====
alter table public.profiles add column if not exists guest_poops int not null default 0;
alter table public.profiles add column if not exists guest_pees int not null default 0;
grant update (dog, mood, dirt, hat_until, last_seen, visiting, guest_poops, guest_pees) on public.profiles to authenticated;
alter table public.rps_moves drop constraint if exists rps_moves_move_check;
alter table public.rps_moves add constraint rps_moves_move_check check (move in ('rock', 'paper', 'scissors', 'up', 'down', 'left', 'right', 'side'));
