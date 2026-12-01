import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTvDetails } from '../test/fixtures';
import type { MediaDetails } from '../types/media';
import {
  clearFranchiseCache,
  extractFranchiseRoot,
  fetchFranchiseWatchOrder,
  getCachedFranchise,
  matchesFranchiseRoot,
} from './franchise';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeMovieDetails(patch: Partial<MediaDetails> = {}): MediaDetails {
  return {
    id: 693134,
    mediaType: 'movie',
    title: 'Дюна: Часть вторая',
    originalTitle: 'Dune: Part Two',
    englishTitle: 'Dune: Part Two',
    overview: 'Описание',
    posterPath: '/dune2.jpg',
    backdropPath: null,
    releaseDate: '2024-02-27',
    releaseYear: '2024',
    voteAverage: 8.2,
    voteCount: 5400,
    genreIds: [878, 12],
    originalLanguage: 'en',
    status: 'Released',
    tagline: '',
    genres: [
      { id: 878, name: 'Фантастика' },
      { id: 12, name: 'Приключения' },
    ],
    runtime: 166,
    countries: ['США'],
    certification: '16+',
    director: 'Дени Вильнёв',
    cast: [],
    videos: [],
    collection: null,
    similar: [],
    recommendations: [],
    imdbId: 'tt15239678',
    kpId: 4540126,
    ...patch,
  };
}

beforeEach(() => {
  clearFranchiseCache();
  vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');
  vi.stubEnv('VITE_KP_API_KEY', 'kp-test-key');
});

afterEach(() => {
  clearFranchiseCache();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('franchise title matching helpers', () => {
  it('extracts clean franchise roots for Russian, English, and Japanese anime titles', () => {
    expect(extractFranchiseRoot('Магическая битва 0. Фильм')).toBe('Магическая битва');
    expect(extractFranchiseRoot('Магическая битва: Казнь')).toBe('Магическая битва');
    expect(extractFranchiseRoot('劇場版 呪術廻戦 0')).toBe('呪術廻戦');
    expect(extractFranchiseRoot('劇場版総集編 呪術廻戦 懐玉・玉折')).toBe('呪術廻戦 懐玉・玉折');
    expect(extractFranchiseRoot('Блич: Тысячелетняя кровавая война')).toBe('Блич');
    expect(extractFranchiseRoot('Дюна: Часть вторая')).toBe('Дюна');
  });

  it('prevents false positives for non-anime while accepting subtitle/sequel delimiters', () => {
    expect(matchesFranchiseRoot('Дюна: Пророчество', 'Дюна', true)).toBe(true);
    expect(matchesFranchiseRoot('Дюна: Часть вторая', 'Дюна', true)).toBe(true);
    expect(matchesFranchiseRoot('Interstellar Wars', 'Interstellar', true)).toBe(false);
    expect(matchesFranchiseRoot('Магическая битва 0. Фильм', 'МАГИЧЕСКАЯ БИТВА', false)).toBe(
      true
    );
    expect(matchesFranchiseRoot('劇場版総集編 呪術廻戦 懐玉・玉折', '呪術廻戦', false)).toBe(
      true
    );
    expect(matchesFranchiseRoot('BLEACH 千年血戦篇', 'BLEACH', false)).toBe(true);
  });
});

describe('fetchFranchiseWatchOrder', () => {
  it('assembles a TMDb movie collection chronologically and includes matching TV spin-offs', async () => {
    const duneDetails = makeMovieDetails({
      collection: {
        id: 726871,
        name: 'Коллекция «Дюна»',
        posterPath: null,
        backdropPath: null,
        parts: [
          {
            id: 438631,
            mediaType: 'movie',
            title: 'Дюна',
            originalTitle: 'Dune',
            overview: '',
            posterPath: '/dune1.jpg',
            backdropPath: null,
            releaseDate: '2021-09-15',
            releaseYear: '2021',
            voteAverage: 7.8,
            voteCount: 12000,
            genreIds: [878, 12],
            originalLanguage: 'en',
          },
          {
            id: 693134,
            mediaType: 'movie',
            title: 'Дюна: Часть вторая',
            originalTitle: 'Dune: Part Two',
            overview: '',
            posterPath: '/dune2.jpg',
            backdropPath: null,
            releaseDate: '2024-02-27',
            releaseYear: '2024',
            voteAverage: 8.2,
            voteCount: 5400,
            genreIds: [878, 12],
            originalLanguage: 'en',
          },
        ],
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('kinopoiskapiunofficial.tech')) {
          return jsonResponse({}, 404);
        }
        if (url.includes('/search/multi')) {
          return jsonResponse({
            page: 1,
            total_pages: 1,
            total_results: 2,
            results: [
              {
                id: 90228,
                media_type: 'tv',
                name: 'Дюна: Пророчество',
                original_name: 'Dune: Prophecy',
                first_air_date: '2024-11-17',
                genre_ids: [10765, 18],
                original_language: 'en',
                vote_average: 7.3,
                vote_count: 350,
              },
              {
                id: 999999,
                media_type: 'movie',
                title: 'Дюна: История создания',
                original_title: 'Making of Dune',
                release_date: '2021-10-01',
                genre_ids: [99],
                original_language: 'en',
                vote_average: 7.0,
                vote_count: 50,
              },
            ],
          });
        }
        if (url.includes('/tv/90228')) {
          return jsonResponse({
            id: 90228,
            seasons: [{ id: 1, season_number: 1, name: 'Сезон 1', episode_count: 6, air_date: '2024-11-17' }],
          });
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: duneDetails });

    expect(order.distinctTitleCount).toBe(3);
    expect(order.items.map((i) => i.title)).toEqual([
      'Дюна',
      'Дюна: Часть вторая',
      'Дюна: Пророчество',
    ]);
    // Documentary (genre 99) must be excluded
    expect(order.items.some((i) => i.id === 999999)).toBe(false);
    expect(order.sources).toContain('tmdb-collection');
    expect(getCachedFranchise('movie:693134')).not.toBeNull();
  });

  it('combines AniList + TMDb for Jujutsu Kaisen: expands merged TV seasons alongside movies with relation labels', async () => {
    const jjkDetails = makeTvDetails({
      id: 95479,
      mediaType: 'tv',
      title: 'МАГИЧЕСКАЯ БИТВА',
      originalTitle: '呪術廻戦',
      englishTitle: 'JUJUTSU KAISEN',
      releaseDate: '2020-10-03',
      releaseYear: '2020',
      genreIds: [16, 10759, 10765],
      genres: [{ id: 16, name: 'Анимация' }],
      originalLanguage: 'ja',
      numberOfSeasons: 1,
      numberOfEpisodes: 59,
      seasons: [
        {
          id: 1,
          seasonNumber: 1,
          name: 'Сезон 1',
          episodeCount: 59,
          airDate: '2020-10-03',
        },
      ],
      kpId: 1309707,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('kinopoiskapiunofficial.tech')) {
          return jsonResponse({}, 404);
        }
        if (url.includes('graphql.anilist.co')) {
          return jsonResponse({
            data: {
              Page: {
                media: [
                  {
                    id: 113415,
                    type: 'ANIME',
                    format: 'TV',
                    status: 'FINISHED',
                    episodes: 24,
                    startDate: { year: 2020, month: 10, day: 3 },
                    title: { romaji: 'Jujutsu Kaisen', english: 'JUJUTSU KAISEN', native: '呪術廻戦' },
                    relations: {
                      edges: [
                        {
                          relationType: 'PREQUEL',
                          node: {
                            id: 131573,
                            type: 'ANIME',
                            format: 'MOVIE',
                            status: 'FINISHED',
                            episodes: 1,
                            startDate: { year: 2021, month: 12, day: 24 },
                            title: {
                              romaji: 'Jujutsu Kaisen 0',
                              english: 'JUJUTSU KAISEN 0',
                              native: '劇場版 呪術廻戦 0',
                            },
                            relations: { edges: [] },
                          },
                        },
                        {
                          relationType: 'SEQUEL',
                          node: {
                            id: 145064,
                            type: 'ANIME',
                            format: 'TV',
                            status: 'FINISHED',
                            episodes: 23,
                            startDate: { year: 2023, month: 7, day: 6 },
                            title: {
                              romaji: 'Jujutsu Kaisen 2nd Season',
                              english: 'JUJUTSU KAISEN Season 2',
                              native: '呪術廻戦 2期',
                            },
                            relations: {
                              edges: [
                                {
                                  relationType: 'SUMMARY',
                                  node: {
                                    id: 180001,
                                    type: 'ANIME',
                                    format: 'MOVIE',
                                    status: 'FINISHED',
                                    episodes: 1,
                                    startDate: { year: 2025, month: 5, day: 30 },
                                    title: {
                                      romaji: 'Jujutsu Kaisen: Execution',
                                      english: 'Jujutsu Kaisen: Execution',
                                      native: '劇場版 呪術廻戦 死滅回游',
                                    },
                                  },
                                },
                              ],
                            },
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          });
        }
        if (url.includes('/search/multi')) {
          return jsonResponse({
            page: 1,
            total_pages: 1,
            total_results: 3,
            results: [
              {
                id: 95479,
                media_type: 'tv',
                name: 'МАГИЧЕСКАЯ БИТВА',
                original_name: '呪術廻戦',
                first_air_date: '2020-10-03',
                genre_ids: [16, 10759],
                original_language: 'ja',
                vote_average: 8.6,
                vote_count: 3500,
              },
              {
                id: 810693,
                media_type: 'movie',
                title: 'Магическая битва 0. Фильм',
                original_title: '劇場版 呪術廻戦 0',
                release_date: '2021-12-24',
                genre_ids: [16, 28, 14],
                original_language: 'ja',
                vote_average: 8.1,
                vote_count: 1600,
              },
              {
                id: 1412345,
                media_type: 'movie',
                title: 'Магическая битва: Казнь',
                original_title: '劇場版 呪術廻戦 死滅回游',
                release_date: '2025-05-30',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_average: 6.1,
                vote_count: 80,
              },
            ],
          });
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: jjkDetails });

    expect(order.distinctTitleCount).toBe(3);
    expect(order.items.map((i) => ({ key: i.key, year: i.releaseYear, subtitle: i.subtitle }))).toEqual([
      { key: 'tv:95479:s1', year: '2020', subtitle: 'сезон, 24 сер.' },
      { key: 'movie:810693', year: '2021', subtitle: 'фильм, предыстория' },
      { key: 'tv:95479:s2', year: '2023', subtitle: 'сезон, 23 сер.' },
      { key: 'movie:1412345', year: '2025', subtitle: 'фильм, компиляция' },
    ]);
  });

  it('links differently-named TV/movie franchises via Kinopoisk sequels_and_prequels and skips caching on 429', async () => {
    const bbDetails = makeTvDetails({
      id: 1396,
      title: 'Во все тяжкие',
      originalTitle: 'Breaking Bad',
      englishTitle: 'Breaking Bad',
      releaseDate: '2008-01-20',
      releaseYear: '2008',
      genreIds: [18, 80],
      genres: [{ id: 18, name: 'Драма' }],
      originalLanguage: 'en',
      numberOfSeasons: 2,
      seasons: [
        { id: 1, seasonNumber: 1, name: 'Сезон 1', episodeCount: 7, airDate: '2008-01-20' },
        { id: 2, seasonNumber: 2, name: 'Сезон 2', episodeCount: 13, airDate: '2009-03-08' },
      ],
      kpId: 404900,
    });

    // First test: 429 from KP must NOT cache empty result
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('kinopoiskapiunofficial.tech')) {
          return jsonResponse({ message: 'Rate limit' }, 429);
        }
        return jsonResponse({ page: 1, total_pages: 1, total_results: 0, results: [] });
      })
    );

    const limited = await fetchFranchiseWatchOrder({ details: bbDetails });
    expect(limited.distinctTitleCount).toBe(1);
    expect(getCachedFranchise('tv:1396')).toBeNull();

    // Second test: KP succeeds and resolves Better Call Saul + El Camino
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('kinopoiskapiunofficial.tech')) {
          return jsonResponse([
            {
              filmId: 796660,
              nameRu: 'Лучше звоните Солу',
              nameEn: 'Better Call Saul',
              nameOriginal: 'Better Call Saul',
              relationType: 'PREQUEL',
            },
            {
              filmId: 1207763,
              nameRu: 'El Camino: Во все тяжкие',
              nameEn: 'El Camino: A Breaking Bad Movie',
              nameOriginal: 'El Camino: A Breaking Bad Movie',
              relationType: 'SEQUEL',
            },
          ]);
        }
        if (url.includes('/search/multi') && url.includes('Better+Call+Saul')) {
          return jsonResponse({
            page: 1,
            total_pages: 1,
            total_results: 1,
            results: [
              {
                id: 60059,
                media_type: 'tv',
                name: 'Лучше звоните Солу',
                original_name: 'Better Call Saul',
                first_air_date: '2015-02-08',
                genre_ids: [18, 80],
                original_language: 'en',
                vote_average: 8.7,
                vote_count: 5000,
              },
            ],
          });
        }
        if (url.includes('/search/multi') && url.includes('El+Camino')) {
          return jsonResponse({
            page: 1,
            total_pages: 1,
            total_results: 1,
            results: [
              {
                id: 559969,
                media_type: 'movie',
                title: 'El Camino: Во все тяжкие',
                original_title: 'El Camino: A Breaking Bad Movie',
                release_date: '2019-10-11',
                genre_ids: [80, 18, 53],
                original_language: 'en',
                vote_average: 7.0,
                vote_count: 4500,
              },
            ],
          });
        }
        if (url.includes('/tv/60059')) {
          return jsonResponse({
            id: 60059,
            seasons: [
              { id: 10, season_number: 1, name: 'Сезон 1', episode_count: 10, air_date: '2015-02-08' },
            ],
          });
        }
        return jsonResponse({ page: 1, total_pages: 1, total_results: 0, results: [] });
      })
    );

    const resolved = await fetchFranchiseWatchOrder({ details: bbDetails });
    expect(resolved.distinctTitleCount).toBe(3);
    expect(resolved.sources).toContain('kinopoisk');
    expect(resolved.items.map((i) => i.key)).toEqual([
      'tv:1396:s1',
      'tv:1396:s2',
      'tv:60059',
      'movie:559969',
    ]);
    expect(resolved.items.find((i) => i.key === 'movie:559969')?.subtitle).toBe(
      'фильм, продолжение'
    );
    expect(getCachedFranchise('tv:1396')).not.toBeNull();
  });

  it('hides watch order for a standalone multi-season TV show without movies or spin-offs', async () => {
    const standaloneTv = makeTvDetails({
      id: 93405,
      title: 'Игра в кальмара',
      originalTitle: '오징어 게임',
      englishTitle: 'Squid Game',
      originalLanguage: 'ko',
      genreIds: [10759, 9648, 18],
      numberOfSeasons: 3,
      seasons: [
        { id: 1, seasonNumber: 1, name: 'Сезон 1', episodeCount: 9, airDate: '2021-09-17' },
        { id: 2, seasonNumber: 2, name: 'Сезон 2', episodeCount: 7, airDate: '2024-12-26' },
        { id: 3, seasonNumber: 3, name: 'Сезон 3', episodeCount: 6, airDate: '2025-06-27' },
      ],
      kpId: null,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          page: 1,
          total_pages: 1,
          total_results: 1,
          results: [
            {
              id: 93405,
              media_type: 'tv',
              name: 'Игра в кальмара',
              original_name: '오징어 게임',
              first_air_date: '2021-09-17',
              genre_ids: [10759, 9648, 18],
              original_language: 'ko',
              vote_count: 14000,
            },
          ],
        })
      )
    );

    const order = await fetchFranchiseWatchOrder({ details: standaloneTv });
    expect(order.distinctTitleCount).toBe(1);
    expect(order.items).toEqual([]);
  });

  it('keeps long-running TV shows (>8 seasons) collapsed to one compact row alongside franchise movies', async () => {
    const bleachDetails = makeTvDetails({
      id: 30984,
      title: 'Блич',
      originalTitle: 'BLEACH',
      englishTitle: 'Bleach',
      releaseDate: '2004-10-05',
      releaseYear: '2004',
      genreIds: [16, 10759],
      genres: [{ id: 16, name: 'Анимация' }],
      originalLanguage: 'ja',
      numberOfSeasons: 16,
      seasons: Array.from({ length: 16 }, (_, idx) => ({
        id: idx + 1,
        seasonNumber: idx + 1,
        name: `Сезон ${idx + 1}`,
        episodeCount: 22,
        airDate: `${2004 + Math.floor(idx / 2)}-01-01`,
      })),
      kpId: null,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('graphql.anilist.co')) {
          return jsonResponse({ data: { Page: { media: [] } } });
        }
        if (url.includes('/search/multi')) {
          return jsonResponse({
            page: 1,
            total_pages: 1,
            total_results: 2,
            results: [
              {
                id: 30984,
                media_type: 'tv',
                name: 'Блич',
                original_name: 'BLEACH',
                first_air_date: '2004-10-05',
                genre_ids: [16, 10759],
                original_language: 'ja',
                vote_count: 2000,
              },
              {
                id: 14069,
                media_type: 'movie',
                title: 'Блич: Воспоминания ни о ком',
                original_title: '劇場版 BLEACH MEMORIES OF NOBODY',
                release_date: '2006-12-16',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_count: 400,
              },
            ],
          });
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: bleachDetails });
    expect(order.distinctTitleCount).toBe(2);
    expect(order.items).toHaveLength(2);
    expect(order.items[0]).toMatchObject({
      key: 'tv:30984',
      kind: 'tv',
      subtitle: 'сериал, 16 сез.',
    });
    expect(order.items[1]).toMatchObject({
      key: 'movie:14069',
      kind: 'movie',
    });
  });

  it('serves demo franchise order cleanly without a TMDb API key', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', '');
    const duneDemo = makeMovieDetails({ id: 693134, collection: null });

    const order = await fetchFranchiseWatchOrder({ details: duneDemo });
    expect(order.sources).toEqual(['demo']);
    expect(order.distinctTitleCount).toBe(2);
    expect(order.items.map((i) => i.id)).toEqual([438631, 693134]);
  });
});
