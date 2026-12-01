export type MediaType = 'movie' | 'tv';

export type CatalogCategory = 'all' | 'movie' | 'tv' | 'anime';

export type WatchStatus =
  | 'watching'
  | 'watchlist'
  | 'completed'
  | 'on_hold'
  | 'dropped';

export interface Genre {
  id: number;
  name: string;
}

export interface MediaItem {
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  overview: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string;
  releaseYear: string;
  voteAverage: number;
  voteCount: number;
  genreIds: number[];
  originalLanguage?: string;
  popularity?: number;
  // Optional pre-populated external IDs / ratings (useful for demo mode & cached items)
  imdbId?: string | null;
  kpId?: number | null;
  imdbRating?: number | null;
  kpRating?: number | null;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface PersonSummary {
  id: number;
  name: string;
  profilePath: string | null;
  knownForDepartment: string;
  knownForTitles: string[];
}

export interface UserProfile {
  displayName: string;
  avatarId: string;
  avatarUrl: string | null;
}

export interface CrewMember {
  id: number;
  name: string;
  job: string;
}

export interface VideoTrailer {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  iso6391?: string;
}

export interface SeasonSummary {
  id: number;
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string | null;
  posterPath?: string | null;
}

export interface CollectionInfo {
  id: number;
  name: string;
  posterPath: string | null;
  backdropPath: string | null;
  parts: MediaItem[];
}

export interface MediaDetails extends MediaItem {
  englishTitle?: string;
  status?: string;
  tagline: string;
  genres: Genre[];
  runtime: number | null; // minutes
  countries: string[];
  certification: string | null; // e.g., "16+", "18+", "PG-13"
  director: string | null;
  cast: CastMember[];
  videos: VideoTrailer[];
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  seasons?: SeasonSummary[];
  collection?: CollectionInfo | null;
  similar: MediaItem[];
  recommendations: MediaItem[];
}

export type WatchOrderEntryKind = 'tv' | 'season' | 'movie' | 'ova' | 'special';

export interface WatchOrderItem {
  key: string;
  mediaType: MediaType;
  id: number;
  seasonNumber?: number;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  releaseDate: string;
  releaseYear: string;
  kind: WatchOrderEntryKind;
  subtitle: string;
  episodeCount?: number;
  voteAverage?: number;
  isUpcoming?: boolean;
}

export type FranchiseSource =
  | 'tmdb-collection'
  | 'tmdb-search'
  | 'kinopoisk'
  | 'anilist'
  | 'demo';

export interface FranchiseWatchOrder {
  franchiseTitle: string;
  distinctTitleCount: number;
  items: WatchOrderItem[];
  sources: FranchiseSource[];
  kpChecked?: boolean;
  fetchedAt: number;
}

export interface ExternalRatings {
  imdbRating: number | null;
  imdbVotes?: string | null;
  kpRating: number | null;
  kpId: number | null;
  tmdbRating: number | null;
  /** True when OMDb was actually queried (imdbId was known) */
  omdbChecked?: boolean;
  fetchedAt: number;
}

export interface UserMediaEntry {
  key: string; // `${mediaType}:${id}`
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  releaseYear: string;
  status: WatchStatus | null;
  isFavorite: boolean;
  personalRating: number | null; // 1..10
  season: number;
  episode: number;
  voiceover: string;
  imdbRating?: number | null;
  kpRating?: number | null;
  tmdbRating?: number | null;
  addedAt: number;
  updatedAt: number;
}

export interface CatalogFilters {
  category: CatalogCategory;
  genreIds: number[];
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number;
  sortBy: 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';
}
