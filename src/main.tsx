import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { initEnvironmentFlags } from './core/quality';
import { F, S } from './core/store';
import App from './App';

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
initEnvironmentFlags();
if (import.meta.env.DEV) (window as unknown as { __deep: unknown }).__deep = { S, F };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

