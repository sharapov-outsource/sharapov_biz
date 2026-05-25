import { useEffect } from 'react';
import { useConsent } from './cookieConsent.jsx';

const METRIKA_ID = 108977727;
const SRC = `https://mc.yandex.ru/metrika/tag.js?id=${METRIKA_ID}`;

// Mounts the Yandex Metrika loader once analytics consent is granted.
// Cannot be fully unmounted (Metrika has no public teardown), but it
// won't load at all without consent.
export default function YandexMetrika() {
  const { consent } = useConsent();
  const enabled = consent?.analytics === true;

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined') return;
    // Idempotent: bail if already injected.
    if (window.ym && window.ym.a) return;

    (function (m, e, t, r, i, k, a) {
      m[i] = m[i] || function () {
        (m[i].a = m[i].a || []).push(arguments);
      };
      m[i].l = 1 * new Date();
      for (let j = 0; j < e.scripts.length; j++) {
        if (e.scripts[j].src === r) return;
      }
      k = e.createElement(t);
      a = e.getElementsByTagName(t)[0];
      k.async = 1;
      k.src = r;
      a.parentNode.insertBefore(k, a);
    })(window, document, 'script', SRC, 'ym');

    window.ym(METRIKA_ID, 'init', {
      webvisor: true,
      clickmap: true,
      ecommerce: 'dataLayer',
      accurateTrackBounce: true,
      trackLinks: true,
    });
  }, [enabled]);

  return null;
}
