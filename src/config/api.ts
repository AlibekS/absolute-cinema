const LEGACY_API_KEYS_STORAGE = 'absolute_cinema_api_keys_v1';

// Clean up any legacy browser-stored API keys so global build/GitHub Secrets keys always take effect
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_API_KEYS_STORAGE);
  }
} catch {
  // Ignore storage access errors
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
  return {
    tmdbApiKey: (import.meta.env.VITE_TMDB_API_KEY ?? '').trim(),
    omdbApiKey: (import.meta.env.VITE_OMDB_API_KEY ?? '').trim(),
    kpApiKey: (import.meta.env.VITE_KP_API_KEY ?? '').trim(),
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
