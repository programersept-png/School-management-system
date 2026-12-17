import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/api';

const ThemeContext = createContext(null);
const THEME_KEY = 'themePreference';
const THEMES = ['light', 'dark', 'system'];

const isTheme = (value) => THEMES.includes(value);

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('userInfo') || 'null');
  } catch {
    localStorage.removeItem('userInfo');
    return null;
  }
};

const getInitialTheme = () => {
  const user = readStoredUser();
  if (isTheme(user?.themePreference)) return user.themePreference;
  const localTheme = localStorage.getItem(THEME_KEY);
  return isTheme(localTheme) ? localTheme : 'system';
};

const getSystemTheme = () => (
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
);

const applyTheme = (theme) => {
  const resolvedTheme = theme === 'system' ? getSystemTheme() : theme;
  document.documentElement.dataset.theme = resolvedTheme;
  document.documentElement.style.colorScheme = resolvedTheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    resolvedTheme === 'dark' ? '#0b1220' : '#f5f7fb'
  );
};

const ThemeProvider = ({ children }) => {
  const location = useLocation();
  const [theme, setTheme] = useState(getInitialTheme);
  const [status, setStatus] = useState('idle');
  const requestId = useRef(0);

  useEffect(() => {
    setTheme(getInitialTheme());
    setStatus('idle');
  }, [location.pathname]);

  useEffect(() => {
    applyTheme(theme);
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      if (theme === 'system') applyTheme(theme);
    };
    mediaQuery?.addEventListener?.('change', handleSystemThemeChange);
    return () => mediaQuery?.removeEventListener?.('change', handleSystemThemeChange);
  }, [theme]);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === THEME_KEY || event.key === 'userInfo') {
        setTheme(getInitialTheme());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const updateUserTheme = (nextTheme) => {
    const user = readStoredUser();
    if (!user) return;
    localStorage.setItem('userInfo', JSON.stringify({ ...user, themePreference: nextTheme }));
  };

  const setThemePreference = useCallback(async (nextTheme) => {
    if (!isTheme(nextTheme)) return false;

    const user = readStoredUser();
    const previousTheme = getInitialTheme();
    const currentRequest = ++requestId.current;

    setTheme(nextTheme);
    setStatus('idle');
    localStorage.setItem(THEME_KEY, nextTheme);
    updateUserTheme(nextTheme);

    if (!user?.token) return true;

    setStatus('saving');
    try {
      const { data } = await api.patch('/auth/preferences', { themePreference: nextTheme });
      if (currentRequest !== requestId.current) return true;
      updateUserTheme(data.themePreference);
      localStorage.setItem(THEME_KEY, data.themePreference);
      setTheme(data.themePreference);
      setStatus('saved');
      return true;
    } catch (error) {
      if (currentRequest !== requestId.current) return false;
      setTheme(previousTheme);
      localStorage.setItem(THEME_KEY, previousTheme);
      updateUserTheme(previousTheme);
      setStatus('error');
      return false;
    }
  }, []);

  const value = useMemo(() => ({
    theme,
    resolvedTheme: theme === 'system' ? getSystemTheme() : theme,
    status,
    setThemePreference
  }), [theme, status, setThemePreference]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
};

export default ThemeProvider;
