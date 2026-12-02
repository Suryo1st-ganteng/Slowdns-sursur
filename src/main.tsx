import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const isAndroidWebView =
  typeof window !== 'undefined' &&
  Boolean((window as unknown as { VeloxAndroid?: { isNativeAndroid?: () => boolean } }).VeloxAndroid?.isNativeAndroid?.());

if ('serviceWorker' in navigator && !isAndroidWebView) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore SW registration failures in restricted sandbox contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
