'use client';

const UTM_STORAGE_KEY = 'ruedalo_utm_first_touch_v1';

export interface UtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  fbclid?: string;
  gclid?: string;
  landing_path?: string;
  captured_at: string;
}

const TRACKED_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
] as const;

export function captureFirstTouchUtm(): UtmAttribution | null {
  if (typeof window === 'undefined') return null;

  try {
    const existing = window.localStorage.getItem(UTM_STORAGE_KEY);
    if (existing) {
      return JSON.parse(existing) as UtmAttribution;
    }

    const params = new URLSearchParams(window.location.search);
    const record: UtmAttribution = {
      landing_path: window.location.pathname,
      captured_at: new Date().toISOString(),
    };

    let hasAny = false;
    for (const key of TRACKED_PARAMS) {
      const val = params.get(key);
      if (val) {
        record[key] = val;
        hasAny = true;
      }
    }

    if (hasAny) {
      window.localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(record));
      return record;
    }
  } catch {
    // Ignore storage errors
  }

  return null;
}

export function readFirstTouchUtm(): UtmAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(UTM_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UtmAttribution) : null;
  } catch {
    return null;
  }
}
