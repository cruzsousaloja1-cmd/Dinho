import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { APP_VERSION, checkServerVersionAndReload } from './utils/appVersion';

if (typeof window !== 'undefined') {
  const triggerVersionAndSwSync = () => {
    checkServerVersionAndReload().catch(() => {});
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          regs.forEach((reg) => {
            reg.update().catch(() => {});
          });
        })
        .catch(() => {});
    }
  };

  if ('serviceWorker' in navigator) {
    let swReloading = false;
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (swReloading) return;
      swReloading = true;
      try {
        sessionStorage.setItem('race_updated_to_version', APP_VERSION);
      } catch {}
      window.location.reload();
    });
  }

  triggerVersionAndSwSync();

  window.addEventListener('focus', triggerVersionAndSwSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerVersionAndSwSync();
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
