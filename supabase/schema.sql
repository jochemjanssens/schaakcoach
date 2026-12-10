-- Schaakcoach: opslag om voortgang te delen tussen apparaten.
-- Voer dit één keer uit in Supabase: Dashboard > SQL Editor > New query > Run.
-- Kan in een bestaand project: de tabel en de regels hebben een eigen naam en raken andere tabellen niet.

create table if not exists public.schaakcoach_progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Iedereen ziet en wijzigt alleen zijn eigen rij.
alter table public.schaakcoach_progress enable row level security;

drop policy if exists "schaakcoach: eigen voortgang lezen" on public.schaakcoach_progress;
create policy "schaakcoach: eigen voortgang lezen" on public.schaakcoach_progress
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "schaakcoach: eigen voortgang toevoegen" on public.schaakcoach_progress;
create policy "schaakcoach: eigen voortgang toevoegen" on public.schaakcoach_progress
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "schaakcoach: eigen voortgang bijwerken" on public.schaakcoach_progress;
create policy "schaakcoach: eigen voortgang bijwerken" on public.schaakcoach_progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "schaakcoach: eigen voortgang verwijderen" on public.schaakcoach_progress;
create policy "schaakcoach: eigen voortgang verwijderen" on public.schaakcoach_progress
  for delete to authenticated using (auth.uid() = user_id);
