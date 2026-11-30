import { useMemo, useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

function playerSrc(): string {
  return screen.getByTitle(/^Плеер:/).getAttribute('src') ?? '';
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
