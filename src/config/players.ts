import type { MediaType } from '../types/media';

export interface PlayerMirror {
  id: string;
  label: string;
  qualityHint?: string;
  /**
   * URL template placeholders:
   * {tmdb_id}, {imdb_id}, {kp_id}, {type} ('movie' | 'tv'), {season}, {episode}
   */
  movieTemplate: string;
  tvTemplate: string;
  /** Optional fallback template when primary external ID (e.g. kp_id or imdb_id) is missing */
  fallbackMovieTemplate?: string;
  fallbackTvTemplate?: string;
}

export interface PlayerBalancer {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  badge: string;
  /**
   * 'ru-aggregator' resolves direct RU balancer iframes (Alloha, Collaps, Veoveo, Kodik, Turbo)
   * via JSON API instead of embedding third-party cinema portals.
   * 'iframe' renders verified embed mirrors directly inside the iframe.
   */
  mode: 'ru-aggregator' | 'iframe';
  /**
   * Primary URL templates (kept for direct URL resolution and fallback)
   */
  movieTemplate: string;
  tvTemplate: string;
  fallbackMovieTemplate?: string;
  fallbackTvTemplate?: string;
  /** Ordered list of verified direct embed mirrors for 'iframe' mode */
  mirrors?: PlayerMirror[];
  requires?: ('kp_id' | 'imdb_id' | 'tmdb_id')[];
}

/**
 * Kinobox-совместимые JSON-эндпоинты для получения прямых iframe-ссылок RU-балансеров
 * (Alloha, Collaps, Veoveo, Kodik, Lumex, Turbo). Используется простой CORS GET-запрос.
 */
export const RU_PLAYERS_API_MIRRORS: string[] = [
  'https://fbphdplay.top/api/players',
  'https://api.kinobox.tv/api/players',
];

/**
 * Центральный конфигурационный файл embed-балансеров.
 * Чтобы добавить или заменить плеер, достаточно отредактировать этот массив.
 */
export const PLAYER_BALANCERS: PlayerBalancer[] = [
  {
    id: 'ru-kinobox',
    label: 'Русские озвучки',
    shortLabel: 'RU Озвучки',
    description:
      'Прямые RU-балансеры (Alloha / Collaps / Veoveo / Kodik / Turbo) с выбором студий озвучки, качества и серий — напрямую в плеере без сторонних сайтов.',
    badge: 'RU • 1080p/4K',
    mode: 'ru-aggregator',
    movieTemplate: 'https://kodikplayer.com/find-player?kinopoiskID={kp_id}',
    tvTemplate:
      'https://kodikplayer.com/find-player?kinopoiskID={kp_id}&season={season}&episode={episode}',
    fallbackMovieTemplate: 'https://kodikplayer.com/find-player?imdbID={imdb_id}',
    fallbackTvTemplate:
      'https://kodikplayer.com/find-player?imdbID={imdb_id}&season={season}&episode={episode}',
  },
  {
    id: 'orig-vidsrc',
    label: 'Оригинал + Субтитры',
    shortLabel: 'Original + Sub',
    description:
      'Оригинальная звуковая дорожка с поддержкой субтитров (RU / EN и другие языки) через VidSrc и MoviesAPI.',
    badge: 'ORIG • SUBS',
    mode: 'iframe',
    movieTemplate: 'https://vidsrc.sh/embed/movie/{tmdb_id}?ds_lang=ru',
    tvTemplate: 'https://vidsrc.sh/embed/tv/{tmdb_id}/{season}/{episode}?ds_lang=ru&autonext=1',
    mirrors: [
      {
        id: 'vidsrc-sh',
        label: 'VidSrc',
        qualityHint: '1080p • RU/EN сабы',
        movieTemplate: 'https://vidsrc.sh/embed/movie/{tmdb_id}?ds_lang=ru',
        tvTemplate:
          'https://vidsrc.sh/embed/tv/{tmdb_id}/{season}/{episode}?ds_lang=ru&autonext=1',
      },
      {
        id: 'moviesapi-orig',
        label: 'MoviesAPI',
        qualityHint: 'HD • Сабы + Серверы',
        movieTemplate: 'https://moviesapi.to/movie/{tmdb_id}',
        tvTemplate: 'https://moviesapi.to/tv/{tmdb_id}/{season}/{episode}',
      },
      {
        id: 'vsembed-ru',
        label: 'VsEmbed (.ru)',
        qualityHint: 'Зеркало VidSrc',
        movieTemplate: 'https://vsembed.ru/embed/movie/{tmdb_id}?ds_lang=ru',
        tvTemplate:
          'https://vsembed.ru/embed/tv/{tmdb_id}/{season}/{episode}?ds_lang=ru&autonext=1',
      },
    ],
  },
  {
    id: 'backup-multiembed',
    label: 'Резервный плеер',
    shortLabel: 'Резерв',
    description:
      'Независимые запасные источники (MoviesAPI / 2Embed / VidSrc.to / VidSrc2) по TMDb ID на случай недоступности основного плеера.',
    badge: 'BACKUP',
    mode: 'iframe',
    movieTemplate: 'https://moviesapi.to/movie/{tmdb_id}',
    tvTemplate: 'https://moviesapi.to/tv/{tmdb_id}/{season}/{episode}',
    mirrors: [
      {
        id: 'moviesapi-backup',
        label: 'MoviesAPI',
        qualityHint: 'HD • Мульти-сервер',
        movieTemplate: 'https://moviesapi.to/movie/{tmdb_id}',
        tvTemplate: 'https://moviesapi.to/tv/{tmdb_id}/{season}/{episode}',
      },
      {
        id: '2embed-cc',
        label: '2Embed',
        qualityHint: '1080p • Резерв',
        movieTemplate: 'https://www.2embed.cc/embed/{tmdb_id}',
        tvTemplate: 'https://www.2embed.cc/embedtv/{tmdb_id}&s={season}&e={episode}',
      },
      {
        id: 'vidsrc-to',
        label: 'VidSrc.to',
        qualityHint: '1080p • Сабы',
        movieTemplate: 'https://vidsrc.to/embed/movie/{tmdb_id}',
        tvTemplate: 'https://vidsrc.to/embed/tv/{tmdb_id}/{season}/{episode}',
      },
      {
        id: 'vidsrc2-ru',
        label: 'VidSrc2 (.ru)',
        qualityHint: 'Зеркало .ru',
        movieTemplate: 'https://vidsrc2.ru/embed/movie/{tmdb_id}?ds_lang=ru',
        tvTemplate:
          'https://vidsrc2.ru/embed/tv/{tmdb_id}/{season}/{episode}?ds_lang=ru&autonext=1',
      },
    ],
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

interface TemplateSource {
  movieTemplate: string;
  tvTemplate: string;
  fallbackMovieTemplate?: string;
  fallbackTvTemplate?: string;
}

function resolveTemplateUrl(source: TemplateSource, params: PlayerUrlParams): string {
  const { mediaType, tmdbId, imdbId, kpId, season = 1, episode = 1 } = params;

  const hasImdb = Boolean(imdbId && imdbId.trim());
  const hasKp = Boolean(kpId && kpId > 0);

  let template = mediaType === 'tv' ? source.tvTemplate : source.movieTemplate;

  const needsMissingKp =
    template.includes('{kp_id}') && !hasKp && !template.includes('{tmdb_id}');
  const needsMissingImdb =
    template.includes('{imdb_id}') && !hasImdb && !template.includes('{tmdb_id}');

  if (needsMissingKp || needsMissingImdb) {
    template =
      (mediaType === 'tv' ? source.fallbackTvTemplate : source.fallbackMovieTemplate) ??
      template;
  }

  const resolved = template
    .replaceAll('{tmdb_id}', String(tmdbId))
    .replaceAll('{imdb_id}', hasImdb ? encodeURIComponent(imdbId!.trim()) : '')
    .replaceAll('{kp_id}', hasKp ? String(kpId) : '')
    .replaceAll('{type}', mediaType)
    .replaceAll('{season}', String(Math.max(1, season)))
    .replaceAll('{episode}', String(Math.max(1, episode)));

  return resolved
    .replace(/([?&])(kinopoisk|kinopoiskID|imdb|imdbID|tmdb)=&/g, '$1')
    .replace(/([?&])(kinopoisk|kinopoiskID|imdb|imdbID|tmdb)=$/g, '');
}

export function buildMirrorUrl(mirror: PlayerMirror, params: PlayerUrlParams): string {
  return resolveTemplateUrl(mirror, params);
}

export function buildPlayerUrl(
  balancer: PlayerBalancer,
  params: PlayerUrlParams,
  mirrorId?: string
): string {
  if (balancer.mirrors && balancer.mirrors.length > 0) {
    const mirror =
      (mirrorId ? balancer.mirrors.find((m) => m.id === mirrorId) : undefined) ??
      balancer.mirrors[0];
    return buildMirrorUrl(mirror, params);
  }
  return resolveTemplateUrl(balancer, params);
}
