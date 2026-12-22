import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  FaCamera, FaCheckCircle, FaExclamationCircle, FaKeyboard, FaQrcode, FaStop
} from 'react-icons/fa';
import api from '../services/api';
import styles from '../pages/StudentDashboard.module.css';

const READER_ID = 'student-attendance-qr-reader';

const AttendanceQrScanner = ({ onRecorded }) => {
  const scannerRef = useRef(null);
  const submitLockRef = useRef(false);
  const mountedRef = useRef(true);
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [feedback, setFeedback] = useState(null);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner?.isScanning) {
      try {
        await scanner.stop();
      } catch {
        // The camera may already be unavailable after a permission change.
      }
    }
    scanner?.clear();
    if (mountedRef.current) setScanning(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner?.isScanning) {
        scanner.stop().catch(() => {}).finally(() => scanner.clear());
      } else {
        scanner?.clear();
      }
    };
  }, []);

  const submitCode = async (rawCode, lockHeld = false) => {
    const code = rawCode.trim();
    if (!code) {
      setFeedback({ type: 'error', message: 'Paste the check-in code from your teacher.' });
      return;
    }
    if (!lockHeld && submitLockRef.current) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const { data } = await api.post('/student/attendance/check-in', { token: code });
      setManualCode('');
      setFeedback({ type: 'success', message: data.message || 'Attendance recorded successfully.' });
      onRecorded?.(data);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error.response?.data?.message || 'Unable to record attendance. Please try again.'
      });
    } finally {
      submitLockRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const startCamera = async () => {
    if (!window.isSecureContext) {
      setCameraError('Camera scanning requires HTTPS or localhost. Use the manual check-in code below.');
      return;
    }

    setCameraError('');
    setFeedback(null);
    setStarting(true);
    try {
      await stopCamera();
      const scanner = new Html5Qrcode(READER_ID, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.777 },
        (decodedText) => {
          if (submitLockRef.current) return;
          submitLockRef.current = true;
          setManualCode(decodedText);
          stopCamera().then(() => submitCode(decodedText, true));
        },
        () => {}
      );
      if (mountedRef.current) setScanning(true);
    } catch {
      scannerRef.current?.clear();
      scannerRef.current = null;
      setCameraError('Unable to open the camera. Allow camera access or use the manual check-in code below.');
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  };

  const handleManualSubmit = (event) => {
    event.preventDefault();
    stopCamera().then(() => submitCode(manualCode));
  };

  return (
    <section className={styles.qrCheckInCard} aria-labelledby="qr-check-in-title">
      <div className={styles.qrCheckInHeading}>
        <span className={styles.qrCheckInIcon}><FaQrcode /></span>
        <div>
          <h3 id="qr-check-in-title">QR attendance check-in</h3>
          <p>Scan the code displayed by your teacher to record today’s attendance.</p>
        </div>
      </div>

      <div className={styles.qrReaderShell}>
        <div id={READER_ID} className={styles.qrReader} />
        {!scanning && !starting && (
          <div className={styles.qrReaderPlaceholder}>
            <FaCamera />
            <span>Camera preview</span>
          </div>
        )}
        {starting && <div className={styles.qrReaderPlaceholder}>Opening camera…</div>}
      </div>

      {cameraError && <p className={styles.qrCameraError} role="alert">{cameraError}</p>}

      <div className={styles.qrCameraActions}>
        {!scanning ? (
          <button type="button" className={styles.primaryButton} onClick={startCamera} disabled={starting || submitting}>
            <FaCamera /> {starting ? 'Opening camera…' : 'Start camera'}
          </button>
        ) : (
          <button type="button" className={styles.secondaryButton} onClick={stopCamera}>
            <FaStop /> Stop camera
          </button>
        )}
      </div>

      <form className={styles.qrManualForm} onSubmit={handleManualSubmit}>
        <label htmlFor="attendance-check-in-code">Or paste the check-in code</label>
        <div>
          <FaKeyboard aria-hidden="true" />
          <input
            id="attendance-check-in-code"
            value={manualCode}
            onChange={(event) => {
              setManualCode(event.target.value);
              setFeedback(null);
            }}
            placeholder="Paste code from your teacher"
            autoComplete="off"
            spellCheck={false}
            disabled={submitting}
          />
          <button type="submit" className={styles.primaryButton} disabled={submitting || !manualCode.trim()}>
            {submitting ? 'Recording…' : 'Record attendance'}
          </button>
        </div>
      </form>

      {feedback && (
        <p className={`${styles.qrFeedback} ${feedback.type === 'success' ? styles.qrFeedbackSuccess : styles.qrFeedbackError}`} role={feedback.type === 'success' ? 'status' : 'alert'}>
          {feedback.type === 'success' ? <FaCheckCircle /> : <FaExclamationCircle />}
          {feedback.message}
        </p>
      )}
      <p className={styles.qrCheckInNote}>Check-in codes expire after two minutes and only work for your class.</p>
    </section>
  );
};

export default AttendanceQrScanner;
