import { useMemo, useState } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/ruPlayers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/ruPlayers')>();
  return { ...actual, fetchRuPlayers: vi.fn() };
});

import { fetchRuPlayers } from '../services/ruPlayers';
import { useUserStore } from '../store/useUserStore';
import { makeTvDetails } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { VideoPlayer } from './VideoPlayer';

beforeEach(() => {
  useUserStore.setState(useUserStore.getInitialState(), true);
  vi.mocked(fetchRuPlayers).mockResolvedValue([
    {
      id: 'alloha',
      name: 'Alloha',
      iframeUrl: 'https://alloha.example/embed?id=1',
      quality: '1080p',
      hasSwitchableTranslations: true,
      translations: [
        { id: 't-lost', name: 'LostFilm', quality: null, iframeUrl: 'https://alloha.example/embed?tr=lost' },
        { id: 't-kubik', name: 'Кубик в Кубе', quality: null, iframeUrl: 'https://alloha.example/embed?tr=kubik' },
      ],
    },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function playerSrc(): string {
  return screen.getByTitle(/^Плеер:/).getAttribute('src') ?? '';
}

function dispatchIframeMessage(iframe: HTMLIFrameElement, data: unknown) {
  window.dispatchEvent(
    new MessageEvent('message', {
      data,
      source: iframe.contentWindow,
    })
  );
}

describe('VideoPlayer voiceover selection', () => {
  it('keeps the chosen dub when the next episode is marked as watched', async () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);

    const select = await screen.findByLabelText('Озвучка:');
    fireEvent.change(select, { target: { value: 't-kubik' } });
    expect(playerSrc()).toContain('tr=kubik');

    fireEvent.click(screen.getByTitle('Отметить следующую серию'));

    await waitFor(() => expect(playerSrc()).toContain('episode=2'));
    expect(playerSrc()).toContain('tr=kubik');
    expect(select).toHaveProperty('value', 't-kubik');
    expect(useUserStore.getState().entries['tv:1399']).toMatchObject({ episode: 2 });
  });

  it('keeps the chosen dub after saving progress manually', async () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);

    const select = await screen.findByLabelText('Озвучка:');
    fireEvent.change(select, { target: { value: 't-lost' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() =>
      expect(useUserStore.getState().entries['tv:1399']?.voiceover).toBe('LostFilm')
    );
    expect(playerSrc()).toContain('tr=lost');
  });

  it('resets the dub when another title is opened', async () => {
    function Harness() {
      const [id, setId] = useState(1399);
      const details = useMemo(() => makeTvDetails({ id }), [id]);
      return (
        <>
          <button type="button" onClick={() => setId(1400)}>
            open-other
          </button>
          <VideoPlayer details={details} kpId={id} />
        </>
      );
    }
    renderWithProviders(<Harness />);
    const select = await screen.findByLabelText('Озвучка:');
    fireEvent.change(select, { target: { value: 't-kubik' } });
    expect(playerSrc()).toContain('tr=kubik');

    fireEvent.click(screen.getByText('open-other'));
    await waitFor(() =>
      expect(screen.getByLabelText('Озвучка:')).toHaveProperty('value', '')
    );
  });

  it('limits the voiceover note to the database length', () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);
    expect(screen.getByLabelText(/Студия озвучки/).getAttribute('maxLength')).toBe('120');
  });
});

describe('VideoPlayer auto-watching & episode sync', () => {
  it('auto-adds title to watching after 5s of postMessage play, cancels on early pause, and supports undo', async () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);
    const iframe = (await screen.findByTitle(/^Плеер:/)) as HTMLIFrameElement;

    vi.useFakeTimers();

    // Play -> early pause cancels the timer
    act(() => {
      dispatchIframeMessage(iframe, { key: 'kodik_player_play' });
      vi.advanceTimersByTime(2000);
      dispatchIframeMessage(iframe, { key: 'kodik_player_pause' });
      vi.advanceTimersByTime(5000);
    });
    expect(useUserStore.getState().entries['tv:1399']).toBeUndefined();

    // Play for 5s -> auto-adds to 'watching' and shows Undo toast
    act(() => {
      dispatchIframeMessage(iframe, { key: 'kodik_player_play' });
      vi.advanceTimersByTime(5000);
    });

    expect(useUserStore.getState().entries['tv:1399']).toMatchObject({
      status: 'watching',
      season: 1,
      episode: 1,
    });
    expect(screen.getByRole('status').textContent).toMatch(/Добавлено в список «Смотрю»/);

    // Undo rolls back and suppresses re-adding during the same session
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(useUserStore.getState().entries['tv:1399']).toBeUndefined();

    act(() => {
      dispatchIframeMessage(iframe, { key: 'kodik_player_play' });
      vi.advanceTimersByTime(6000);
    });
    expect(useUserStore.getState().entries['tv:1399']).toBeUndefined();
  });

  it('falls back to iframe focus detection on window.blur and cancels if tab becomes hidden', async () => {
    useUserStore.getState().setMediaStatus(
      {
        id: 1399,
        mediaType: 'tv',
        title: 'Игра престолов',
        posterPath: null,
        releaseYear: '2011',
      },
      'watchlist'
    );

    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);
    const iframe = (await screen.findByTitle(/^Плеер:/)) as HTMLIFrameElement;

    vi.useFakeTimers();
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(iframe);
    const visibilitySpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');

    // Tab hides before 5s -> timer cancelled, stays in watchlist
    act(() => {
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(2000);
      visibilitySpy.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(5000);
    });
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('watchlist');

    // Visible tab + click inside iframe + 5s -> promotes watchlist to watching
    act(() => {
      visibilitySpy.mockReturnValue('visible');
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(5000);
    });
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('watching');
  });

  it('tracks episode changes from postMessage without reloading the iframe', async () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);
    const iframe = (await screen.findByTitle(/^Плеер:/)) as HTMLIFrameElement;
    const initialSrc = iframe.getAttribute('src');

    act(() => {
      dispatchIframeMessage(iframe, {
        key: 'kodik_player_current_episode',
        value: { season: 2, episode: 4, translation: { title: 'LostFilm' } },
      });
    });

    expect(useUserStore.getState().entries['tv:1399']).toMatchObject({
      status: 'watching',
      season: 2,
      episode: 4,
      voiceover: 'LostFilm',
    });
    // Same iframe element and URL — no mid-playback reload
    expect(screen.getByTitle(/^Плеер:/)).toBe(iframe);
    expect(iframe.getAttribute('src')).toBe(initialSrc);
  });

  it('marks title as completed via quick button under the player and suppresses re-adding', async () => {
    renderWithProviders(<VideoPlayer details={makeTvDetails()} kpId={464963} />);
    const iframe = (await screen.findByTitle(/^Плеер:/)) as HTMLIFrameElement;

    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('button', { name: /Закончил просмотр/ }));
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('completed');

    act(() => {
      dispatchIframeMessage(iframe, { key: 'kodik_player_play' });
      vi.advanceTimersByTime(6000);
    });
    expect(useUserStore.getState().entries['tv:1399']?.status).toBe('completed');
  });

  it('switches iframe and expands season dropdown for requestedSeason even when TMDb merged seasons into one', async () => {
    const mergedAnime = makeTvDetails({
      id: 95479,
      numberOfSeasons: 1,
      seasons: [{ id: 1, seasonNumber: 1, name: 'Сезон 1', episodeCount: 59 }],
    });

    renderWithProviders(
      <VideoPlayer
        details={mergedAnime}
        kpId={1309707}
        requestedSeason={{ season: 2, nonce: 1 }}
      />
    );

    const iframe = (await screen.findByTitle(/^Плеер:/)) as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toContain('season=2');
    expect(iframe.getAttribute('src')).toContain('episode=1');

    const seasonSelect = screen.getByLabelText('Сезон') as HTMLSelectElement;
    expect(seasonSelect.value).toBe('2');
  });
});
