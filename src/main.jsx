import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './app.css';

const container = document.getElementById('root');

// The production build ships prerendered markup (see scripts/prerender.mjs) and
// stamps the language it was rendered in onto <html lang>. Starting the client
// tree in that same language keeps hydration free of mismatches. `vite dev`
// serves an empty root instead, so fall back to a plain client render there.
const initialLang = document.documentElement.lang === 'ru' ? 'ru' : 'en';

const tree = (
  <React.StrictMode>
    <App initialLang={initialLang} />
  </React.StrictMode>
);

if (container.hasChildNodes()) {
  ReactDOM.hydrateRoot(container, tree);
} else {
  ReactDOM.createRoot(container).render(tree);
}
