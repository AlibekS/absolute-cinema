import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Link } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/tmdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tmdb')>();
  return { ...actual, fetchCatalogPage: vi.fn() };
});

import { fetchCatalogPage } from '../services/tmdb';
import { currentLocation, renderWithProviders } from '../test/render';
import { CatalogPage, parseGenreIdsParam } from './CatalogPage';

beforeEach(() => {
  vi.mocked(fetchCatalogPage).mockResolvedValue({
    items: [],
    page: 1,
    totalPages: 1,
    totalResults: 0,
    isDemoMode: false,
  });
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});

describe('CatalogPage genre filter from the URL', () => {
  it('applies the genres passed in the link from a title page', async () => {
    renderWithProviders(<CatalogPage />, { url: '/catalog?category=tv&genres=10765' });

    await waitFor(() => expect(fetchCatalogPage).toHaveBeenCalled());
    expect(vi.mocked(fetchCatalogPage).mock.calls[0][0]).toMatchObject({
      category: 'tv',
      genreIds: [10765],
    });
    // The TV-only genre is not in the preset list but must stay visible and removable
    expect(screen.getAllByRole('button', { name: 'Фантастика и Фэнтези' }).length).toBeGreaterThan(0);
    expect(currentLocation.search).toContain('genres=10765');
  });

  it('prunes TV-only genres when switching to Movies category', async () => {
    renderWithProviders(<CatalogPage />, { url: '/catalog?category=tv&genres=10765,18' });

    await waitFor(() => expect(fetchCatalogPage).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Фильмы' }));

    await waitFor(() => {
      const lastCall = vi.mocked(fetchCatalogPage).mock.calls.at(-1)?.[0];
      expect(lastCall).toMatchObject({
        category: 'movie',
        genreIds: [18],
      });
    });
    expect(currentLocation.search).toContain('category=movie');
    expect(currentLocation.search).toContain('genres=18');
    expect(currentLocation.search).not.toContain('10765');
  });

  it('resets filters when navigating externally back to /catalog', async () => {
    renderWithProviders(
      <>
        <Link to="/catalog">Каталог</Link>
        <CatalogPage />
      </>,
      { url: '/catalog?category=tv&genres=10765' }
    );

    await waitFor(() => expect(fetchCatalogPage).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('link', { name: 'Каталог' }));

    await waitFor(() => {
      const lastCall = vi.mocked(fetchCatalogPage).mock.calls.at(-1)?.[0];
      expect(lastCall).toMatchObject({
        category: 'all',
        genreIds: [],
      });
    });
    expect(currentLocation.search).toBe('');
  });

  it('ignores malformed genre ids', () => {
    expect(parseGenreIdsParam('28,abc,-5,28, 12 ,0')).toEqual([28, 12]);
    expect(parseGenreIdsParam(null)).toEqual([]);
  });
});
