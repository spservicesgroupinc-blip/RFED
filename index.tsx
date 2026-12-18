import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const SW_UPDATE_INTERVAL_MS = 60 * 60 * 1000; // Check for Vercel deploys hourly

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      // Refresh SW registration periodically and whenever the iPhone PWA returns to foreground
      window.setInterval(() => {
        if (!navigator.onLine) return;
        registration.update().catch(() => {});
      }, SW_UPDATE_INTERVAL_MS);

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          registration.update().catch(() => {});
        }
      });
    },
    onRegisterError(error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      if (msg.includes('origin') || msg.includes('scriptURL')) {
        return;
      }
      console.warn('PWA service worker registration warning:', error);
    },
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);