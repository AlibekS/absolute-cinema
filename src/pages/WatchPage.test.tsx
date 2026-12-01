import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const videoPlayerMock = vi.fn();

vi.mock('../services/tmdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tmdb')>();
  return { ...actual, fetchMediaDetails: vi.fn() };
});
vi.mock('../services/franchise', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/franchise')>();
  return { ...actual, fetchFranchiseWatchOrder: vi.fn() };
});
vi.mock('../components/VideoPlayer', () => ({
  VideoPlayer: (props: Record<string, unknown>) => {
    videoPlayerMock(props);
    return <div id="video-player-section" data-testid="mock-video-player" />;
  },
}));

import { fetchFranchiseWatchOrder } from '../services/franchise';
import { fetchMediaDetails } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import { makeTvDetails } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { WatchPage } from './WatchPage';

function renderWatch(details = makeTvDetails(), search = '') {
  vi.mocked(fetchMediaDetails).mockResolvedValue({ details, isDemoMode: false });
  return renderWithProviders(<WatchPage />, {
    url: `/watch/${details.mediaType}/${details.id}${search}`,
    path: '/watch/:type/:id',
  });
}

function hasStrayZeroTextNode(element: Element): boolean {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === '0'
  );
}

beforeEach(() => {
  useUserStore.setState(useUserStore.getInitialState(), true);
  videoPlayerMock.mockClear();
  vi.mocked(fetchFranchiseWatchOrder).mockResolvedValue({
    franchiseTitle: 'Тестовый сериал',
    distinctTitleCount: 1,
    items: [],
    sources: [],
    fetchedAt: Date.now(),
  });
});

describe('WatchPage metadata', () => {
  it('does not render a stray "0" when runtime or season count is zero', async () => {
    renderWatch(makeTvDetails({ runtime: 0, numberOfSeasons: 0, numberOfEpisodes: 0 }));

    const yearChip = await screen.findByText('2011');
    const metaRow = yearChip.parentElement as HTMLElement;
    expect(hasStrayZeroTextNode(metaRow)).toBe(false);
    expect(metaRow.textContent).not.toMatch(/мин|сез\./);
  });

  it('shows runtime and seasons when they are known', async () => {
    renderWatch();
    expect(await screen.findByText(/~55 мин \/ серия/)).toBeTruthy();
    expect(screen.getByText(/2 сез\./)).toBeTruthy();
  });

  it('links a genre chip to the catalog filtered by that genre', async () => {
    renderWatch();
    const link = await screen.findByRole('link', { name: 'Фантастика и Фэнтези' });
    expect(link.getAttribute('href')).toBe('/catalog?category=tv&genres=10765');
  });
});

describe('WatchPage franchise watch order', () => {
  it('renders WatchOrderSection instead of the old bottom Franchise carousel while keeping Similar', async () => {
    vi.mocked(fetchFranchiseWatchOrder).mockResolvedValue({
      franchiseTitle: 'Магическая битва',
      distinctTitleCount: 2,
      sources: ['tmdb-search'],
      fetchedAt: Date.now(),
      items: [
        {
          key: 'tv:1399:s1',
          mediaType: 'tv',
          id: 1399,
          seasonNumber: 1,
          title: 'Тестовый сериал · Сезон 1',
          originalTitle: 'Test Series',
          posterPath: '/poster.jpg',
          releaseDate: '2020-10-03',
          releaseYear: '2020',
          kind: 'season',
          subtitle: 'сезон, 10 сер.',
        },
        {
          key: 'movie:810693',
          mediaType: 'movie',
          id: 810693,
          title: 'Тестовый фильм 0',
          originalTitle: 'Test Movie 0',
          posterPath: '/m.jpg',
          releaseDate: '2021-12-24',
          releaseYear: '2021',
          kind: 'movie',
          subtitle: 'фильм, предыстория',
        },
        {
          key: 'tv:1399:s2',
          mediaType: 'tv',
          id: 1399,
          seasonNumber: 2,
          title: 'Тестовый сериал · Сезон 2',
          originalTitle: 'Test Series',
          posterPath: '/poster.jpg',
          releaseDate: '2023-07-06',
          releaseYear: '2023',
          kind: 'season',
          subtitle: 'сезон, 10 сер.',
        },
      ],
    });

    const detailsWithCollectionAndSimilar = makeTvDetails({
      collection: {
        id: 100,
        name: 'Старая коллекция',
        posterPath: null,
        backdropPath: null,
        parts: [
          {
            id: 1,
            mediaType: 'movie',
            title: 'Часть 1',
            originalTitle: 'Part 1',
            overview: '',
            posterPath: null,
            backdropPath: null,
            releaseDate: '2020-01-01',
            releaseYear: '2020',
            voteAverage: 7.5,
            voteCount: 100,
            genreIds: [18],
          },
          {
            id: 2,
            mediaType: 'movie',
            title: 'Часть 2',
            originalTitle: 'Part 2',
            overview: '',
            posterPath: null,
            backdropPath: null,
            releaseDate: '2022-01-01',
            releaseYear: '2022',
            voteAverage: 7.8,
            voteCount: 100,
            genreIds: [18],
          },
        ],
      },
      similar: [
        {
          id: 777,
          mediaType: 'tv',
          title: 'Похожий тайтл',
          originalTitle: 'Similar Show',
          overview: '',
          posterPath: null,
          backdropPath: null,
          releaseDate: '2019-01-01',
          releaseYear: '2019',
          voteAverage: 8.0,
          voteCount: 500,
          genreIds: [10765],
        },
      ],
    });

    renderWatch(detailsWithCollectionAndSimilar);

    const button = await screen.findByRole('button', { name: /Порядок просмотра/ });
    expect(button).toBeTruthy();

    // Old duplicate bottom "Франшиза: ..." carousel must not render
    expect(screen.queryByText(/Франшиза: Старая коллекция/)).toBeNull();
    // "Похожие сериалы" must remain intact
    expect(screen.getByText('Похожие сериалы')).toBeTruthy();

    // Expanding and clicking Season 2 passes requestedSeason=2 to VideoPlayer
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('button', { name: 'Тестовый сериал · Сезон 2' }));

    const lastCall = videoPlayerMock.mock.calls.at(-1)?.[0] as
      | { requestedSeason?: { season: number } | null }
      | undefined;
    expect(lastCall?.requestedSeason?.season).toBe(2);
  });

  it('passes ?season=2 from the URL to VideoPlayer on initial render', async () => {
    renderWatch(makeTvDetails(), '?season=2');
    await screen.findByTestId('mock-video-player');

    const lastCall = videoPlayerMock.mock.calls.at(-1)?.[0] as
      | { requestedSeason?: { season: number } | null }
      | undefined;
    expect(lastCall?.requestedSeason?.season).toBe(2);
  });
});
