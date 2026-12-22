import React, { Fragment, useEffect, useState } from 'react';
import { FaBars, FaGraduationCap, FaHeadphones, FaSignOutAlt, FaTimes } from 'react-icons/fa';
import styles from './Sidebar.module.css';
import { openSchoolAssistant } from './Chatbot';
import ThemeSwitcher from './ThemeSwitcher';
import { useSchoolBranding } from '../services/schoolBranding';

const Sidebar = ({ userName, userTitle, profilePic = '', menuItems, onNavigate, onLogout }) => {
  const branding = useSchoolBranding();
  const [logoFailed, setLogoFailed] = useState(false);
  const [profileFailed, setProfileFailed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => setLogoFailed(false), [branding.logoUrl]);
  useEffect(() => setProfileFailed(false), [profilePic]);
  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <Fragment>
    <div className={styles.mobileBar}>
      <button type="button" className={styles.menuToggle} aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileOpen} aria-controls="school-sidebar" onClick={() => setMobileOpen((open) => !open)}>
        {mobileOpen ? <FaTimes /> : <FaBars />}
      </button>
      <span className={styles.mobileBrand} title={branding.schoolName}>{branding.schoolName}</span>
    </div>
    {mobileOpen && <button type="button" className={styles.mobileBackdrop} aria-label="Close navigation menu" onClick={() => setMobileOpen(false)} />}
    <aside id="school-sidebar" className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ''}`}>
      <div className={styles.brand}>
        <div className={styles.logoMark} aria-hidden="true">
          {branding.logoUrl && !logoFailed ? (
            <img src={branding.logoUrl} alt="" className={styles.logoImage} onError={() => setLogoFailed(true)} />
          ) : (
            <><FaGraduationCap /><span /></>
          )}
        </div>
        <div className={styles.brandText}>
          <span>School portal</span>
          <h1>{branding.schoolName}</h1>
          <small>School management system</small>
        </div>
      </div>

      <div className={styles.userProfile}>
        <div className={styles.avatar}>
          {profilePic && !profileFailed ? (
            <img src={profilePic} alt="" onError={() => setProfileFailed(true)} />
          ) : initials}
          <span className={styles.onlineDot} />
        </div>
        <div className={styles.userInfo}>
          <span>Signed in as</span>
          <h3>{userName}</h3>
          <p>{userTitle}</p>
        </div>
      </div>

      <nav className={styles.navMenu} aria-label="Main navigation">
        <span className={styles.navLabel}>Workspace</span>
        {menuItems.map((item) => (
          <button
            type="button"
            key={item.name}
            className={`${styles.navItem} ${item.active ? styles.active : ''}`}
            onClick={() => {
              window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
              document.querySelector('main')?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
              onNavigate && onNavigate(item.name);
              setMobileOpen(false);
            }}
            aria-current={item.active ? 'page' : undefined}
          >
            <span className={styles.navIcon}>{item.icon}</span>
            <span className={styles.navText}>{item.name}</span>
            {item.badge && <span className={styles.badge}>{item.badge}</span>}
          </button>
        ))}
      </nav>

      <div className={styles.sidebarFooter}>
        <ThemeSwitcher />
        <button
          type="button"
          className={styles.supportCard}
          onClick={openSchoolAssistant}
          aria-label="Open school assistant"
          aria-controls="school-assistant-panel"
        >
          <span className={styles.supportIcon}><FaHeadphones /></span>
          <span className={styles.supportCopy}>
            <strong>Need assistance?</strong>
            <span>Chat with the school assistant.</span>
          </span>
        </button>
        <button type="button" className={styles.logoutBtn} onClick={onLogout} aria-label="Log out">
          <FaSignOutAlt />
          <span>Log out</span>
        </button>
      </div>
    </aside>
    </Fragment>
  );
};

export default Sidebar;
