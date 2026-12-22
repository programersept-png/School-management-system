import React, { useEffect, useState } from 'react';
import { FaGraduationCap } from 'react-icons/fa';
import { useSchoolBranding } from '../services/schoolBranding';
import styles from './AccountEntryLoader.module.css';

const AccountEntryLoader = ({ children }) => {
  const branding = useSchoolBranding();
  const [visible, setVisible] = useState(true);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [logoReady, setLogoReady] = useState(!branding.logoUrl);

  useEffect(() => {
    setLogoReady(!branding.logoUrl);
  }, [branding.logoUrl]);

  useEffect(() => {
    const minimumTimer = window.setTimeout(() => setMinimumElapsed(true), 900);
    const fallbackTimer = window.setTimeout(() => setVisible(false), 2500);
    return () => {
      window.clearTimeout(minimumTimer);
      window.clearTimeout(fallbackTimer);
    };
  }, []);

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
