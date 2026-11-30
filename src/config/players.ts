import type { MediaType } from '../types/media';

export interface PlayerBalancer {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  badge: string;
  /**
   * URL template placeholders:
   * {tmdb_id}, {imdb_id}, {kp_id}, {type} ('movie' | 'tv'), {season}, {episode}
   */
  movieTemplate: string;
  tvTemplate: string;
  /** Optional fallback template when primary external ID (e.g. kp_id or imdb_id) is missing */
  fallbackMovieTemplate?: string;
  fallbackTvTemplate?: string;
  requires?: ('kp_id' | 'imdb_id' | 'tmdb_id')[];
}

/**
 * Центральный конфигурационный файл embed-балансеров.
 * Чтобы добавить или заменить плеер, достаточно отредактировать этот массив.
 */
export const PLAYER_BALANCERS: PlayerBalancer[] = [
  {
    id: 'ru-kinobox',
    label: 'Русские озвучки',
    shortLabel: 'RU Озвучки',
    description: 'Агрегатор RU-балансеров (Kinobox / Kodik / Alloha / Lumex): выбор студий озвучки, качества 720p–4K, сезонов и серий.',
    badge: 'RU • 1080p/4K',
    movieTemplate: 'https://kinobox.in/api/players?kinopoisk={kp_id}&imdb={imdb_id}&tmdb={tmdb_id}',
    tvTemplate: 'https://kinobox.in/api/players?kinopoisk={kp_id}&imdb={imdb_id}&tmdb={tmdb_id}&season={season}&episode={episode}',
    fallbackMovieTemplate: 'https://vidsrc.cc/v2/embed/movie/{tmdb_id}',
    fallbackTvTemplate: 'https://vidsrc.cc/v2/embed/tv/{tmdb_id}/{season}/{episode}',
  },
  {
    id: 'orig-vidsrc',
    label: 'Оригинал + Субтитры',
    shortLabel: 'Original + Sub',
    description: 'Оригинальная звуковая дорожка с поддержкой субтитров (RU / EN и другие языки) через VidSrc.',
    badge: 'ORIG • SUBS',
    movieTemplate: 'https://vidsrc.xyz/embed/movie?imdb={imdb_id}',
    tvTemplate: 'https://vidsrc.xyz/embed/tv?imdb={imdb_id}&season={season}&episode={episode}',
    fallbackMovieTemplate: 'https://vidsrc.xyz/embed/movie?tmdb={tmdb_id}',
    fallbackTvTemplate: 'https://vidsrc.xyz/embed/tv?tmdb={tmdb_id}&season={season}&episode={episode}',
  },
  {
    id: 'backup-multiembed',
    label: 'Резервный плеер',
    shortLabel: 'Резерв',
    description: 'Запасной мульти-источник (VidSrc.cc / AutoEmbed) по TMDb ID на случай недоступности основного плеера.',
    badge: 'BACKUP',
    movieTemplate: 'https://vidsrc.cc/v2/embed/movie/{tmdb_id}',
    tvTemplate: 'https://vidsrc.cc/v2/embed/tv/{tmdb_id}/{season}/{episode}',
  },
];

export interface PlayerUrlParams {
  mediaType: MediaType;
  tmdbId: number;
  imdbId?: string | null;
  kpId?: number | null;
  season?: number;
  episode?: number;
}

export function buildPlayerUrl(balancer: PlayerBalancer, params: PlayerUrlParams): string {
  const { mediaType, tmdbId, imdbId, kpId, season = 1, episode = 1 } = params;

  const hasImdb = Boolean(imdbId && imdbId.trim());
  const hasKp = Boolean(kpId && kpId > 0);

  let template = mediaType === 'tv' ? balancer.tvTemplate : balancer.movieTemplate;

  // Use fallback template if required external ID is absent
  if (template.includes('{imdb_id}') && !hasImdb && !template.includes('{tmdb_id}')) {
    template =
      (mediaType === 'tv' ? balancer.fallbackTvTemplate : balancer.fallbackMovieTemplate) ??
      template;
  }

  // If RU balancer uses kinopoisk/imdb/tmdb query params, clean empty params gracefully
  const resolved = template
    .replaceAll('{tmdb_id}', String(tmdbId))
    .replaceAll('{imdb_id}', hasImdb ? encodeURIComponent(imdbId!) : '')
    .replaceAll('{kp_id}', hasKp ? String(kpId) : '')
    .replaceAll('{type}', mediaType)
    .replaceAll('{season}', String(Math.max(1, season)))
    .replaceAll('{episode}', String(Math.max(1, episode)));

  return resolved
    .replace(/([?&])(kinopoisk|imdb|tmdb)=&/g, '$1')
    .replace(/([?&])(kinopoisk|imdb|tmdb)=$/g, '');
}
