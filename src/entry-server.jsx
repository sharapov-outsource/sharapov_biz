import { renderToString } from 'react-dom/server';
import App from './App.jsx';

// Loaded by scripts/prerender.mjs through Vite's SSR pipeline. Nothing here
// touches window/document — the components already guard for that — so the
// whole page renders to a plain HTML string.
export function render(lang) {
  return renderToString(<App initialLang={lang} />);
}
