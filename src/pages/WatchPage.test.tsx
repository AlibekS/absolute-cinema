import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/tmdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tmdb')>();
  return { ...actual, fetchMediaDetails: vi.fn() };
});
vi.mock('../components/VideoPlayer', () => ({ VideoPlayer: () => null }));

import { fetchMediaDetails } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import { makeTvDetails } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { WatchPage } from './WatchPage';

function renderWatch(details = makeTvDetails()) {
  vi.mocked(fetchMediaDetails).mockResolvedValue({ details, isDemoMode: false });
  return renderWithProviders(<WatchPage />, {
    url: `/watch/${details.mediaType}/${details.id}`,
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
