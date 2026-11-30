import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_MEDIA_ITEMS } from '../data/mockData';
import { useUserStore } from '../store/useUserStore';
import { renderWithProviders } from '../test/render';
import { HomePage } from './HomePage';

vi.mock('../services/tmdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tmdb')>();
  return {
    ...actual,
    fetchHomePageData: vi.fn(),
  };
});

vi.mock('../hooks/useExternalRatings', () => ({
  useExternalRatings: () => ({ data: null }),
}));

import { fetchHomePageData } from '../services/tmdb';

beforeEach(() => {
  useUserStore.setState(useUserStore.getInitialState(), true);
  vi.mocked(fetchHomePageData).mockResolvedValue({
    hero: MOCK_MEDIA_ITEMS[0],
    heroItems: [MOCK_MEDIA_ITEMS[0]],
    digitalReleases: [MOCK_MEDIA_ITEMS[0]],
    trending: [MOCK_MEDIA_ITEMS[0]],
    nowPlaying: [MOCK_MEDIA_ITEMS[0]],
    topTv: [],
    anime: [],
    topImdb: [],
    isDemoMode: true,
  });
});

describe('HomePage Continue Watching carousel', () => {
  it('shows Season/Episode badge, links to ?resume=1, and supports 1-click complete & remove', async () => {
    useUserStore.setState({
      entries: {
        'tv:1399': {
          key: 'tv:1399',
          id: 1399,
          mediaType: 'tv',
          title: 'Игра престолов',
          originalTitle: 'Game of Thrones',
          posterPath: null,
          releaseYear: '2011',
          status: 'watching',
          isFavorite: false,
          personalRating: null,
          season: 2,
          episode: 6,
          voiceover: 'LostFilm',
          addedAt: 1,
          updatedAt: 20,
        },
        'movie:693134': {
          key: 'movie:693134',
          id: 693134,
          mediaType: 'movie',
          title: 'Дюна: Часть вторая',
          originalTitle: 'Dune: Part Two',
          posterPath: null,
          releaseYear: '2024',
          status: 'watching',
          isFavorite: false,
          personalRating: null,
          season: 1,
          episode: 1,
          voiceover: '',
          addedAt: 1,
          updatedAt: 10,
        },
      },
    });

    renderWithProviders(<HomePage />);

    expect(await screen.findByText('Продолжить просмотр')).toBeTruthy();
    expect(screen.getByText('Сезон 2 · Серия 6')).toBeTruthy();

    const completeBtn = screen.getByRole('button', {
      name: 'Закончил просмотр: Игра престолов',
    });
    expect(completeBtn.closest('a')?.getAttribute('href')).toBe('/watch/tv/1399?resume=1');

    fireEvent.click(completeBtn);
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('completed');

    const removeBtn = screen.getByRole('button', {
      name: 'Убрать из «Смотрю»: Дюна: Часть вторая',
    });
    fireEvent.click(removeBtn);
    expect(useUserStore.getState().entries['movie:693134']).toBeUndefined();
  });
});
