import { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

export const UI_STYLES = [
  {
    id: 'ios-studio',
    name: 'iOS Studio',
    subtitle: 'Cristal suave',
    description: 'Cápsulas flotantes esmeriladas y navegación iOS en móvil.',
    swatches: {
      light: ['#eef0f5', '#ffffff', '#161618'],
      dark: ['#1a1a1d', '#2a2a2e', '#f5f5f7'],
    },
  },
  {
    id: 'signal',
    name: 'Signal Brief',
    subtitle: 'Por excepciones',
    description: 'Titular diagnóstico, bandeja de 3 señales y filtro de posiciones.',
    swatches: {
      light: ['#f6f7f9', '#ffffff', '#14161a'],
      dark: ['#1a1b1e', '#232529', '#f4f5f7'],
    },
  },
  {
    id: 'monocle',
    name: 'Monocle',
    subtitle: 'Libro mayor 1 px',
    description: 'Cuadrícula arquitectónica cerrada y carbón cálido en oscuro.',
    swatches: {
      light: ['#f9f9f7', '#ffffff', '#161614'],
      dark: ['#1b1a19', '#242321', '#f5f4f0'],
    },
  },
  {
    id: 'classic',
    name: 'Clásico',
    subtitle: 'Lar base',
    description: 'El diseño original de Lar con el modo oscuro grafito Apple.',
    swatches: {
      light: ['#f4f5f6', '#ffffff', '#16181b'],
      dark: ['#1c1c1e', '#242426', '#f5f5f7'],
    },
  },
];

const VALID_STYLE_IDS = new Set(UI_STYLES.map((s) => s.id));

export function resolveInitialStyle() {
  if (typeof window === 'undefined') return 'ios-studio';
  const params = new URLSearchParams(window.location.search);
  const rawQuery = params.get('style');
  if (rawQuery && VALID_STYLE_IDS.has(rawQuery)) return rawQuery;
  try {
    const storedUser = localStorage.getItem('currentUser');
    if (storedUser) {
      const userStyle = JSON.parse(storedUser)?.uiStyle;
      if (userStyle && VALID_STYLE_IDS.has(userStyle)) return userStyle;
    }
  } catch {
    // ignorar localStorage corrupto
  }
  const saved = localStorage.getItem('uiStyle');
  if (saved && VALID_STYLE_IDS.has(saved)) return saved;
  return 'ios-studio';
}

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme debe usarse dentro de ThemeProvider');
  }
  return context;
};

export const ThemeProvider = ({ children }) => {
  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      const urlTheme = new URLSearchParams(window.location.search).get('theme');
      const saved =
        urlTheme === 'dark' || urlTheme === 'light' ? urlTheme : localStorage.getItem('theme');
      if (saved) {
        const isDarkMode = saved === 'dark';
        document.documentElement.classList.toggle('dark', isDarkMode);
        return isDarkMode;
      }
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', prefersDark);
      return prefersDark;
    }
    return false;
  });

  const [uiStyle, setUiStyleState] = useState(() => {
    const initial = resolveInitialStyle();
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.style = initial;
    }
    return initial;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    if (isDark) {
      root.classList.add('dark');
    }
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    document.documentElement.dataset.style = uiStyle;
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    if (params?.get('capture') !== '1' && !params?.get('style')) {
      localStorage.setItem('uiStyle', uiStyle);
    }
  }, [uiStyle]);

  const toggleTheme = () => setIsDark((prev) => !prev);
  const setTheme = (dark) => setIsDark(Boolean(dark));
  const setUiStyle = (next) => {
    if (VALID_STYLE_IDS.has(next)) {
      setUiStyleState(next);
    }
  };

  return (
    <ThemeContext.Provider
      value={{ isDark, toggleTheme, setTheme, uiStyle, setUiStyle, uiStyles: UI_STYLES }}
    >
      {children}
    </ThemeContext.Provider>
  );
};
