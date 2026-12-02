import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTvDetails } from '../test/fixtures';
import type { MediaDetails } from '../types/media';
import {
  clearFranchiseCache,
  extractFranchiseRoot,
  fetchFranchiseWatchOrder,
  getCachedFranchise,
  isRecapOrCompilationItem,
  matchesFranchiseRoot,
} from './franchise';
import { clearRuAvailabilityCache } from './ruPlayers';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function playableRuResponse(): Response {
  return jsonResponse({
    data: [{ type: 'Alloha', iframeUrl: 'https://alloha.example/embed/1', translations: [] }],
  });
}

function emptyRuResponse(): Response {
  return jsonResponse({
    data: [{ type: 'Alloha', iframeUrl: null, translations: [] }],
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
  clearRuAvailabilityCache();
  vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-test-key');
  vi.stubEnv('VITE_KP_API_KEY', 'kp-test-key');
});

afterEach(() => {
  clearFranchiseCache();
  clearRuAvailabilityCache();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('franchise helpers and recap detection', () => {
  it('extracts clean franchise roots for Russian, English, and Japanese anime titles', () => {
    expect(extractFranchiseRoot('Магическая битва 0. Фильм')).toBe('Магическая битва');
    expect(extractFranchiseRoot('Магическая битва: Казнь')).toBe('Магическая битва');
    expect(extractFranchiseRoot('劇場版 呪術廻戦 0')).toBe('呪術廻戦');
    expect(extractFranchiseRoot('劇場版総集編 呪術廻戦 懐玉・玉折')).toBe('呪術廻戦 懐玉・玉折');
    expect(extractFranchiseRoot('Блич: Тысячелетняя кровавая война')).toBe('Блич');
    expect(extractFranchiseRoot('Дюна: Часть вторая')).toBe('Дюна');
  });

  it('detects Japanese recap/compilation specials and untranslated anime movies', () => {
    expect(
      isRecapOrCompilationItem({
        mediaType: 'movie',
        title: '鬼滅の刃 浅草編',
        originalTitle: '鬼滅の刃 浅草編',
        overview: 'A recap of Kimetsu no Yaiba episodes 6-10.',
      })
    ).toBe(true);
    expect(
      isRecapOrCompilationItem({
        mediaType: 'movie',
        title: 'Магическая битва: Казнь',
        originalTitle: '劇場版 呪術廻戦『渋谷事変 特別編集版』×『死滅回游 先行上映』',
        overview: '',
      })
    ).toBe(true);
    expect(
      isRecapOrCompilationItem({
        mediaType: 'movie',
        title: 'Магическая битва 0. Фильм',
        originalTitle: '劇場版 呪術廻戦 0',
        overview: 'Юта Оккоцу поступает в Токийский техникум магии.',
      })
    ).toBe(false);
  });

  it('matches anime franchise roots accurately', () => {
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
  it('never links unrelated homonym TV shows for non-anime films (Nolan Odyssey 2026 vs 1992 TV series)', async () => {
    const odysseyDetails = makeMovieDetails({
      id: 1368337,
      title: 'Одиссея',
      originalTitle: 'The Odyssey',
      englishTitle: 'The Odyssey',
      releaseDate: '2026-07-17',
      releaseYear: '2026',
      genreIds: [12, 28, 14],
      genres: [
        { id: 12, name: 'Приключения' },
        { id: 28, name: 'Боевик' },
        { id: 14, name: 'Фэнтези' },
      ],
      collection: null,
      imdbId: 'tt33764258',
      kpId: 6600001,
    });

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url);
        if (url.includes('kinopoiskapiunofficial.tech')) {
          // Even if KP lists an older adaptation as REMAKE, it must be ignored
          return jsonResponse([
            {
              filmId: 229098,
              nameRu: 'Одиссея',
              nameEn: 'The Odyssey',
              nameOriginal: 'The Odyssey',
              relationType: 'REMAKE',
            },
          ]);
        }
        return jsonResponse({ page: 1, total_pages: 1, total_results: 0, results: [] });
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: odysseyDetails });

    expect(order.distinctTitleCount).toBe(1);
    expect(order.items).toEqual([]);
    // Must not perform loose TMDb /search/multi for non-anime titles
    expect(requestedUrls.some((u) => u.includes('/search/multi'))).toBe(false);
  });

  it('assembles a TMDb movie collection with playable released parts only and drops unreleased sequels', async () => {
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
          {
            id: 999003,
            mediaType: 'movie',
            title: 'Дюна: Часть третья',
            originalTitle: 'Dune: Part Three',
            overview: '',
            posterPath: null,
            backdropPath: null,
            releaseDate: '2099-12-18',
            releaseYear: '2099',
            voteAverage: 0,
            voteCount: 0,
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
        if (url.includes('/movie/438631/external_ids')) {
          return jsonResponse({ imdb_id: 'tt1160419' });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          return playableRuResponse();
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: duneDetails });

    expect(order.distinctTitleCount).toBe(2);
    expect(order.items.map((i) => i.title)).toEqual(['Дюна', 'Дюна: Часть вторая']);
    expect(order.sources).toContain('tmdb-collection');
    expect(getCachedFranchise('movie:693134')).not.toBeNull();
  });

  it('drops anime recaps/compilations (SUMMARY, ALTERNATIVE MOVIE, 総集編) and keeps only playable core seasons & movies', async () => {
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
      imdbId: 'tt12343534',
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
                              native: '呪術廻戦 0',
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
                              native: '呪術廻戦 第2期',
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
                                      native: '呪術廻戦『渋谷事変 特別編集版』×『死滅回游 先行上映』',
                                    },
                                  },
                                },
                                {
                                  relationType: 'ALTERNATIVE',
                                  node: {
                                    id: 180002,
                                    type: 'ANIME',
                                    format: 'MOVIE',
                                    status: 'FINISHED',
                                    episodes: 1,
                                    startDate: { year: 2025, month: 5, day: 30 },
                                    title: {
                                      romaji: 'Jujutsu Kaisen: Hidden Inventory Movie',
                                      english: 'JUJUTSU KAISEN: Hidden Inventory / Premature Death – The Movie',
                                      native: '呪術廻戦 懐玉・玉折',
                                    },
                                  },
                                },
                                {
                                  relationType: 'SEQUEL',
                                  node: {
                                    id: 190003,
                                    type: 'ANIME',
                                    format: 'TV',
                                    status: 'NOT_YET_RELEASED',
                                    episodes: null,
                                    startDate: { year: 2099, month: 1, day: 1 },
                                    title: {
                                      romaji: 'Jujutsu Kaisen Season 3',
                                      english: 'JUJUTSU KAISEN Season 3',
                                      native: '呪術廻戦 第3期',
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
            total_results: 4,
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
                original_title: '劇場版 呪術廻戦『渋谷事変 特別編集版』×『死滅回游 先行上映』',
                release_date: '2025-05-30',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_average: 6.1,
                vote_count: 80,
              },
              {
                id: 1412346,
                media_type: 'movie',
                title: 'Магическая битва: Пагубный талант',
                original_title: '劇場版総集編 呪術廻戦 懐玉・玉折',
                release_date: '2025-05-30',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_average: 8.7,
                vote_count: 120,
              },
            ],
          });
        }
        if (url.includes('/movie/810693/external_ids')) {
          return jsonResponse({ imdb_id: 'tt14331144' });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          return playableRuResponse();
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: jjkDetails });

    expect(order.distinctTitleCount).toBe(2);
    expect(order.items.map((i) => ({ key: i.key, year: i.releaseYear, subtitle: i.subtitle }))).toEqual([
      { key: 'tv:95479:s1', year: '2020', subtitle: 'сезон, 24 сер.' },
      { key: 'movie:810693', year: '2021', subtitle: 'фильм, предыстория' },
      { key: 'tv:95479:s2', year: '2023', subtitle: 'сезон, 23 сер.' },
    ]);
  });

  it('filters out released movies with 0 RU player streams and ignores Demon Slayer 総集編 recap collections', async () => {
    const demonSlayerRecapDetails = makeMovieDetails({
      id: 820232,
      title: '鬼滅の刃 浅草編',
      originalTitle: '鬼滅の刃 浅草編',
      englishTitle: 'Demon Slayer: Kimetsu no Yaiba – Asakusa Arc',
      overview: 'A recap of Kimetsu no Yaiba episodes 6-10.',
      releaseDate: '2022-09-12',
      releaseYear: '2022',
      genreIds: [16, 28, 14],
      genres: [{ id: 16, name: 'Анимация' }],
      originalLanguage: 'ja',
      imdbId: 'tt14888874',
      kpId: null,
      collection: {
        id: 123456,
        name: '鬼滅の刃 (総集編)',
        posterPath: null,
        backdropPath: null,
        parts: [
          {
            id: 820232,
            mediaType: 'movie',
            title: '鬼滅の刃 浅草編',
            originalTitle: '鬼滅の刃 浅草編',
            overview: '',
            posterPath: null,
            backdropPath: null,
            releaseDate: '2022-09-12',
            releaseYear: '2022',
            voteAverage: 7.6,
            voteCount: 20,
            genreIds: [16],
            originalLanguage: 'ja',
          },
          {
            id: 820233,
            mediaType: 'movie',
            title: '鬼滅の刃 遊郭決戦編',
            originalTitle: '鬼滅の刃 遊郭決戦編',
            overview: '',
            posterPath: null,
            backdropPath: null,
            releaseDate: '2023-04-08',
            releaseYear: '2023',
            voteAverage: 7.5,
            voteCount: 15,
            genreIds: [16],
            originalLanguage: 'ja',
          },
        ],
      },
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
            total_results: 3,
            results: [
              {
                id: 85937,
                media_type: 'tv',
                name: 'Истребитель демонов',
                original_name: '鬼滅の刃',
                first_air_date: '2019-04-06',
                genre_ids: [16, 10759],
                original_language: 'ja',
                vote_count: 6000,
              },
              {
                id: 635302,
                media_type: 'movie',
                title: 'Истребитель демонов: Поезд «Бесконечный»',
                original_title: '劇場版「鬼滅の刃」無限列車編',
                release_date: '2020-10-16',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_count: 3800,
              },
              {
                id: 999111,
                media_type: 'movie',
                title: 'Истребитель демонов: Недоступный фильм',
                original_title: '劇場版 鬼滅の刃',
                release_date: '2021-05-01',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_count: 100,
              },
            ],
          });
        }
        if (url.includes('/tv/85937/external_ids')) {
          return jsonResponse({ imdb_id: 'tt9335498' });
        }
        if (url.includes('/movie/635302/external_ids')) {
          return jsonResponse({ imdb_id: 'tt11032374' });
        }
        if (url.includes('/movie/999111/external_ids')) {
          return jsonResponse({ imdb_id: 'tt0000999' });
        }
        if (url.includes('/tv/85937')) {
          return jsonResponse({
            id: 85937,
            seasons: [
              { id: 1, season_number: 1, name: 'Сезон 1', episode_count: 26, air_date: '2019-04-06' },
            ],
          });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          if (url.includes('tt0000999')) return emptyRuResponse();
          return playableRuResponse();
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: demonSlayerRecapDetails });

    expect(order.distinctTitleCount).toBe(2);
    expect(order.items.map((i) => i.id)).toEqual([85937, 635302]);
    // Both Japanese recaps AND the unplayable movie (0 RU streams) are absent
    expect(order.items.some((i) => i.id === 820232 || i.id === 820233 || i.id === 999111)).toBe(
      false
    );
  });

  it('preserves original sequel movies (Demon Slayer Mugen Train) even when a later TV arc links back via ALTERNATIVE', async () => {
    const dsTv = makeTvDetails({
      id: 85937,
      title: 'Клинок, рассекающий демонов',
      originalTitle: '鬼滅の刃',
      englishTitle: 'Demon Slayer: Kimetsu no Yaiba',
      releaseDate: '2019-04-06',
      releaseYear: '2019',
      genreIds: [16, 10759],
      genres: [{ id: 16, name: 'Анимация' }],
      originalLanguage: 'ja',
      numberOfSeasons: 2,
      seasons: [
        { id: 1, seasonNumber: 1, name: 'Сезон 1', episodeCount: 26, airDate: '2019-04-06' },
        { id: 2, seasonNumber: 2, name: 'Сезон 2', episodeCount: 18, airDate: '2021-10-10' },
      ],
      imdbId: 'tt9335498',
      kpId: null,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('graphql.anilist.co')) {
          return jsonResponse({
            data: {
              Page: {
                media: [
                  {
                    id: 101922,
                    type: 'ANIME',
                    format: 'TV',
                    status: 'FINISHED',
                    episodes: 26,
                    startDate: { year: 2019, month: 4, day: 6 },
                    title: {
                      romaji: 'Kimetsu no Yaiba',
                      english: 'Demon Slayer: Kimetsu no Yaiba',
                      native: '鬼滅の刃',
                    },
                    relations: {
                      edges: [
                        {
                          relationType: 'SEQUEL',
                          node: {
                            id: 112151,
                            type: 'ANIME',
                            format: 'MOVIE',
                            status: 'FINISHED',
                            episodes: 1,
                            startDate: { year: 2020, month: 10, day: 16 },
                            title: {
                              romaji: 'Kimetsu no Yaiba: Mugen Ressha-hen',
                              english: 'Demon Slayer -Kimetsu no Yaiba- The Movie: Mugen Train',
                              native: '劇場版「鬼滅の刃」無限列車編',
                            },
                            relations: { edges: [] },
                          },
                        },
                        {
                          relationType: 'SEQUEL',
                          node: {
                            id: 129874,
                            type: 'ANIME',
                            format: 'TV',
                            status: 'FINISHED',
                            episodes: 7,
                            startDate: { year: 2021, month: 10, day: 10 },
                            title: {
                              romaji: 'Kimetsu no Yaiba: Mugen Ressha-hen (TV)',
                              english: 'Demon Slayer: Kimetsu no Yaiba Mugen Train Arc',
                              native: '鬼滅の刃 無限列車編',
                            },
                            relations: {
                              edges: [
                                {
                                  // Real AniList back-edge from the TV version to the original 2020 movie
                                  relationType: 'ALTERNATIVE',
                                  node: {
                                    id: 112151,
                                    type: 'ANIME',
                                    format: 'MOVIE',
                                    status: 'FINISHED',
                                    episodes: 1,
                                    startDate: { year: 2020, month: 10, day: 16 },
                                    title: {
                                      romaji: 'Kimetsu no Yaiba: Mugen Ressha-hen',
                                      english: 'Demon Slayer -Kimetsu no Yaiba- The Movie: Mugen Train',
                                      native: '劇場版「鬼滅の刃」無限列車編',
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
            total_results: 2,
            results: [
              {
                id: 85937,
                media_type: 'tv',
                name: 'Клинок, рассекающий демонов',
                original_name: '鬼滅の刃',
                first_air_date: '2019-04-06',
                genre_ids: [16, 10759],
                original_language: 'ja',
                vote_count: 6000,
              },
              {
                id: 635302,
                media_type: 'movie',
                title: 'Клинок, рассекающий демонов: Поезд «Бесконечный»',
                original_title: '劇場版「鬼滅の刃」無限列車編',
                release_date: '2020-10-16',
                genre_ids: [16, 28],
                original_language: 'ja',
                vote_count: 3800,
              },
            ],
          });
        }
        if (url.includes('/movie/635302/external_ids')) {
          return jsonResponse({ imdb_id: 'tt11032374' });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          return playableRuResponse();
        }
        return jsonResponse({});
      })
    );

    const order = await fetchFranchiseWatchOrder({ details: dsTv });
    expect(order.distinctTitleCount).toBe(2);
    expect(order.items.map((i) => i.key)).toEqual(['tv:85937:s1', 'movie:635302', 'tv:85937:s2']);
  });

  it('links differently-named TV/movie franchises via Kinopoisk SEQUEL/PREQUEL and skips caching on 429', async () => {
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
      imdbId: 'tt0903747',
      kpId: 404900,
    });

    // First: 429 from KP must NOT cache empty result
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('kinopoiskapiunofficial.tech')) {
          return jsonResponse({ message: 'Rate limit' }, 429);
        }
        return jsonResponse({});
      })
    );

    const limited = await fetchFranchiseWatchOrder({ details: bbDetails });
    expect(limited.distinctTitleCount).toBe(1);
    expect(getCachedFranchise('tv:1396')).toBeNull();

    // Second: KP succeeds and resolves Better Call Saul + El Camino (both playable on RU balancers)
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
        if (url.includes('/tv/60059/external_ids')) {
          return jsonResponse({ imdb_id: 'tt3032476' });
        }
        if (url.includes('/movie/559969/external_ids')) {
          return jsonResponse({ imdb_id: 'tt9243946' });
        }
        if (url.includes('/tv/60059')) {
          return jsonResponse({
            id: 60059,
            seasons: [
              { id: 10, season_number: 1, name: 'Сезон 1', episode_count: 10, air_date: '2015-02-08' },
            ],
          });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          return playableRuResponse();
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

  it('keeps long-running TV shows (>8 seasons) collapsed to one compact row alongside playable franchise movies', async () => {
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
      imdbId: 'tt0434665',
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
        if (url.includes('/movie/14069/external_ids')) {
          return jsonResponse({ imdb_id: 'tt0843515' });
        }
        if (url.includes('fbphdplay.top/api/players')) {
          return playableRuResponse();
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
