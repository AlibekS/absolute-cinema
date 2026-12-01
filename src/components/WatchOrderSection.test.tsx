import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserStore } from '../store/useUserStore';
import { renderWithProviders } from '../test/render';
import type { FranchiseWatchOrder } from '../types/media';
import { WatchOrderSection } from './WatchOrderSection';

const sampleFranchise: FranchiseWatchOrder = {
  franchiseTitle: 'Магическая битва',
  distinctTitleCount: 3,
  sources: ['tmdb-search', 'anilist'],
  fetchedAt: Date.now(),
  items: [
    {
      key: 'tv:95479:s1',
      mediaType: 'tv',
      id: 95479,
      seasonNumber: 1,
      title: 'МАГИЧЕСКАЯ БИТВА · Сезон 1',
      originalTitle: '呪術廻戦',
      posterPath: '/jjk.jpg',
      releaseDate: '2020-10-03',
      releaseYear: '2020',
      kind: 'season',
      subtitle: 'сезон, 24 сер.',
      episodeCount: 24,
      voteAverage: 8.6,
    },
    {
      key: 'movie:810693',
      mediaType: 'movie',
      id: 810693,
      title: 'Магическая битва 0. Фильм',
      originalTitle: '劇場版 呪術廻戦 0',
      posterPath: '/jjk0.jpg',
      releaseDate: '2021-12-24',
      releaseYear: '2021',
      kind: 'movie',
      subtitle: 'фильм, предыстория',
      voteAverage: 8.1,
    },
    {
      key: 'tv:95479:s2',
      mediaType: 'tv',
      id: 95479,
      seasonNumber: 2,
      title: 'МАГИЧЕСКАЯ БИТВА · Сезон 2',
      originalTitle: '呪術廻戦',
      posterPath: '/jjk.jpg',
      releaseDate: '2023-07-06',
      releaseYear: '2023',
      kind: 'season',
      subtitle: 'сезон, 23 сер.',
      episodeCount: 23,
      voteAverage: 8.6,
    },
  ],
};

beforeEach(() => {
  useUserStore.setState(useUserStore.getInitialState(), true);
});

describe('WatchOrderSection', () => {
  it('does not render when franchise has fewer than 2 distinct titles', () => {
    renderWithProviders(
      <WatchOrderSection
        franchise={{ ...sampleFranchise, distinctTitleCount: 1, items: [] }}
        currentMediaType="tv"
        currentId={95479}
      />
    );
    expect(screen.queryByRole('button', { name: /Порядок просмотра/ })).toBeNull();
  });

  it('starts collapsed, toggles open on click, highlights active season, and supports links + season switching', () => {
    const onSelectSeason = vi.fn();
    renderWithProviders(
      <WatchOrderSection
        franchise={sampleFranchise}
        currentMediaType="tv"
        currentId={95479}
        activeSeason={1}
        onSelectSeason={onSelectSeason}
      />
    );

    const toggle = screen.getByRole('button', { name: /Порядок просмотра/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Магическая битва 0. Фильм')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    // Active season is highlighted with "Сейчас" badge and not a link
    expect(screen.getByText('Сейчас')).toBeTruthy();
    expect(screen.getByText('МАГИЧЕСКАЯ БИТВА · Сезон 1').tagName).toBe('SPAN');

    // Movie links directly to its WatchPage
    const movieLink = screen.getByRole('link', { name: 'Магическая битва 0. Фильм' });
    expect(movieLink.getAttribute('href')).toBe('/watch/movie/810693');

    // Another season of the current TV show invokes onSelectSeason(2)
    fireEvent.click(screen.getByRole('button', { name: 'МАГИЧЕСКАЯ БИТВА · Сезон 2' }));
    expect(onSelectSeason).toHaveBeenCalledWith(2);
  });

  it('updates watch status in useUserStore directly from the row status dot menu', () => {
    renderWithProviders(
      <WatchOrderSection
        franchise={sampleFranchise}
        currentMediaType="tv"
        currentId={95479}
        activeSeason={1}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Порядок просмотра/ }));

    // Open status menu for Jujutsu Kaisen 0
    const statusDot = screen.getByRole('button', {
      name: /Отметить статус «Магическая битва 0\. Фильм»/,
    });
    fireEvent.click(statusDot);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Просмотрено' }));
    expect(useUserStore.getState().entries['movie:810693']?.status).toBe('completed');
    expect(screen.getByText('Просмотрено 1 из 3')).toBeTruthy();

    // Marking season 2 as watching updates TV entry without corrupting title with "· Сезон 2"
    const s2Dot = screen.getByRole('button', {
      name: /Отметить статус «МАГИЧЕСКАЯ БИТВА · Сезон 2»/,
    });
    fireEvent.click(s2Dot);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Смотрю (Сезон 2)' }));

    const tvEntry = useUserStore.getState().entries['tv:95479'];
    expect(tvEntry?.status).toBe('watching');
    expect(tvEntry?.season).toBe(2);
    expect(tvEntry?.title).toBe('МАГИЧЕСКАЯ БИТВА');
  });
});
