import type { MediaType, UserMediaEntry, WatchStatus } from '../types/media';

/**
 * Field limits mirrored from the CHECK constraints in supabase/schema.sql.
 * Keep both places in sync: a row that violates a constraint makes the whole
 * batch upsert fail on the server.
 */
export const MEDIA_ENTRY_LIMITS = {
  titleMax: 300,
  posterPathMax: 250,
  releaseYearMax: 10,
  seasonMax: 200,
  episodeMax: 5000,
  voiceoverMax: 120,
} as const;

/** Same pattern as `uml_poster_path_check` for relative TMDb paths. */
const RELATIVE_POSTER_PATH_RE = /^\/[a-zA-Z0-9._/-]+$/;

const ALLOWED_STATUSES = new Set<WatchStatus>([
  'watching',
  'watchlist',
  'completed',
  'on_hold',
  'dropped',
]);

export function makeMediaKey(mediaType: MediaType, id: number): string {
  return `${mediaType}:${id}`;
}

export function isValidPosterPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MEDIA_ENTRY_LIMITS.posterPathMax) {
    return false;
  }
  return RELATIVE_POSTER_PATH_RE.test(value) || value.startsWith('https://');
}

function clampInt(value: unknown, min: number, max: number): number {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanRating(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function cleanTimestamp(value: unknown, now: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return now;
  // A timestamp from the future would win every last-write-wins merge forever
  return Math.min(Math.floor(value), now);
}

/**
 * Validates and normalizes an untrusted media entry (imported JSON, cloud row,
 * or locally built entry) so it satisfies every database constraint.
 * Returns null when the entry cannot be represented (bad id/type/title).
 */
export function sanitizeMediaEntry(raw: unknown, now = Date.now()): UserMediaEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Partial<Record<keyof UserMediaEntry, unknown>>;

  const id = entry.id;
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null;
  if (entry.mediaType !== 'movie' && entry.mediaType !== 'tv') return null;
  const mediaType: MediaType = entry.mediaType;

  const title = cleanText(entry.title, MEDIA_ENTRY_LIMITS.titleMax);
  if (!title) return null;

  const status =
    typeof entry.status === 'string' && ALLOWED_STATUSES.has(entry.status as WatchStatus)
      ? (entry.status as WatchStatus)
      : null;

  const personalRating =
    typeof entry.personalRating === 'number' &&
    Number.isInteger(entry.personalRating) &&
    entry.personalRating >= 1 &&
    entry.personalRating <= 10
      ? entry.personalRating
      : null;

  const originalTitle =
    typeof entry.originalTitle === 'string'
      ? cleanText(entry.originalTitle, MEDIA_ENTRY_LIMITS.titleMax)
      : title;

  return {
    key: makeMediaKey(mediaType, id),
    id,
    mediaType,
    title,
    originalTitle,
    posterPath: isValidPosterPath(entry.posterPath) ? entry.posterPath : null,
    releaseYear: cleanText(entry.releaseYear, MEDIA_ENTRY_LIMITS.releaseYearMax),
    status,
    isFavorite: Boolean(entry.isFavorite),
    personalRating,
    season: clampInt(entry.season ?? 1, 1, MEDIA_ENTRY_LIMITS.seasonMax),
    episode: clampInt(entry.episode ?? 1, 1, MEDIA_ENTRY_LIMITS.episodeMax),
    voiceover: cleanText(entry.voiceover, MEDIA_ENTRY_LIMITS.voiceoverMax),
    imdbRating: cleanRating(entry.imdbRating),
    kpRating: cleanRating(entry.kpRating),
    tmdbRating: cleanRating(entry.tmdbRating),
    addedAt: cleanTimestamp(entry.addedAt, now),
    updatedAt: cleanTimestamp(entry.updatedAt, now),
  };
}

/** An entry with no status, favorite, rating or voiceover carries no user data. */
export function isEmptyMediaEntry(entry: UserMediaEntry): boolean {
  return !entry.status && !entry.isFavorite && !entry.personalRating && !entry.voiceover;
}
