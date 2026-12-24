import React from 'react';
import { FaCheck, FaDesktop, FaExclamationTriangle, FaMoon, FaSun } from 'react-icons/fa';
import { useTheme } from './ThemeProvider';
import styles from './ThemeSwitcher.module.css';

const ThemeSwitcher = () => {
  const { theme, status, setThemePreference } = useTheme();
  const ThemeIcon = theme === 'dark' ? FaMoon : theme === 'light' ? FaSun : FaDesktop;

  return (
    <div className={styles.control}>
      <label className={styles.label} htmlFor="theme-preference">
        <ThemeIcon aria-hidden="true" />
        <span>Appearance</span>
      </label>
      <div className={styles.selectWrap}>
        <select
          id="theme-preference"
          className={styles.select}
          value={theme}
          onChange={(event) => setThemePreference(event.target.value)}
          disabled={status === 'saving'}
          aria-describedby="theme-preference-status"
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </div>
      <div className={styles.meta}>
        <span className={styles.hint}>Applies across all pages</span>
        <span
          id="theme-preference-status"
          className={`${styles.status} ${status === 'error' ? styles.error : ''}`}
          role="status"
          aria-live="polite"
        >
          {status === 'saving' && 'Saving...'}
          {status === 'saved' && <><FaCheck aria-hidden="true" /> Saved</>}
          {status === 'error' && <><FaExclamationTriangle aria-hidden="true" /> Try again</>}
        </span>
      </div>
    </div>
  );
};

export default ThemeSwitcher;
