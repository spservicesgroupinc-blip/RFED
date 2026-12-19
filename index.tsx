import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { captureEarlyInstallPrompt } from './hooks/usePWAInstall';

// Capture beforeinstallprompt immediately so it is never missed before React mounts
captureEarlyInstallPrompt();

// Register Workbox Service Worker with auto-update and graceful preview handling
if ('serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Check for updates every hour while the app remains open on a rig tablet
      window.setInterval(() => {
        registration.update().catch(() => {
          // Ignore transient offline update check errors
        });
      }, 60 * 60 * 1000);
    },
    onRegisterError(error) {
      const msg = error instanceof Error ? error.message : String(error || '');
      if (msg.includes('origin') || msg.includes('scriptURL') || msg.includes('insecure')) {
        console.warn('Service Worker registration skipped in this preview origin.');
      } else {
        console.warn('Service Worker registration warning:', error);
      }
    },
  });
  void updateSW;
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