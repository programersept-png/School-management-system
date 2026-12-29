import React from 'react';
import { FaCheck, FaExclamationTriangle, FaMoon, FaSun } from 'react-icons/fa';
import { useTheme } from './ThemeProvider';
import styles from './ThemeSwitcher.module.css';

const ThemeSwitcher = () => {
  const { theme, status, setThemePreference } = useTheme();
  return (
    <div className={styles.control}>
      <fieldset className={styles.options} disabled={status === 'saving'} aria-describedby="theme-preference-status">
        <legend className={styles.srOnly}>Appearance</legend>
        <label className={`${styles.option} ${theme === 'dark' ? styles.selected : ''}`}>
          <input type="radio" name="theme-preference" value="dark" checked={theme === 'dark'} onChange={() => setThemePreference('dark')} />
          <span>Dark</span><FaMoon aria-hidden="true" />
        </label>
        <label className={`${styles.option} ${theme === 'light' ? styles.selected : ''}`}>
          <input type="radio" name="theme-preference" value="light" checked={theme === 'light'} onChange={() => setThemePreference('light')} />
          <span>Light</span><FaSun aria-hidden="true" />
        </label>
      </fieldset>
      <span id="theme-preference-status" className={`${styles.status} ${status === 'error' ? styles.error : ''}`} role="status" aria-live="polite">
        {status === 'saving' && 'Saving…'}
        {status === 'saved' && <><FaCheck aria-hidden="true" /> Saved</>}
        {status === 'error' && <><FaExclamationTriangle aria-hidden="true" /> Try again</>}
      </span>
    </div>
  );
};

export default ThemeSwitcher;
