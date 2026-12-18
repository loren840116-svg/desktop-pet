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
