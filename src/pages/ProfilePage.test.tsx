import { fireEvent, screen } from '@testing-library/react';
import { Link } from 'react-router-dom';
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

  it('returns to the "watching" tab when navigating from ?tab=settings back to /profile', () => {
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
    renderWithProviders(
      <>
        <Link to="/profile">Назад в профиль</Link>
        <ProfilePage />
      </>,
      { url: '/profile?tab=settings' }
    );
    expect(screen.queryByText('Смотрю сейчас')).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Назад в профиль' }));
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

describe('ProfilePage Watching list UX', () => {
  it('shows Season/Episode badge, resume link, and 1-click complete action for watching TV shows', () => {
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
          season: 3,
          episode: 9,
          voiceover: 'LostFilm',
          addedAt: 1,
          updatedAt: 2,
        },
      },
    });

    renderWithProviders(<ProfilePage />, { url: '/profile' });

    expect(screen.getByText('Сезон 3 · Серия 9')).toBeTruthy();
    expect(screen.getByText('LostFilm')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Продолжить' }).getAttribute('href')).toBe(
      '/watch/tv/1399?resume=1'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Закончил просмотр' }));
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('completed');
    expect(screen.queryByText('Игра престолов')).toBeNull();
  });
});
