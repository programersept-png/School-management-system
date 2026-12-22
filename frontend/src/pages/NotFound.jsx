import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaArrowLeft, FaArrowRight, FaGraduationCap, FaHome } from 'react-icons/fa';
import { useSchoolBranding } from '../services/schoolBranding';
import styles from './NotFound.module.css';

const NotFound = () => {
  const navigate = useNavigate();
  const branding = useSchoolBranding();

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="not-found-title">
        <header className={styles.brand}>
          {branding.logoUrl ? (
            <img src={branding.logoUrl} alt={`${branding.schoolName} logo`} />
          ) : (
            <span className={styles.fallbackLogo} aria-hidden="true"><FaGraduationCap /></span>
          )}
          <span>{branding.schoolName}</span>
        </header>

        <div className={styles.content}>
          <p className={styles.code}>404</p>
          <div className={styles.rule} aria-hidden="true"><span /></div>
          <p className={styles.eyebrow}>Page not found</p>
          <h1 id="not-found-title">We can&apos;t find that page.</h1>
          <p className={styles.description}>
            The address may be incorrect, or the page may have moved. Check the link or return to the portal.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.backButton} onClick={() => navigate(-1)}>
              <FaArrowLeft aria-hidden="true" /> Go back
            </button>
            <Link className={styles.homeButton} to="/">
              <FaHome aria-hidden="true" /> Home <FaArrowRight className={styles.homeArrow} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <footer className={styles.footer}>Mubuga School Management System</footer>
      </section>
    </main>
  );
};

export default NotFound;
