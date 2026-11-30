import { screen, waitFor } from '@testing-library/react';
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

  it('ignores malformed genre ids', () => {
    expect(parseGenreIdsParam('28,abc,-5,28, 12 ,0')).toEqual([28, 12]);
    expect(parseGenreIdsParam(null)).toEqual([]);
  });
});
