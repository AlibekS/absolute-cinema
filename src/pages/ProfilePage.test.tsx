import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useUserStore } from '../store/useUserStore';
import { renderWithProviders } from '../test/render';
import { parseProfileTab, ProfilePage } from './ProfilePage';

beforeEach(() => {
  useUserStore.setState(useUserStore.getInitialState(), true);
});

describe('ProfilePage tabs', () => {
  it('accepts only known tabs from the URL', () => {
    expect(parseProfileTab('completed')).toBe('completed');
    expect(parseProfileTab('favorites')).toBe('favorites');
    expect(parseProfileTab('settings')).toBe('settings');
    expect(parseProfileTab('hacked')).toBeNull();
    expect(parseProfileTab(null)).toBeNull();
  });

  it('falls back to the "watching" tab for an unknown ?tab value', () => {
    useUserStore.setState({
      entries: {
        'movie:1': {
          key: 'movie:1',
          id: 1,
          mediaType: 'movie',
          title: 'Смотрю сейчас',
          originalTitle: 'Watching now',
          posterPath: null,
          releaseYear: '2020',
          status: 'watching',
          isFavorite: false,
          personalRating: null,
          season: 1,
          episode: 1,
          voiceover: '',
          addedAt: 1,
          updatedAt: 1,
        },
      },
    });
    renderWithProviders(<ProfilePage />, { url: '/profile?tab=unknown' });
    expect(screen.getByText('Смотрю сейчас')).toBeTruthy();
  });
});

describe('ProfilePage sync status', () => {
  it('shows a cloud sync error instead of claiming sync is active', () => {
    useUserStore.setState({
      user: {
        id: 'u1',
        email: 'user@example.com',
        displayName: 'Тест',
        avatarId: 'clapper',
        avatarUrl: null,
      },
      syncError: 'Не удалось синхронизировать с облаком: quota exceeded',
    });
    renderWithProviders(<ProfilePage />, { url: '/profile' });

    expect(screen.getByRole('alert').textContent).toMatch(/quota exceeded/);
    expect(screen.queryByText(/облачная синхронизация активна/)).toBeNull();
  });
});
