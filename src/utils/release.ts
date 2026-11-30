import type { MediaDetails } from '../types/media';

const UNRELEASED_STATUSES = new Set([
  'rumored',
  'planned',
  'in production',
  'post production',
]);

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns true if the movie or series has not yet premiered
 * based on TMDb production status or a future release date.
 */
export function isUnreleasedMedia(
  details: Pick<MediaDetails, 'releaseDate' | 'status'>
): boolean {
  const statusLower = details.status?.trim().toLowerCase() ?? '';
  if (statusLower && UNRELEASED_STATUSES.has(statusLower)) {
    return true;
  }

  const rawDate = details.releaseDate?.trim() ?? '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return rawDate > getTodayIsoDate();
  }

  return false;
}

export function formatReleaseDateRu(releaseDate?: string | null): string | null {
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate.trim())) {
    return null;
  }
  const [y, m, d] = releaseDate.trim().split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
