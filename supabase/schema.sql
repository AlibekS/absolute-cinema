-- SQL-схема для облачной синхронизации профилей и списков пользователя в Supabase.
-- Выполните этот скрипт в Supabase Dashboard -> SQL Editor (можно запускать повторно).

-- 1. Таблица пользовательских списков и прогресса просмотра
create table if not exists public.user_media_lists (
  user_id uuid not null references auth.users(id) on delete cascade,
  media_key text not null,
  media_id integer not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  title text not null,
  original_title text not null default '',
  poster_path text,
  release_year text not null default '',
  status text check (status in ('watching', 'watchlist', 'completed', 'on_hold', 'dropped')),
  is_favorite boolean not null default false,
  personal_rating integer check (personal_rating >= 1 and personal_rating <= 10),
  season integer not null default 1,
  episode integer not null default 1,
  voiceover text not null default '',
  imdb_rating real,
  kp_rating real,
  tmdb_rating real,
  added_at bigint not null,
  updated_at bigint not null,
  primary key (user_id, media_key)
);

alter table public.user_media_lists enable row level security;

drop policy if exists "Users can view own media list" on public.user_media_lists;
create policy "Users can view own media list"
  on public.user_media_lists
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own media list" on public.user_media_lists;
create policy "Users can insert own media list"
  on public.user_media_lists
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own media list" on public.user_media_lists;
create policy "Users can update own media list"
  on public.user_media_lists
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own media list" on public.user_media_lists;
create policy "Users can delete own media list"
  on public.user_media_lists
  for delete
  using (auth.uid() = user_id);

-- 2. Таблица профилей пользователей (никнейм и аватарка)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_id text not null default 'clapper',
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 3. Автоматическое создание профиля при регистрации (Email или Google OAuth)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_name text;
  meta_avatar text;
begin
  meta_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'Киноман'), '@', 1)
  );

  meta_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, avatar_id, avatar_url)
  values (
    new.id,
    meta_name,
    case when meta_avatar is not null then 'google' else 'clapper' end,
    meta_avatar
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
