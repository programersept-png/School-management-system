import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FaGraduationCap } from 'react-icons/fa';
import { useSchoolBranding } from '../services/schoolBranding';
import styles from './AccountEntryLoader.module.css';

const AccountEntryLoader = ({ children }) => {
  const location = useLocation();
  const branding = useSchoolBranding();
  const [visible, setVisible] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(true);
  const [logoReady, setLogoReady] = useState(!branding.logoUrl);

  useEffect(() => {
    setLogoReady(!branding.logoUrl);
  }, [branding.logoUrl]);

  useEffect(() => {
    let storedUser;
    try {
      storedUser = JSON.parse(localStorage.getItem('userInfo') || 'null');
    } catch {
      return undefined;
    }
    if (!storedUser?.token || storedUser.role === 'student') return undefined;

    setVisible(true);
    setMinimumElapsed(false);
    let completed = false;
    const hide = () => {
      if (completed) return;
      completed = true;
      setVisible(false);
    };
    const minimumTimer = window.setTimeout(() => setMinimumElapsed(true), 650);
    const fallbackTimer = window.setTimeout(hide, 1400);
    return () => {
      window.clearTimeout(minimumTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, [location.key]);

  useEffect(() => {
    if (minimumElapsed && logoReady) setVisible(false);
  }, [minimumElapsed, logoReady]);

  return (
    <>
      {children}
      {visible && (
        <div className={styles.screen} role="status" aria-live="polite">
          <div className={styles.brand}>
            {branding.logoUrl ? (
              <img
                className={styles.logo}
                src={branding.logoUrl}
                alt={`${branding.schoolName} logo`}
                onLoad={() => setLogoReady(true)}
                onError={() => setLogoReady(true)}
              />
            ) : (
              <div className={styles.fallbackLogo} aria-hidden="true"><FaGraduationCap /></div>
            )}
            <div className={styles.eyebrow}>SCHOOL MANAGEMENT SYSTEM</div>
            <div className={styles.schoolName}>{branding.schoolName}</div>
            <div className={styles.loadingLabel}>Opening your account</div>
            <p className={styles.loadingHint}>Preparing your dashboard and school data…</p>
            <div className={styles.progressTrack} aria-hidden="true"><span /></div>
            <span className={styles.loadingFootnote}><i aria-hidden="true" /> Secure workspace</span>
          </div>
        </div>
      )}
    </>
  );
};

export default AccountEntryLoader;
