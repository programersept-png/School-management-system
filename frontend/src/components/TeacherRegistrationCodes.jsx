import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FaCheck, FaCopy, FaKey, FaRedo, FaUsers } from 'react-icons/fa';
import api from '../services/api';
import styles from './TeacherRegistrationCodes.module.css';

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const TeacherRegistrationCodes = ({ moduleAssignments = [] }) => {
  const assignedClasses = useMemo(() => (
    [...new Set(moduleAssignments.map((assignment) => assignment.className).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right))
  ), [moduleAssignments]);
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [generatingClass, setGeneratingClass] = useState('');
  const [confirmClass, setConfirmClass] = useState('');
  const [copiedClass, setCopiedClass] = useState('');
  const [copyError, setCopyError] = useState('');

  const loadCodes = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const { data } = await api.get('/teacher/registration-codes');
      setRecords(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load registration codes.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCodes();
  }, [loadCodes]);

  const recordByClass = new Map(records.map((record) => [record.className, record]));

  const generateCode = async (className) => {
    setGeneratingClass(className);
    setError('');
    setNotice('');
    setCopyError('');
    try {
      const { data } = await api.post('/teacher/registration-codes', { className });
      setRecords((current) => [...current.filter((record) => record.className !== className), data]
        .sort((left, right) => left.className.localeCompare(right.className)));
      setConfirmClass('');
      setNotice(`Registration code updated for ${className}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to generate the registration code.');
    } finally {
      setGeneratingClass('');
    }
  };

  const copyCode = async (record) => {
    setCopiedClass('');
    setCopyError('');
    try {
      await navigator.clipboard.writeText(record.code);
      setCopiedClass(record.className);
    } catch {
      setCopyError(`Unable to copy automatically. Select the code for ${record.className} and copy it manually.`);
    }
  };

  return (
    <section className={styles.wrapper} aria-labelledby="registration-codes-title">
      <header className={styles.header}>
        <span className={styles.headerIcon}><FaKey aria-hidden="true" /></span>
        <div>
          <h2 id="registration-codes-title">Student registration codes</h2>
          <p>Give students the code for their class. Codes expire after 30 days and can be shared with the whole class.</p>
        </div>
      </header>

      {error && <p className={styles.error} role="alert">{error} <button type="button" onClick={loadCodes}>Try again</button></p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {copyError && <p className={styles.error} role="alert">{copyError}</p>}

      {isLoading ? <p className={styles.emptyState}>Loading registration codes…</p> : !assignedClasses.length ? (
        <p className={styles.emptyState}>No classes are assigned to you. Ask the Dean of Studies to assign a class first.</p>
      ) : (
        <div className={styles.codeGrid}>
          {assignedClasses.map((className) => {
            const record = recordByClass.get(className);
            const isActive = Boolean(record?.code && record?.isActive);
            const hasCode = Boolean(record?.code);
            const isGenerating = generatingClass === className;
            const isConfirming = confirmClass === className;

            return (
              <article className={styles.codeCard} key={className}>
                <div className={styles.cardHeading}>
                  <div><FaUsers aria-hidden="true" /><strong>{className}</strong></div>
                  <span className={isActive ? styles.activeBadge : styles.inactiveBadge}>
                    {isActive ? 'Active' : hasCode ? 'Expired' : 'No code'}
                  </span>
                </div>

                <div className={styles.codeRow}>
                  {isActive ? (
                    <>
                      <input
                        className={styles.codeInput}
                        aria-label={`Registration code for ${className}`}
                        value={record.code}
                        readOnly
                        onFocus={(event) => event.target.select()}
                      />
                      <button
                        type="button"
                        className={styles.copyButton}
                        onClick={() => copyCode(record)}
                        disabled={isGenerating}
                        aria-label={`Copy registration code for ${className}`}
                      >
                        {copiedClass === className ? <FaCheck aria-hidden="true" /> : <FaCopy aria-hidden="true" />}
                        {copiedClass === className ? 'Copied' : 'Copy'}
                      </button>
                    </>
                  ) : <span className={styles.noCode}>{hasCode ? 'This code has expired.' : 'Generate a code for this class.'}</span>}
                </div>

                <dl className={styles.codeFacts}>
                  <div><dt>Registered students</dt><dd>{record ? record.registrationCount ?? 0 : '—'}</dd></div>
                  <div><dt>Expires</dt><dd>{isActive ? formatDate(record.expiresAt) : '—'}</dd></div>
                </dl>

                {isConfirming ? (
                  <div className={styles.confirmation} role="alert">
                    <p>Replace the current code? Students using the old code will need the new one.</p>
                    <div>
                      <button type="button" className={styles.confirmButton} onClick={() => generateCode(className)} disabled={isGenerating}>
                        {isGenerating ? 'Updating…' : 'Yes, replace code'}
                      </button>
                      <button type="button" className={styles.cancelButton} onClick={() => setConfirmClass('')} disabled={isGenerating}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.generateButton}
                    onClick={() => hasCode ? setConfirmClass(className) : generateCode(className)}
                    disabled={Boolean(generatingClass)}
                  >
                    {hasCode ? <FaRedo aria-hidden="true" /> : <FaKey aria-hidden="true" />}
                    {isGenerating ? 'Generating…' : hasCode ? 'Rotate code' : 'Generate code'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default TeacherRegistrationCodes;
