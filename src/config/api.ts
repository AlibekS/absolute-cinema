import type { CustomApiKeys } from '../types/media';

const API_KEYS_STORAGE = 'absolute_cinema_api_keys_v1';

export function getStoredApiKeys(): CustomApiKeys {
  try {
    const raw = localStorage.getItem(API_KEYS_STORAGE);
    if (!raw) {
      return { tmdbApiKey: '', omdbApiKey: '', kpApiKey: '' };
    }
    const parsed = JSON.parse(raw) as Partial<CustomApiKeys>;
    return {
      tmdbApiKey: typeof parsed.tmdbApiKey === 'string' ? parsed.tmdbApiKey.trim() : '',
      omdbApiKey: typeof parsed.omdbApiKey === 'string' ? parsed.omdbApiKey.trim() : '',
      kpApiKey: typeof parsed.kpApiKey === 'string' ? parsed.kpApiKey.trim() : '',
    };
  } catch {
    return { tmdbApiKey: '', omdbApiKey: '', kpApiKey: '' };
  }
}

export function saveStoredApiKeys(keys: CustomApiKeys): void {
  try {
    localStorage.setItem(
      API_KEYS_STORAGE,
      JSON.stringify({
        tmdbApiKey: keys.tmdbApiKey.trim(),
        omdbApiKey: keys.omdbApiKey.trim(),
        kpApiKey: keys.kpApiKey.trim(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

export function getEffectiveApiKeys() {
  const custom = getStoredApiKeys();
  return {
    tmdbApiKey: custom.tmdbApiKey || (import.meta.env.VITE_TMDB_API_KEY ?? '').trim(),
    omdbApiKey: custom.omdbApiKey || (import.meta.env.VITE_OMDB_API_KEY ?? '').trim(),
    kpApiKey: custom.kpApiKey || (import.meta.env.VITE_KP_API_KEY ?? '').trim(),
    supabaseUrl: normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL ?? ''),
    supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim(),
    turnstileSiteKey: (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim(),
  };
}

export function hasTmdbApiKey(): boolean {
  return Boolean(getEffectiveApiKeys().tmdbApiKey);
}

export function hasSupabaseConfig(): boolean {
  const { supabaseUrl, supabaseAnonKey } = getEffectiveApiKeys();
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function hasTurnstileConfig(): boolean {
  return Boolean(getEffectiveApiKeys().turnstileSiteKey);
}
