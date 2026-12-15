import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
  document.documentElement.classList.add('desktop-hud-transparent');
  document.body.classList.add('desktop-hud-transparent');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
