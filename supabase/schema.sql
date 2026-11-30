-- SQL-схема для облачной синхронизации списков пользователя в Supabase.
-- Выполните этот скрипт в Supabase Dashboard -> SQL Editor.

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

create policy "Users can view own media list"
  on public.user_media_lists
  for select
  using (auth.uid() = user_id);

create policy "Users can insert own media list"
  on public.user_media_lists
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update own media list"
  on public.user_media_lists
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own media list"
  on public.user_media_lists
  for delete
  using (auth.uid() = user_id);
