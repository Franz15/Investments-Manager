import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// Antes de index.css, que lo sobrescribe
import 'react-datepicker/dist/react-datepicker.css';
import './index.css';

// Tras un despliegue, una pestaña abierta pide trozos que ya no existen: recargar trae la versión nueva
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('chunkReload'));
  if (Date.now() - last < 10000) return;
  sessionStorage.setItem('chunkReload', Date.now());
  window.location.reload();
});

// Aplicar tema antes de renderizar
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'dark') {
  document.documentElement.classList.add('dark');
} else if (savedTheme === 'light') {
  document.documentElement.classList.remove('dark');
} else {
  // Usar preferencia del sistema
  if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.classList.add('dark');
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
