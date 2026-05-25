import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// Bump when the policy materially changes (new processor, new category, etc.).
// All prior consents get re-prompted.
export const CONSENT_VERSION = '2026-05-11';
const STORAGE_KEY = 'sharapov.biz:consent';

// `consent === null` means "user has not decided yet".
// Otherwise it's a full record with versioned timestamp.
const ConsentContext = createContext(null);

function safeReadStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== CONSENT_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

function safeWriteStored(value) {
  try {
    if (value === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* Safari private mode, quota, etc. — silently degrade */
  }
}

function makeRecord(overrides) {
  return {
    version: CONSENT_VERSION,
    timestamp: Date.now(),
    necessary: true,
    analytics: false,
    ...overrides,
  };
}

export function CookieConsentProvider({ children }) {
  const [consent, setConsent] = useState(() => safeReadStored());
  // `bannerOpen` is the *intent* to show the banner. It only becomes true
  // after a short delay on first mount so the LCP renders cleanly.
  const [bannerOpen, setBannerOpen] = useState(false);

  // Initial decision: show banner only if no valid stored consent.
  useEffect(() => {
    if (consent !== null) return;
    const id = setTimeout(() => setBannerOpen(true), 700);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cross-tab sync: if user decides in another tab, mirror here.
  useEffect(() => {
    function onStorage(e) {
      if (e.key !== STORAGE_KEY) return;
      const next = safeReadStored();
      setConsent(next);
      if (next !== null) setBannerOpen(false);
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const acceptAll = useCallback(() => {
    const next = makeRecord({ analytics: true });
    setConsent(next);
    safeWriteStored(next);
    setBannerOpen(false);
  }, []);

  const rejectAll = useCallback(() => {
    const next = makeRecord({ analytics: false });
    setConsent(next);
    safeWriteStored(next);
    setBannerOpen(false);
  }, []);

  // Re-open from footer link. Doesn't clear prior choice — the banner
  // just lets them change it.
  const openBanner = useCallback(() => setBannerOpen(true), []);

  const value = {
    consent,
    bannerOpen,
    acceptAll,
    rejectAll,
    openBanner,
  };

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent() {
  const ctx = useContext(ConsentContext);
  if (!ctx) throw new Error('useConsent must be used inside CookieConsentProvider');
  return ctx;
}
