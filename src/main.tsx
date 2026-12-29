import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Register service worker after mount with safe error handling so subpath or private-mode issues never block rendering
try {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Non-fatal: app still runs normally even if service worker registration is unavailable
    },
  });
} catch {
  // ignore
}
