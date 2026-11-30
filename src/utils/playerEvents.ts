import { MEDIA_ENTRY_LIMITS } from './mediaEntry';

export type ParsedPlayerEvent =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'ended' }
  | { type: 'timeupdate'; seconds: number }
  | { type: 'episode'; season?: number; episode?: number; translation?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parsePositiveInt(value: unknown, max: number): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const intVal = Math.floor(value);
    return intVal >= 1 && intVal <= max ? intVal : undefined;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const intVal = Number.parseInt(value.trim(), 10);
    return intVal >= 1 && intVal <= max ? intVal : undefined;
  }
  return undefined;
}

function parseNonNegativeNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return undefined;
}

function extractTranslationName(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, MEDIA_ENTRY_LIMITS.voiceoverMax) : undefined;
  }
  if (isRecord(value)) {
    const candidate = value.title ?? value.name;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, MEDIA_ENTRY_LIMITS.voiceoverMax);
    }
  }
  return undefined;
}

/**
 * Normalizes postMessage payloads emitted by third-party embed players
 * (Kodik, PlayerJS-based RU balancers, VidSrc/HTML5 wrappers) into a small
 * set of typed events. Unrecognized or malformed payloads return null.
 */
export function parsePlayerMessage(raw: unknown): ParsedPlayerEvent | null {
  let payload: unknown = raw;

  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        payload = JSON.parse(trimmed);
      } catch {
        return null;
      }
    } else {
      return null;
    }
  }

  if (!isRecord(payload)) return null;

  // 1. Kodik Player API: { key: 'kodik_player_*', value?: ... }
  if (typeof payload.key === 'string') {
    const key = payload.key.trim().toLowerCase();

    if (key === 'kodik_player_play') {
      return { type: 'play' };
    }
    if (key === 'kodik_player_pause') {
      return { type: 'pause' };
    }
    if (key === 'kodik_player_video_ended') {
      return { type: 'ended' };
    }
    if (key === 'kodik_player_time_update') {
      const seconds = parseNonNegativeNumber(payload.value);
      return seconds !== undefined ? { type: 'timeupdate', seconds } : null;
    }
    if (key === 'kodik_player_current_episode' && isRecord(payload.value)) {
      const season = parsePositiveInt(
        payload.value.season ?? payload.value.season_number,
        MEDIA_ENTRY_LIMITS.seasonMax
      );
      const episode = parsePositiveInt(
        payload.value.episode ?? payload.value.episode_number,
        MEDIA_ENTRY_LIMITS.episodeMax
      );
      const translation = extractTranslationName(payload.value.translation);
      if (season !== undefined || episode !== undefined) {
        return { type: 'episode', season, episode, translation };
      }
      return null;
    }
  }

  // 2. PlayerJS / VidSrc / generic embed formats:
  //    { event: 'play' | 'pause' | 'time' | 'episode', ... }
  //    { type: 'PLAYER_EVENT', data: { event: 'play' | 'timeupdate', currentTime, season, episode } }
  const nestedData = isRecord(payload.data) ? payload.data : null;
  const rawEventName =
    (typeof payload.event === 'string' && payload.event) ||
    (nestedData && typeof nestedData.event === 'string' && nestedData.event) ||
    (typeof payload.method === 'string' && payload.method) ||
    (typeof payload.type === 'string' && payload.type !== 'PLAYER_EVENT' && payload.type) ||
    '';

  const eventName = rawEventName.trim().toLowerCase();
  const dataSource = nestedData ?? payload;

  if (eventName === 'play' || eventName === 'playing' || eventName === 'start') {
    return { type: 'play' };
  }
  if (eventName === 'pause' || eventName === 'paused') {
    return { type: 'pause' };
  }
  if (eventName === 'ended' || eventName === 'end' || eventName === 'finish') {
    return { type: 'ended' };
  }
  if (eventName === 'time' || eventName === 'timeupdate' || eventName === 'progress') {
    const seconds = parseNonNegativeNumber(
      dataSource.currentTime ?? dataSource.time ?? dataSource.seconds ?? dataSource.value
    );
    return seconds !== undefined ? { type: 'timeupdate', seconds } : null;
  }
  if (
    eventName === 'episode' ||
    eventName === 'change_episode' ||
    eventName === 'episode_change' ||
    eventName === 'season_episode' ||
    eventName === 'new'
  ) {
    const season = parsePositiveInt(
      dataSource.season ?? dataSource.season_number ?? dataSource.s,
      MEDIA_ENTRY_LIMITS.seasonMax
    );
    const episode = parsePositiveInt(
      dataSource.episode ?? dataSource.episode_number ?? dataSource.e,
      MEDIA_ENTRY_LIMITS.episodeMax
    );
    const translation = extractTranslationName(dataSource.translation ?? dataSource.voiceover);
    if (season !== undefined || episode !== undefined) {
      return { type: 'episode', season, episode, translation };
    }
  }

  return null;
}
