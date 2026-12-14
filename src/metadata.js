import { COPY, LANG_PATH, META, SITE_URL, SOCIAL } from './content.js';

// Both prerendering and in-page language changes use the same head values.
export function getPageMetadata(lang) {
  const meta = META[lang];
  const url = SITE_URL + LANG_PATH[lang];
  const data = structuredData(lang, url, meta, COPY[lang]);

  return {
    title: meta.title,
    attributes: [
      ['name="description"', 'content', meta.description],
      ['rel="canonical"', 'href', url],
      ['property="og:locale"', 'content', meta.locale],
      ['property="og:url"', 'content', url],
      ['property="og:title"', 'content', meta.ogTitle],
      ['property="og:description"', 'content', meta.ogDescription],
      ['name="twitter:title"', 'content', meta.ogTitle],
      ['name="twitter:description"', 'content', meta.ogDescription],
    ],
    // A literal </script> in a string would end the prerendered script early.
    jsonLd: JSON.stringify(data).replace(/</g, '\\u003c'),
  };
}

function structuredData(lang, url, meta, copy) {
  const languages = Object.keys(LANG_PATH);
  const person = `${SITE_URL}/#person`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person',
        '@id': person,
        name: copy.photoName,
        jobTitle: copy.photoRole,
        description: meta.description,
        url,
        email: copy.contactPrimary,
        image: `${SITE_URL}/og.png`,
        knowsLanguage: languages,
        sameAs: SOCIAL.filter((s) => /^https?:/.test(s.href)).map((s) => s.href),
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: meta.title,
        inLanguage: lang,
        publisher: { '@id': person },
      },
      {
        '@type': 'ProfessionalService',
        '@id': `${SITE_URL}/#service`,
        name: 'sharapov.biz',
        url,
        description: meta.ogDescription,
        provider: { '@id': person },
        areaServed: 'Worldwide',
        availableLanguage: languages,
        serviceType: copy.services.map((s) => s.t),
      },
    ],
  };
}
