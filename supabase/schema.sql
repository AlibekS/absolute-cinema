-- SQL-схема для облачной синхронизации профилей и списков пользователя в Supabase
-- с серверной защитой от спама и переполнения БД.
-- Выполните этот скрипт в Supabase Dashboard -> SQL Editor (безопасно запускать повторно).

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

-- Серверные ограничения на размер и формат полей (защита от инъекции мусора/переполнения БД)
alter table public.user_media_lists drop constraint if exists uml_media_key_check;
alter table public.user_media_lists add constraint uml_media_key_check
  check (char_length(media_key) <= 40 and media_key ~ '^(movie|tv):[0-9]+$');

alter table public.user_media_lists drop constraint if exists uml_media_id_check;
alter table public.user_media_lists add constraint uml_media_id_check
  check (media_id > 0);

alter table public.user_media_lists drop constraint if exists uml_title_len_check;
alter table public.user_media_lists add constraint uml_title_len_check
  check (char_length(title) between 1 and 300);

alter table public.user_media_lists drop constraint if exists uml_original_title_len_check;
alter table public.user_media_lists add constraint uml_original_title_len_check
  check (char_length(original_title) <= 300);

alter table public.user_media_lists drop constraint if exists uml_poster_path_check;
alter table public.user_media_lists add constraint uml_poster_path_check
  check (
    poster_path is null
    or (char_length(poster_path) <= 250 and (poster_path ~ '^/[a-zA-Z0-9._/-]+$' or poster_path ~ '^https://'))
  );

alter table public.user_media_lists drop constraint if exists uml_release_year_len_check;
alter table public.user_media_lists add constraint uml_release_year_len_check
  check (char_length(release_year) <= 10);

alter table public.user_media_lists drop constraint if exists uml_season_episode_check;
alter table public.user_media_lists add constraint uml_season_episode_check
  check (season between 1 and 200 and episode between 1 and 5000);

alter table public.user_media_lists drop constraint if exists uml_voiceover_len_check;
alter table public.user_media_lists add constraint uml_voiceover_len_check
  check (char_length(voiceover) <= 120);

alter table public.user_media_lists enable row level security;

-- Отзываем прямой доступ у неавторизованной роли anon
revoke all on public.user_media_lists from anon;
grant select, insert, update, delete on public.user_media_lists to authenticated;

drop policy if exists "Users can view own media list" on public.user_media_lists;
create policy "Users can view own media list"
  on public.user_media_lists
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own media list" on public.user_media_lists;
create policy "Users can insert own media list"
  on public.user_media_lists
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own media list" on public.user_media_lists;
create policy "Users can update own media list"
  on public.user_media_lists
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own media list" on public.user_media_lists;
create policy "Users can delete own media list"
  on public.user_media_lists
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Лимит: максимум 1500 тайтлов на одного пользователя (защита 500 МБ квоты от спама).
-- BEFORE INSERT срабатывает и для INSERT ... ON CONFLICT DO UPDATE (upsert), поэтому
-- обновление уже сохранённого тайтла не должно считаться добавлением нового.
create or replace function public.enforce_user_media_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  if exists (
    select 1
    from public.user_media_lists
    where user_id = new.user_id and media_key = new.media_key
  ) then
    return new;
  end if;

  select count(*) into current_count
  from public.user_media_lists
  where user_id = new.user_id;

  if current_count >= 1500 then
    raise exception 'Лимит списка (1500 тайтлов на аккаунт) достигнут.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_user_media_limit on public.user_media_lists;
create trigger trg_enforce_user_media_limit
  before insert on public.user_media_lists
  for each row execute procedure public.enforce_user_media_limit();

-- 2. Таблица профилей пользователей (никнейм и аватарка)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_id text not null default 'clapper',
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles drop constraint if exists profiles_display_name_len_check;
alter table public.profiles add constraint profiles_display_name_len_check
  check (char_length(display_name) <= 40);

alter table public.profiles drop constraint if exists profiles_avatar_id_len_check;
alter table public.profiles add constraint profiles_avatar_id_len_check
  check (char_length(avatar_id) between 1 and 32);

alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check
  check (
    avatar_url is null
    or (char_length(avatar_url) <= 500 and avatar_url ~ '^https://')
  );

alter table public.profiles enable row level security;

revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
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
  meta_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'Киноман'), '@', 1)
    ),
    40
  );

  meta_avatar := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
    ),
    500
  );

  if meta_avatar is not null and meta_avatar !~ '^https://' then
    meta_avatar := null;
  end if;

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
