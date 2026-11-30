import type { Genre, WatchStatus } from '../types/media';

export const MOVIE_GENRES: Record<number, string> = {
  28: 'Боевик',
  12: 'Приключения',
  16: 'Мультфильм',
  35: 'Комедия',
  80: 'Криминал',
  99: 'Документальный',
  18: 'Драма',
  10751: 'Семейный',
  14: 'Фэнтези',
  36: 'История',
  27: 'Ужасы',
  10402: 'Музыка',
  9648: 'Детектив',
  10749: 'Мелодрама',
  878: 'Фантастика',
  10770: 'ТВ-фильм',
  53: 'Триллер',
  10752: 'Военный',
  37: 'Вестерн',
};

export const TV_GENRES: Record<number, string> = {
  10759: 'Боевик и Приключения',
  16: 'Анимация',
  35: 'Комедия',
  80: 'Криминал',
  99: 'Документальный',
  18: 'Драма',
  10751: 'Семейный',
  10762: 'Детский',
  9648: 'Детектив',
  10763: 'Новости',
  10764: 'Реалити',
  10765: 'Фантастика и Фэнтези',
  10766: 'Мыльная опера',
  10767: 'Ток-шоу',
  10768: 'Война и Политика',
  37: 'Вестерн',
};

export const ALL_GENRES_MAP: Record<number, string> = {
  ...TV_GENRES,
  ...MOVIE_GENRES,
};

export const FILTER_GENRES: Genre[] = [
  { id: 28, name: 'Боевик' },
  { id: 12, name: 'Приключения' },
  { id: 878, name: 'Фантастика' },
  { id: 14, name: 'Фэнтези' },
  { id: 18, name: 'Драма' },
  { id: 35, name: 'Комедия' },
  { id: 53, name: 'Триллер' },
  { id: 80, name: 'Криминал' },
  { id: 9648, name: 'Детектив' },
  { id: 27, name: 'Ужасы' },
  { id: 16, name: 'Анимация / Аниме' },
  { id: 10749, name: 'Мелодрама' },
  { id: 36, name: 'История' },
  { id: 10751, name: 'Семейный' },
  { id: 99, name: 'Документальный' },
];

export function getGenreName(id: number): string | null {
  return ALL_GENRES_MAP[id] ?? null;
}

export function getPrimaryGenreLabel(genreIds: number[]): string {
  for (const id of genreIds) {
    const name = ALL_GENRES_MAP[id];
    if (name) return name;
  }
  return 'Кино';
}

export const WATCH_STATUS_META: Record<
  WatchStatus,
  { label: string; shortLabel: string; colorClass: string; badgeClass: string }
> = {
  watching: {
    label: 'Смотрю',
    shortLabel: 'Смотрю',
    colorClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  watchlist: {
    label: 'Буду смотреть',
    shortLabel: 'В списке',
    colorClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  completed: {
    label: 'Просмотрено',
    shortLabel: 'Просмотрено',
    colorClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  on_hold: {
    label: 'Отложено',
    shortLabel: 'Отложено',
    colorClass: 'text-zinc-300',
    badgeClass: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  },
  dropped: {
    label: 'Брошено',
    shortLabel: 'Брошено',
    colorClass: 'text-rose-400',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
};

export const WATCH_STATUS_ORDER: WatchStatus[] = [
  'watching',
  'watchlist',
  'completed',
  'on_hold',
  'dropped',
];
