import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Sayt çəkildi: index.html-dəki açılış ekranı yox olsun
requestAnimationFrame(() => (window as Window & { __hideSplash?: () => void }).__hideSplash?.());
