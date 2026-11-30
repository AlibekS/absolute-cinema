import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEffectiveApiKeys } from '../config/api';
import type { UserMediaEntry } from '../types/media';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const { supabaseUrl, supabaseAnonKey } = getEffectiveApiKeys();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return cachedClient;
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

export function entryToRow(userId: string, entry: UserMediaEntry): SupabaseMediaRow {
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

export async function pullUserLibrary(userId: string): Promise<Record<string, UserMediaEntry>> {
  const client = getSupabaseClient();
  if (!client) return {};

  const { data, error } = await client
    .from('user_media_lists')
    .select('*')
    .eq('user_id', userId);

  if (error || !data) {
    throw error ?? new Error('Не удалось загрузить библиотеку из Supabase');
  }

  const map: Record<string, UserMediaEntry> = {};
  for (const row of data as SupabaseMediaRow[]) {
    map[row.media_key] = rowToEntry(row);
  }
  return map;
}

export async function pushMediaEntry(userId: string, entry: UserMediaEntry): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  await client
    .from('user_media_lists')
    .upsert(entryToRow(userId, entry), { onConflict: 'user_id,media_key' });
}

export async function deleteMediaEntryRemote(userId: string, mediaKey: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  await client
    .from('user_media_lists')
    .delete()
    .eq('user_id', userId)
    .eq('media_key', mediaKey);
}

export async function pushAllEntries(
  userId: string,
  entries: Record<string, UserMediaEntry>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const rows = Object.values(entries).map((entry) => entryToRow(userId, entry));
  if (rows.length === 0) return;

  await client
    .from('user_media_lists')
    .upsert(rows, { onConflict: 'user_id,media_key' });
}
