import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import '@shader/brand/tokens.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installLinkHandler } from './lib/platform';
import { applyPrefs } from './lib/prefs';

applyPrefs();
installLinkHandler();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
