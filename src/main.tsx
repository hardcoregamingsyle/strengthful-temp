import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import App from './App';

const root = createRoot(document.getElementById('root')!);

async function boot() {
  // Screens can be opened directly with ?dev=<route>&seed=<kind> while developing and in tests.
  if (import.meta.env.DEV || import.meta.env.VITE_TEST === '1') await (await import('./dev')).applyDevRoute();
  root.render(<App />);
}
void boot();

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:' && location.hostname !== 'localhost') {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
