import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// Antes de index.css, que lo sobrescribe
import 'react-datepicker/dist/react-datepicker.css';
import './index.css';
import './styles/uiStyles.css';

// Tras un despliegue, una pestaña abierta pide trozos que ya no existen: recargar trae la versión nueva
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('chunkReload'));
  if (Date.now() - last < 10000) return;
  sessionStorage.setItem('chunkReload', Date.now());
  window.location.reload();
});

// Aplicar tema y estilo antes de renderizar (evita parpadeo inicial)
const params = new URLSearchParams(window.location.search);
const urlTheme = params.get('theme');
const savedTheme =
  urlTheme === 'dark' || urlTheme === 'light' ? urlTheme : localStorage.getItem('theme');
if (savedTheme === 'dark') {
  document.documentElement.classList.add('dark');
} else if (savedTheme === 'light') {
  document.documentElement.classList.remove('dark');
} else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
  document.documentElement.classList.add('dark');
}

const VALID_STYLES = ['ios-studio', 'signal', 'monocle', 'classic'];
let userSavedStyle = null;
try {
  const rawUser = localStorage.getItem('currentUser');
  if (rawUser) userSavedStyle = JSON.parse(rawUser)?.uiStyle;
} catch {
  // ignorar
}
const rawStyle = params.get('style') || userSavedStyle || localStorage.getItem('uiStyle');
document.documentElement.dataset.style = VALID_STYLES.includes(rawStyle) ? rawStyle : 'ios-studio';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
