import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { applyTheme, getStoredTheme } from './utils/theme'

applyTheme(getStoredTheme())

// Registro del Service Worker solo en producción; en desarrollo local desregistrar SW antiguos
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister().catch(() => {}));
    }).catch(() => {});
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((k) => caches.delete(k).catch(() => {}));
      }).catch(() => {});
    }
  } else if (import.meta.env.PROD) {
    let refreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      console.log('🔄 [PWA] Nuevo Service Worker tomó control. Recargando aplicación para aplicar la versión más reciente...');
      window.location.reload();
    });

    const registerServiceWorker = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((reg) => {
        console.log('✅ [PWA] Service Worker registrado exitosamente con ámbito:', reg.scope);
        reg.update().catch(() => {});

        reg.onupdatefound = () => {
          const installingWorker = reg.installing;
          if (installingWorker) {
            installingWorker.onstatechange = () => {
              if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('🔄 [PWA] Nueva versión disponible en cache.');
              }
            };
          }
        };
      }).catch((err) => {
        console.warn('⚠️ [PWA] No se pudo registrar el Service Worker:', err);
      });
    };

    if (document.readyState === 'complete') {
      registerServiceWorker();
    } else {
      window.addEventListener('load', registerServiceWorker);
    }
  }

  // Capturar evento beforeinstallprompt para soporte en tablets Android y Chrome
  window.addEventListener('beforeinstallprompt', (e) => {
    console.log('📱 [PWA] Evento beforeinstallprompt detectado: la aplicación cumple todos los criterios de instalación.');
    window.deferredPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa-installable', { detail: e }));
  });

  window.addEventListener('appinstalled', () => {
    console.log('🎉 [PWA] Tablero Selectric instalado exitosamente en el sistema.');
    window.deferredPrompt = null;
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)


