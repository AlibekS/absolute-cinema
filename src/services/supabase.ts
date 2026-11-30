import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { getEffectiveApiKeys } from '../config/api';
import type { UserMediaEntry, UserProfile } from '../types/media';
import { sanitizeMediaEntry } from '../utils/mediaEntry';

const DISPLAY_NAME_MAX = 40;
const AVATAR_URL_MAX = 500;

/** Mirrors `profiles_avatar_url_check`: only https URLs up to 500 chars are stored. */
function toStorableAvatarUrl(url: string | null): string | null {
  if (!url || url.length > AVATAR_URL_MAX || !url.startsWith('https://')) return null;
  return url;
}

function toStorableDisplayName(name: string): string {
  return name.trim().slice(0, DISPLAY_NAME_MAX);
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const { supabaseUrl, supabaseAnonKey } = getEffectiveApiKeys();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}

/**
 * Clean origin + pathname URL without hash or query params so Supabase PKCE
 * redirects (?code=...) work cleanly on GitHub Pages with HashRouter.
 */
export function getAuthRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

export function extractFallbackProfile(authUser: User): UserProfile {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (authUser.email ? authUser.email.split('@')[0] : 'Киноман');

  const rawAvatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    null;

  return {
    displayName: rawName,
    avatarId: rawAvatarUrl ? 'google' : 'clapper',
    avatarUrl: rawAvatarUrl,
  };
}

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Неверный Email или пароль. Проверьте данные или воспользуйтесь сбросом пароля.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email ещё не подтверждён. Проверьте почту и перейдите по ссылке из письма.';
  }
  if (lower.includes('user already registered')) {
    return 'Пользователь с таким Email уже зарегистрирован. Попробуйте войти.';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль должен содержать минимум 6 символов.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Слишком много попыток. Подождите минуту и попробуйте снова.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Вход через Google ещё не включён в настройках Supabase (Authentication → Providers → Google).';
  }
  if (lower.includes('captcha') || lower.includes('turnstile')) {
    return 'Проверка защиты от ботов не пройдена. Пожалуйста, обновите виджет и попробуйте снова.';
  }
  if (lower.includes('signups not allowed')) {
    return 'Регистрация новых пользователей временно закрыта владельцем сайта.';
  }
  if (lower.includes('invalid email')) {
    return 'Проверьте корректность Email-адреса.';
  }
  return message;
}

interface SupabaseProfileRow {
  id: string;
  display_name: string;
  avatar_id: string;
  avatar_url: string | null;
}

export async function fetchUserProfile(
  userId: string,
  fallback: UserProfile
): Promise<UserProfile> {
  const client = getSupabaseClient();
  if (!client) return fallback;

  try {
    const { data, error } = await client
      .from('profiles')
      .select('id, display_name, avatar_id, avatar_url')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      return fallback;
    }

    if (data) {
      const row = data as SupabaseProfileRow;
      return {
        displayName: row.display_name || fallback.displayName,
        avatarId: row.avatar_id || fallback.avatarId,
        avatarUrl: row.avatar_url ?? fallback.avatarUrl,
      };
    }

    // Create initial profile row if trigger hasn't created one yet
    await client.from('profiles').upsert(
      {
        id: userId,
        display_name: toStorableDisplayName(fallback.displayName),
        avatar_id: fallback.avatarId,
        avatar_url: toStorableAvatarUrl(fallback.avatarUrl),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    return fallback;
  } catch {
    return fallback;
  }
}

export async function updateUserProfile(
  userId: string,
  profile: UserProfile
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client.from('profiles').upsert(
    {
      id: userId,
      display_name: toStorableDisplayName(profile.displayName),
      avatar_id: profile.avatarId,
      avatar_url: toStorableAvatarUrl(profile.avatarUrl),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (error) {
    throw error;
  }
}

interface SupabaseMediaRow {
  user_id: string;
  media_key: string;
  media_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  original_title: string;
  poster_path: string | null;
  release_year: string;
  status: UserMediaEntry['status'];
  is_favorite: boolean;
  personal_rating: number | null;
  season: number;
  episode: number;
  voiceover: string;
  imdb_rating: number | null;
  kp_rating: number | null;
  tmdb_rating: number | null;
  added_at: number;
  updated_at: number;
}

/**
 * Converts a local entry into a database row, normalizing every field to the
 * table's CHECK constraints. Returns null for entries that cannot be stored.
 */
export function entryToRow(userId: string, rawEntry: UserMediaEntry): SupabaseMediaRow | null {
  const entry = sanitizeMediaEntry(rawEntry);
  if (!entry) return null;
  return {
    user_id: userId,
    media_key: entry.key,
    media_id: entry.id,
    media_type: entry.mediaType,
    title: entry.title,
    original_title: entry.originalTitle,
    poster_path: entry.posterPath,
    release_year: entry.releaseYear,
    status: entry.status,
    is_favorite: entry.isFavorite,
    personal_rating: entry.personalRating,
    season: entry.season,
    episode: entry.episode,
    voiceover: entry.voiceover,
    imdb_rating: entry.imdbRating ?? null,
    kp_rating: entry.kpRating ?? null,
    tmdb_rating: entry.tmdbRating ?? null,
    added_at: entry.addedAt,
    updated_at: entry.updatedAt,
  };
}

export function rowToEntry(row: SupabaseMediaRow): UserMediaEntry {
  return {
    key: row.media_key,
    id: row.media_id,
    mediaType: row.media_type,
    title: row.title,
    originalTitle: row.original_title,
    posterPath: row.poster_path,
    releaseYear: row.release_year,
    status: row.status,
    isFavorite: row.is_favorite,
    personalRating: row.personal_rating,
    season: row.season || 1,
    episode: row.episode || 1,
    voiceover: row.voiceover || '',
    imdbRating: row.imdb_rating,
    kpRating: row.kp_rating,
    tmdbRating: row.tmdb_rating,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
  };
}

const PULL_PAGE_SIZE = 1000;
const MAX_PULL_ROWS = 5000;
const DELETE_BATCH_SIZE = 200;
const UPSERT_BATCH_SIZE = 500;

export async function pullUserLibrary(userId: string): Promise<Record<string, UserMediaEntry>> {
  const client = getSupabaseClient();
  if (!client) return {};

  const map: Record<string, UserMediaEntry> = {};

  for (let from = 0; from < MAX_PULL_ROWS; from += PULL_PAGE_SIZE) {
    const { data, error } = await client
      .from('user_media_lists')
      .select('*')
      .eq('user_id', userId)
      .order('media_key', { ascending: true })
      .range(from, from + PULL_PAGE_SIZE - 1);

    if (error || !data) {
      throw error ?? new Error('Не удалось загрузить библиотеку из Supabase');
    }

    const rows = data as SupabaseMediaRow[];
    for (const row of rows) {
      map[row.media_key] = rowToEntry(row);
    }

    if (rows.length < PULL_PAGE_SIZE) {
      break;
    }
  }

  return map;
}

export async function pushMediaEntry(userId: string, entry: UserMediaEntry): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const row = entryToRow(userId, entry);
  if (!row) return;

  const { error } = await client
    .from('user_media_lists')
    .upsert(row, { onConflict: 'user_id,media_key' });

  if (error) {
    throw error;
  }
}

export async function deleteMediaEntryRemote(userId: string, mediaKey: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client
    .from('user_media_lists')
    .delete()
    .eq('user_id', userId)
    .eq('media_key', mediaKey);

  if (error) {
    throw error;
  }
}

export async function deleteMediaEntriesRemote(userId: string, mediaKeys: string[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || mediaKeys.length === 0) return;

  for (let i = 0; i < mediaKeys.length; i += DELETE_BATCH_SIZE) {
    const batch = mediaKeys.slice(i, i + DELETE_BATCH_SIZE);
    const { error } = await client
      .from('user_media_lists')
      .delete()
      .eq('user_id', userId)
      .in('media_key', batch);

    if (error) {
      throw error;
    }
  }
}

export async function pushAllEntries(
  userId: string,
  entries: Record<string, UserMediaEntry>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const rows = Object.values(entries)
    .map((entry) => entryToRow(userId, entry))
    .filter((row): row is SupabaseMediaRow => row !== null);
  if (rows.length === 0) return;

  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const batch = rows.slice(i, i + UPSERT_BATCH_SIZE);
    const { error } = await client
      .from('user_media_lists')
      .upsert(batch, { onConflict: 'user_id,media_key' });

    if (error) {
      throw error;
    }
  }
}
