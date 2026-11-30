import type { MediaDetails } from '../types/media';

export function makeTvDetails(patch: Partial<MediaDetails> = {}): MediaDetails {
  return {
    id: 1399,
    mediaType: 'tv',
    title: 'Тестовый сериал',
    originalTitle: 'Test Series',
    overview: 'Описание',
    posterPath: '/poster.jpg',
    backdropPath: null,
    releaseDate: '2011-04-17',
    releaseYear: '2011',
    voteAverage: 8.4,
    voteCount: 1000,
    genreIds: [10765],
    status: 'Ended',
    tagline: '',
    genres: [{ id: 10765, name: 'Фантастика и Фэнтези' }],
    runtime: 55,
    countries: ['США'],
    certification: null,
    director: null,
    cast: [],
    videos: [],
    numberOfSeasons: 2,
    numberOfEpisodes: 20,
    seasons: [
      { id: 1, seasonNumber: 1, name: 'Сезон 1', episodeCount: 10 },
      { id: 2, seasonNumber: 2, name: 'Сезон 2', episodeCount: 10 },
    ],
    collection: null,
    similar: [],
    recommendations: [],
    imdbId: 'tt0944947',
    kpId: 464963,
    ...patch,
  };
}
