import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for full offline functionality across mobile, tablet, and desktop
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
