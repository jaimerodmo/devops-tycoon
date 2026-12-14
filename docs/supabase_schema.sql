-- =============================================================================
-- DevOps Tycoon — Supabase Infrastructure Schema (Alpha)
-- Execute directly in Supabase SQL Editor (idempotent)
-- =============================================================================

-- 1. User Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    constraint profiles_username_format check (
      char_length(username) between 3 and 32
      and username ~ '^[a-zA-Z0-9_-]+$'
    ),
  created_at timestamptz not null default timezone('utc', now())
);

comment on table public.profiles is
  'Public profile metadata for closed-alpha DevOps Tycoon players.';

-- 2. Cloud Game Saves table
create table if not exists public.game_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save_version integer not null default 1
    constraint game_saves_version_positive check (save_version >= 1),
  state_json jsonb not null,
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.game_saves is
  'Latest serialized GameState snapshot per player for cloud synchronization.';

create index if not exists idx_game_saves_updated_at
  on public.game_saves (updated_at desc);

-- Keep updated_at fresh on direct SQL updates
create or replace function public.handle_game_saves_updated_at()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at is null then
    new.updated_at := timezone('utc', now());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_game_saves_updated_at on public.game_saves;
create trigger trg_game_saves_updated_at
  before update on public.game_saves
  for each row
  execute function public.handle_game_saves_updated_at();

-- 3. Strict Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.game_saves enable row level security;

-- Profiles RLS policies (owner-only read/write: auth.uid() = id)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Game Saves RLS policies (owner-only read/write: auth.uid() = user_id)
drop policy if exists "game_saves_select_own" on public.game_saves;
create policy "game_saves_select_own"
  on public.game_saves
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "game_saves_insert_own" on public.game_saves;
create policy "game_saves_insert_own"
  on public.game_saves
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "game_saves_update_own" on public.game_saves;
create policy "game_saves_update_own"
  on public.game_saves
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "game_saves_delete_own" on public.game_saves;
create policy "game_saves_delete_own"
  on public.game_saves
  for delete
  to authenticated
  using (auth.uid() = user_id);
