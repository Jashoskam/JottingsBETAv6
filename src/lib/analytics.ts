export interface SiteConsentState {
  essential: true;
  preferences: boolean;
  diagnostics: boolean; // Explicit opt-in required for analytics & diagnostics
  reducedMotion: boolean;
  consentSavedAt?: string;
}

export const SITE_SETTINGS_STORAGE_KEY = 'unison_site_settings_v1';
export const CONSENT_CHANGED_EVENT = 'unison:site-consent-changed';

export const DEFAULT_SITE_CONSENT: SiteConsentState = {
  essential: true,
  preferences: true,
  diagnostics: false,
  reducedMotion: false,
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __jottingAnalyticsInitialized?: boolean;
  }
}

export function readStoredSiteConsent(): {
  hasChoice: boolean;
  settings: SiteConsentState;
} {
  if (typeof window === 'undefined') {
    return { hasChoice: false, settings: DEFAULT_SITE_CONSENT };
  }
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { hasChoice: false, settings: DEFAULT_SITE_CONSENT };
    }
    const parsed = JSON.parse(raw) as Partial<SiteConsentState>;
    return {
      hasChoice: true,
      settings: {
        essential: true,
        preferences: parsed.preferences ?? true,
        diagnostics: Boolean(parsed.diagnostics),
        reducedMotion: Boolean(parsed.reducedMotion),
        consentSavedAt: parsed.consentSavedAt,
      },
    };
  } catch {
    return { hasChoice: false, settings: DEFAULT_SITE_CONSENT };
  }
}

export function hasAnalyticsConsent(): boolean {
  const { hasChoice, settings } = readStoredSiteConsent();
  return hasChoice && settings.diagnostics === true;
}

export function saveSiteConsent(next: Omit<SiteConsentState, 'essential' | 'consentSavedAt'> & { essential?: true }): SiteConsentState {
  const payload: SiteConsentState = {
    essential: true,
    preferences: Boolean(next.preferences),
    diagnostics: Boolean(next.diagnostics),
    reducedMotion: Boolean(next.reducedMotion),
    consentSavedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
      window.localStorage.setItem(
        'unison_cookie_consent_v1',
        JSON.stringify({
          essential: true,
          preferences: payload.preferences,
          diagnostics: payload.diagnostics,
          updatedAt: payload.consentSavedAt,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
    if (payload.diagnostics) {
      initAnalyticsIfConsented();
    } else {
      teardownOptionalAnalyticsCookies();
    }
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: payload }));
  }

  return payload;
}

function teardownOptionalAnalyticsCookies() {
  if (typeof document === 'undefined') return;
  try {
    const cookies = document.cookie ? document.cookie.split(';') : [];
    for (const entry of cookies) {
      const name = entry.split('=')[0]?.trim();
      if (name && (name.startsWith('_ga') || name.startsWith('_gid'))) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
      }
    }
  } catch {
    // Ignore cookie clearing errors
  }
}

export function initAnalyticsIfConsented(): boolean {
  if (typeof window === 'undefined') return false;
  if (!hasAnalyticsConsent()) return false;

  if (window.__jottingAnalyticsInitialized) return true;
  window.__jottingAnalyticsInitialized = true;

  const gaMeasurementId = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
  if (gaMeasurementId && /^G-[A-Z0-9]+$/i.test(gaMeasurementId)) {
    const existing = document.querySelector(`script[data-ga-id="${gaMeasurementId}"]`);
    if (!existing) {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`;
      script.setAttribute('data-ga-id', gaMeasurementId);
      document.head.appendChild(script);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag('js', new Date());
      window.gtag('config', gaMeasurementId, { anonymize_ip: true });
    }
  }

  return true;
}

export function trackAnalyticsPageView(pathname: string, pageTitle?: string): void {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent()) return;

  initAnalyticsIfConsented();

  try {
    window.gtag?.('event', 'page_view', {
      page_path: pathname,
      page_title: pageTitle || document.title,
    });
  } catch {
    // Ignore gtag failures
  }

  void sendFirstPartyEvent('page_view', {
    path: pathname,
    title: pageTitle || document.title,
    viewportWidth: window.innerWidth,
  });
}

export function trackAnalyticsEvent(
  eventName: string,
  metadata?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent()) return;

  initAnalyticsIfConsented();

  try {
    window.gtag?.('event', eventName, metadata || {});
  } catch {
    // Ignore gtag failures
  }

  void sendFirstPartyEvent(eventName, metadata);
}

async function sendFirstPartyEvent(
  eventName: string,
  metadata?: Record<string, string | number | boolean>
): Promise<void> {
  try {
    await fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event: eventName,
        path: window.location.pathname,
        metadata: metadata || {},
        ts: new Date().toISOString(),
      }),
    });
  } catch {
    // Non-blocking first-party analytics
  }
}
