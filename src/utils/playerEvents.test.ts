import { describe, expect, it } from 'vitest';
import { parsePlayerMessage } from './playerEvents';

describe('parsePlayerMessage', () => {
  it('parses Kodik play, pause, ended, timeupdate, and episode events', () => {
    expect(parsePlayerMessage({ key: 'kodik_player_play' })).toEqual({ type: 'play' });
    expect(parsePlayerMessage({ key: 'kodik_player_pause' })).toEqual({ type: 'pause' });
    expect(parsePlayerMessage({ key: 'kodik_player_video_ended' })).toEqual({ type: 'ended' });
    expect(parsePlayerMessage({ key: 'kodik_player_time_update', value: 42.5 })).toEqual({
      type: 'timeupdate',
      seconds: 42.5,
    });
    expect(
      parsePlayerMessage({
        key: 'kodik_player_current_episode',
        value: { season: '2', episode: 7, translation: { title: 'LostFilm' } },
      })
    ).toEqual({
      type: 'episode',
      season: 2,
      episode: 7,
      translation: 'LostFilm',
    });
  });

  it('parses PlayerJS and JSON-stringified embed messages', () => {
    expect(parsePlayerMessage(JSON.stringify({ event: 'play' }))).toEqual({ type: 'play' });
    expect(parsePlayerMessage(JSON.stringify({ event: 'time', time: '12.4' }))).toEqual({
      type: 'timeupdate',
      seconds: 12.4,
    });
    expect(
      parsePlayerMessage({
        type: 'PLAYER_EVENT',
        data: { event: 'timeupdate', currentTime: 18 },
      })
    ).toEqual({ type: 'timeupdate', seconds: 18 });
    expect(
      parsePlayerMessage({
        event: 'change_episode',
        season: 3,
        episode: 4,
        voiceover: 'Кубик в Кубе',
      })
    ).toEqual({
      type: 'episode',
      season: 3,
      episode: 4,
      translation: 'Кубик в Кубе',
    });
  });

  it('rejects malformed, out-of-range, or unrelated payloads', () => {
    expect(parsePlayerMessage(null)).toBeNull();
    expect(parsePlayerMessage('plain string')).toBeNull();
    expect(parsePlayerMessage('{broken json')).toBeNull();
    expect(parsePlayerMessage({ key: 'unrelated_extension_event' })).toBeNull();
    expect(
      parsePlayerMessage({
        key: 'kodik_player_current_episode',
        value: { season: 0, episode: 999999 },
      })
    ).toBeNull();
    expect(parsePlayerMessage({ key: 'kodik_player_time_update', value: -5 })).toBeNull();
  });
});
