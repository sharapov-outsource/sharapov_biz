// Turns the client-only bundle into real, crawlable documents.
//
// `vite build` emits dist/index.html with an empty <div id="root">, which is
// all a crawler ever sees — Yandex in particular indexes raw HTML and does not
// reliably execute the bundle. This step renders the app to a string for every
// language and writes one prerendered document per language URL:
//
//   dist/index.html     → English  (https://sharapov.biz/)
//   dist/ru/index.html  → Russian  (https://sharapov.biz/ru/)
//
// The client hydrates that markup instead of rebuilding it (see src/main.jsx).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { LANG_PATH, META } from '../src/content.js';
import { getPageMetadata } from '../src/metadata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const LANGS = ['en', 'ru'];

// Every rewrite below must hit exactly one tag. If a future edit to index.html
// renames or drops one, fail the build instead of shipping a page whose head
// still claims to be English.
function swapAttr(html, matcher, attr, value) {
  const re = new RegExp(`(<[a-z]+[^>]*${matcher}[^>]*\\s${attr}=")[^"]*(")`, 'gi');
  let hits = 0;
  const out = html.replace(re, (_m, head, tail) => {
    hits += 1;
    return head + escapeAttr(value) + tail;
  });
  if (hits !== 1) throw new Error(`prerender: ${matcher} matched ${hits} tags, expected exactly 1`);
  return out;
}

function swapOnce(html, search, replacement, label) {
  const parts = html.split(search);
  if (parts.length !== 2) throw new Error(`prerender: ${label} matched ${parts.length - 1} times, expected exactly 1`);
  return parts.join(replacement);
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function buildDocument({ template, appHtml, lang }) {
  const { title, attributes, jsonLd } = getPageMetadata(lang);
  let html = swapOnce(template, '<html lang="en">', `<html lang="${lang}">`, '<html lang>');
  html = swapOnce(html, `<title>${META.en.title}</title>`, `<title>${title}</title>`, '<title>');
  for (const [matcher, attr, value] of attributes) {
    html = swapAttr(html, matcher, attr, value);
  }

  html = swapOnce(
    html,
    '</head>',
    `  <script type="application/ld+json">${jsonLd}</script>\n  </head>`,
    '</head>',
  );

  return swapOnce(html, '<div id="root"></div>', `<div id="root">${appHtml}</div>`, 'root container');
}

const vite = await createServer({
  root: ROOT,
  appType: 'custom',
  logLevel: 'warn',
  server: { middlewareMode: true },
});

try {
  const { render } = await vite.ssrLoadModule('/src/entry-server.jsx');

  // A language added to content.js but not here would silently never be built.
  const missing = Object.keys(LANG_PATH).filter((l) => !LANGS.includes(l));
  if (missing.length) throw new Error(`prerender: LANGS is missing ${missing.join(', ')} from LANG_PATH`);

  const template = await readFile(path.join(DIST, 'index.html'), 'utf8');

  for (const lang of LANGS) {
    const appHtml = render(lang);

    // The whole point of this step: if the render came back empty we would
    // silently ship the same blank page again.
    const text = appHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (text.length < 1000) {
      throw new Error(`prerender: ${lang} rendered only ${text.length} chars of text — refusing to write`);
    }

    const html = buildDocument({ template, appHtml, lang });

    const out = path.join(DIST, LANG_PATH[lang], 'index.html');
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, html, 'utf8');

    const rel = path.relative(ROOT, out);
    console.log(`prerendered ${lang.padEnd(2)} → ${rel.padEnd(20)} ${text.length} chars of text`);
  }
} finally {
  await vite.close();
}
