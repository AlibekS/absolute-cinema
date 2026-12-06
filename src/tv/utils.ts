import { getGenreName } from '../config/genres';
import type { MediaItem, MediaType } from '../types/media';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

export type TmdbImageSize = 'w300' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original';

export function tmdbImage(path: string | null | undefined, size: TmdbImageSize): string | null {
  if (!path) return null;
  if (path.indexOf('http') === 0) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function isAnimeItem(item: Pick<MediaItem, 'genreIds' | 'originalLanguage'>): boolean {
  return item.genreIds.indexOf(16) >= 0 && item.originalLanguage === 'ja';
}

export function mediaTypeLabel(
  item: Pick<MediaItem, 'mediaType' | 'genreIds' | 'originalLanguage'>
): string {
  if (isAnimeItem(item)) return 'Аниме';
  return item.mediaType === 'tv' ? 'Сериал' : 'Фильм';
}

export function genreLabels(genreIds: number[], limit = 2): string[] {
  const names: string[] = [];
  for (const id of genreIds) {
    const name = getGenreName(id);
    if (name && names.indexOf(name) < 0) names.push(name);
    if (names.length >= limit) break;
  }
  return names;
}

export type RatingTone = 'good' | 'mid' | 'bad' | 'none';

/** Цвет рейтинга как на сайте: зелёный ≥ 7, серый 5–6.9, красный < 5. */
export function ratingTone(score: number | null | undefined): RatingTone {
  if (score === null || score === undefined || Number.isNaN(score) || score <= 0) return 'none';
  if (score >= 7) return 'good';
  if (score >= 5) return 'mid';
  return 'bad';
}

export function titlePath(mediaType: MediaType, id: number): string {
  return `/title/${mediaType}/${id}`;
}

export function playPath(
  mediaType: MediaType,
  id: number,
  season?: number,
  episode?: number
): string {
  if (mediaType === 'tv' && season && episode) {
    return `/play/tv/${id}?s=${season}&e=${episode}`;
  }
  return `/play/${mediaType}/${id}`;
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
