import { useConsent } from './cookieConsent.jsx';

export default function CookieBanner({ t }) {
  const { bannerOpen, acceptAll, rejectAll } = useConsent();

  if (!bannerOpen) return null;

  return (
    <div className="cookie-banner" role="dialog" aria-labelledby="cookie-banner-title">
      <div className="cookie-banner-inner">
        <div className="cookie-banner-text">
          <p id="cookie-banner-title" className="cookie-banner-title">{t.title}</p>
          <p className="cookie-banner-body">{t.body}</p>
        </div>
        <div className="cookie-banner-actions">
          <button type="button" className="cookie-btn cookie-btn-ghost" onClick={rejectAll}>
            {t.reject}
          </button>
          <button type="button" className="cookie-btn cookie-btn-primary" onClick={acceptAll}>
            {t.accept}
          </button>
        </div>
      </div>
    </div>
  );
}
