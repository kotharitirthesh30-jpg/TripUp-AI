import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Google Maps Platform Demo Key quota error detection (before React mounts)
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

const dispatchQuotaExceeded = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const prevGmAuthFailure = window.gm_authFailure;
window.gm_authFailure = () => {
  dispatchQuotaExceeded();
  if (typeof prevGmAuthFailure === 'function') {
    prevGmAuthFailure();
  }
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const joined = args.map(a => (typeof a === 'string' ? a : String(a ?? ''))).join(' ');
  if (/OverQuotaMapError|QuotaExceededError|OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED/i.test(joined)) {
    dispatchQuotaExceeded();
  }
  originalConsoleError(...args);
};

createRoot(document.getElementById('root')!).render(<App />);

