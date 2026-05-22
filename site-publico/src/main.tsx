import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const APP_VERSION_STORAGE_KEY = 'site_publico_app_version';
const APP_VERSION = String(typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev');

const bustClientCachesOnNewBuild = () => {
  if (typeof window === 'undefined') return;

  const previousVersion = localStorage.getItem(APP_VERSION_STORAGE_KEY);
  const reloadFlagKey = `site_publico_reloaded_${APP_VERSION}`;
  const alreadyReloaded = sessionStorage.getItem(reloadFlagKey) === '1';

  if (previousVersion && previousVersion !== APP_VERSION && !alreadyReloaded) {
    localStorage.setItem(APP_VERSION_STORAGE_KEY, APP_VERSION);
    sessionStorage.setItem(reloadFlagKey, '1');

    if ('caches' in window) {
      void caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
    }

    window.location.reload();
    return;
  }

  localStorage.setItem(APP_VERSION_STORAGE_KEY, APP_VERSION);
};

bustClientCachesOnNewBuild();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
