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
  if (isTheme(user?.themePreference)) {
    if (user.themePreference === 'system' && !user.themePreferenceUpdatedAt) return 'light';
    return user.themePreference;
  }
  const localTheme = localStorage.getItem(THEME_KEY);
  return isTheme(localTheme) ? localTheme : 'light';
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
  const migrationAccount = useRef(null);
  const statusTimer = useRef(null);

  const showSavedStatus = useCallback(() => {
    if (statusTimer.current) window.clearTimeout(statusTimer.current);
    setStatus('saved');
    statusTimer.current = window.setTimeout(() => {
      setStatus((current) => current === 'saved' ? 'idle' : current);
      statusTimer.current = null;
    }, 1800);
  }, []);

  useEffect(() => () => {
    if (statusTimer.current) window.clearTimeout(statusTimer.current);
  }, []);

  useEffect(() => {
    setTheme(getInitialTheme());
    setStatus('idle');
  }, [location.pathname]);

  useEffect(() => {
    const user = readStoredUser();
    if (!user?.token || user.themePreference !== 'system' || user.themePreferenceUpdatedAt) return;

    const accountKey = user._id || user.email || user.token;
    if (migrationAccount.current === accountKey) return;
    migrationAccount.current = accountKey;
    const migrationRequest = ++requestId.current;

    api.patch('/auth/preferences', { themePreference: 'light' })
      .then(({ data }) => {
        const currentUser = readStoredUser();
        if (
          requestId.current !== migrationRequest
          || currentUser?.token !== user.token
          || currentUser?.themePreference !== 'system'
          || currentUser?.themePreferenceUpdatedAt
        ) return;
        localStorage.setItem('userInfo', JSON.stringify({
          ...currentUser,
          themePreference: data.themePreference,
          themePreferenceUpdatedAt: data.themePreferenceUpdatedAt
        }));
        localStorage.setItem(THEME_KEY, data.themePreference);
        setTheme(data.themePreference);
        showSavedStatus();
      })
      .catch(() => {
        if (migrationAccount.current === accountKey) migrationAccount.current = null;
      });
  }, [location.pathname, showSavedStatus]);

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

  const updateUserTheme = (nextTheme, updatedAt) => {
    const user = readStoredUser();
    if (!user) return;
    localStorage.setItem('userInfo', JSON.stringify({
      ...user,
      themePreference: nextTheme,
      themePreferenceUpdatedAt: updatedAt || user.themePreferenceUpdatedAt || null
    }));
  };

  const setThemePreference = useCallback(async (nextTheme) => {
    if (!isTheme(nextTheme)) return false;

    const user = readStoredUser();
    const previousTheme = getInitialTheme();
    const currentRequest = ++requestId.current;

    setTheme(nextTheme);
    if (statusTimer.current) {
      window.clearTimeout(statusTimer.current);
      statusTimer.current = null;
    }
    setStatus('idle');
    localStorage.setItem(THEME_KEY, nextTheme);
    updateUserTheme(nextTheme);

    if (!user?.token) return true;

    setStatus('saving');
    try {
      const { data } = await api.patch('/auth/preferences', { themePreference: nextTheme });
      if (currentRequest !== requestId.current) return true;
      updateUserTheme(data.themePreference, data.themePreferenceUpdatedAt);
      localStorage.setItem(THEME_KEY, data.themePreference);
      setTheme(data.themePreference);
      showSavedStatus();
      return true;
    } catch (error) {
      if (currentRequest !== requestId.current) return false;
      setTheme(previousTheme);
      localStorage.setItem(THEME_KEY, previousTheme);
      updateUserTheme(previousTheme);
      setStatus('error');
      return false;
    }
  }, [showSavedStatus]);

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
