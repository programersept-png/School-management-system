import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaArrowRight, FaCalendarCheck, FaChartLine, FaCheckCircle, FaEnvelope,
  FaEye, FaEyeSlash, FaGraduationCap, FaHeadphones, FaKey, FaLock,
  FaShieldAlt, FaSignInAlt, FaSpinner, FaUser, FaUserPlus, FaUsers
} from 'react-icons/fa';
import styles from './Login.module.css';
import api from '../services/api';
import { useSchoolBranding } from '../services/schoolBranding';

const pathByRole = {
  teacher: '/teacher',
  dean_of_studies: '/dean-studies',
  headmaster: '/headmaster',
  super_admin: '/super-admin',
  dean_of_discipline: '/dean-discipline',
  admission_officer: '/admission',
  student: '/student'
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Login = () => {
  const navigate = useNavigate();
  const branding = useSchoolBranding();
  const [logoFailed, setLogoFailed] = useState(false);
  const [mode, setMode] = useState('login');
  const [accountType, setAccountType] = useState('student');
  const [form, setForm] = useState({
    name: '',
    registrationCode: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationCodeStatus, setRegistrationCodeStatus] = useState({ state: 'idle', className: '', message: '' });
  const nameRef = useRef(null);
  const registrationCodeRef = useRef(null);
  const registrationCodeRequestRef = useRef(0);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmPasswordRef = useRef(null);

  useEffect(() => setLogoFailed(false), [branding.logoUrl]);
  useEffect(() => {
    if (window.innerWidth <= 520) return;
    if (mode === 'register') nameRef.current?.focus();
    else emailRef.current?.focus();
  }, [mode]);
  useEffect(() => {
    const hasEarlierError = fieldErrors.name || fieldErrors.email || fieldErrors.password || fieldErrors.confirmPassword;
    if (fieldErrors.registrationCode && !hasEarlierError && !isSubmitting) registrationCodeRef.current?.focus();
  }, [fieldErrors.registrationCode, fieldErrors.name, fieldErrors.email, fieldErrors.password, fieldErrors.confirmPassword, isSubmitting]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === 'registrationCode') {
      registrationCodeRequestRef.current += 1;
      setRegistrationCodeStatus({ state: 'idle', className: '', message: '' });
    }
    setError('');
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const switchMode = (nextMode) => {
    if (nextMode === mode || isSubmitting) return;
    setMode(nextMode);
    setError('');
    setRegistrationNotice('');
    setFieldErrors({});
    registrationCodeRequestRef.current += 1;
    setRegistrationCodeStatus({ state: 'idle', className: '', message: '' });
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const validateRegistrationCode = async () => {
    const code = form.registrationCode.trim();
    const requestId = registrationCodeRequestRef.current + 1;
    registrationCodeRequestRef.current = requestId;
    if (accountType !== 'student' || !code) {
      setRegistrationCodeStatus({ state: 'idle', className: '', message: '' });
      return;
    }

    setRegistrationCodeStatus({ state: 'checking', className: '', message: 'Checking code…' });
    try {
      const { data } = await api.post('/auth/validate-registration-code', { registrationCode: code });
      if (registrationCodeRequestRef.current === requestId) {
        setRegistrationCodeStatus({ state: 'valid', className: data.className || '', message: '' });
      }
    } catch (validationError) {
      if (registrationCodeRequestRef.current === requestId) {
        setRegistrationCodeStatus({
          state: 'invalid',
          className: '',
          message: validationError.response?.data?.message || 'Could not verify this code. Check your connection and try again.'
        });
      }
    }
  };

  const validateLogin = () => {
    const errors = {};
    const normalizedEmail = form.email.trim();
    if (!normalizedEmail) errors.email = 'Enter your email address.';
    else if (!emailPattern.test(normalizedEmail)) errors.email = 'Enter a valid email address.';
    if (!form.password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (errors.email) emailRef.current?.focus();
    else if (errors.password) passwordRef.current?.focus();
    return Object.keys(errors).length === 0;
  };

  const validateRegistration = () => {
    const errors = {};
    const normalizedEmail = form.email.trim();
    if (!form.name.trim()) errors.name = 'Enter your full name.';
    else if (form.name.trim().length > 120) errors.name = 'Use 120 characters or fewer.';
    if (accountType === 'student' && !form.registrationCode.trim()) errors.registrationCode = 'Enter the registration code from your teacher.';
    if (!normalizedEmail) errors.email = 'Enter your email address.';
    else if (!emailPattern.test(normalizedEmail)) errors.email = 'Enter a valid email address.';
    if (!form.password) errors.password = 'Create a password.';
    else if (form.password.length < 8 || form.password.length > 72) errors.password = 'Use between 8 and 72 characters.';
    if (!form.confirmPassword) errors.confirmPassword = 'Confirm your password.';
    else if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match.';
    setFieldErrors(errors);
    if (errors.name) nameRef.current?.focus();
    else if (errors.registrationCode) registrationCodeRef.current?.focus();
    else if (errors.email) emailRef.current?.focus();
    else if (errors.password) passwordRef.current?.focus();
    else if (errors.confirmPassword) confirmPasswordRef.current?.focus();
    return Object.keys(errors).length === 0;
  };

  const completeAuthentication = (data) => {
    localStorage.setItem('userInfo', JSON.stringify(data));
    navigate(pathByRole[data.role] || '/student', { replace: true });
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError('');
    if (!validateLogin()) return;
    setIsSubmitting(true);
    try {
      const { data } = await api.post('/auth/login', {
        email: form.email.trim(),
        password: form.password
      });
      completeAuthentication(data);
    } catch (loginError) {
      setError(loginError.response?.data?.message || 'Unable to sign in. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegistration = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError('');
    setRegistrationNotice('');
    if (!validateRegistration()) return;
    setIsSubmitting(true);
    try {
      const { data } = await api.post('/auth/register', {
        name: form.name.trim(),
        ...(accountType === 'teacher' ? { accountType: 'teacher' } : {}),
        ...(accountType === 'student' ? { registrationCode: form.registrationCode.trim() } : {}),
        email: form.email.trim(),
        password: form.password
      });
      if (data.pendingApproval) {
        setRegistrationNotice('Your teacher account was created and is awaiting approval from the Dean of Studies. You can sign in after it is approved.');
        setForm((current) => ({ ...current, password: '', confirmPassword: '' }));
        setShowPassword(false);
        setShowConfirmPassword(false);
        return;
      }
      completeAuthentication(data);
    } catch (registrationError) {
      const responseFields = registrationError.response?.data?.fields;
      if (responseFields) setFieldErrors((current) => ({ ...current, ...responseFields }));
      setError(registrationError.response?.data?.message || 'Unable to create your account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRegistering = mode === 'register';
  const isTeacherRegistering = isRegistering && accountType === 'teacher';

  return (
    <div className={styles.container}>
      <div className={styles.ambientOrbOne} aria-hidden="true" />
      <div className={styles.ambientOrbTwo} aria-hidden="true" />
      <main className={styles.authLayout}>
        <section className={styles.storyPanel} aria-label={branding.schoolName}>
          <div className={styles.storyGrid} aria-hidden="true" />
          <div className={styles.storyGlow} aria-hidden="true" />
          <div className={styles.schoolBrand}>
            <div className={styles.crest} aria-hidden="true">
              {branding.logoUrl && !logoFailed ? (
                <img src={branding.logoUrl} alt="" className={styles.crestImage} onError={() => setLogoFailed(true)} />
              ) : <FaGraduationCap />}
            </div>
            <div>
              <span>School portal</span>
              <strong>{branding.schoolName}</strong>
            </div>
          </div>

          <div className={styles.storyContent}>
            <div className={styles.eyebrow}><span /> Knowledge · Discipline · Success</div>
            <h1>Your school.<br /><em>Connected.</em></h1>
            <p className={styles.storyDescription}>
              Marks, attendance, messages, and school updates — together in one secure place.
            </p>
            <div className={styles.featureGrid}>
              <article className={styles.featureCard}>
                <span><FaChartLine /></span>
                <div><strong>Follow your progress</strong><p>Clear results and academic insights.</p></div>
              </article>
              <article className={styles.featureCard}>
                <span><FaCalendarCheck /></span>
                <div><strong>Stay up to date</strong><p>Attendance and daily school updates.</p></div>
              </article>
              <article className={styles.featureCard}>
                <span><FaUsers /></span>
                <div><strong>One community</strong><p>Students, teachers, and leadership.</p></div>
              </article>
            </div>
          </div>

          <div className={styles.storyFooter}>
            <FaShieldAlt aria-hidden="true" />
            <span>Secure access for every member of our school community.</span>
          </div>
        </section>

        <section className={`${styles.formPanel} ${isRegistering && accountType === 'student' ? styles.studentRegistrationPanel : ''}`}>
          <div className={styles.mobileBrand}>
            <div className={styles.mobileCrest}>
              {branding.logoUrl && !logoFailed ? (
                <img src={branding.logoUrl} alt="" onError={() => setLogoFailed(true)} />
              ) : <FaGraduationCap />}
            </div>
            <div><strong>{branding.schoolName}</strong><span>School management system</span></div>
          </div>

          <div className={styles.authCard}>
            <div className={styles.cardAccent} aria-hidden="true" />
            <header className={styles.cardHeader}>
              <div className={styles.modeIcon}>{isRegistering ? <FaUserPlus /> : <FaSignInAlt />}</div>
              <span className={styles.cardEyebrow}>School portal</span>
              <h2>{isRegistering ? 'Create your account' : 'Welcome back'}</h2>
              <p>
                {isRegistering
                  ? isTeacherRegistering
                    ? 'Create a teacher account. The Dean of Studies must approve it before you can sign in.'
                    : 'Enter the registration code from your teacher. Your student ID is generated automatically.'
                  : 'Sign in with your email and password. We’ll open the right dashboard for you.'}
              </p>
            </header>

            <div className={styles.authTabs} role="tablist" aria-label="Account access">
              <button
                type="button"
                id="login-tab"
                role="tab"
                aria-selected={!isRegistering}
                aria-controls="auth-form-panel"
                className={`${styles.authTab} ${!isRegistering ? styles.authTabActive : ''}`}
                onClick={() => switchMode('login')}
                disabled={isSubmitting}
              >
                <FaSignInAlt /> Sign in
              </button>
              <button
                type="button"
                id="register-tab"
                role="tab"
                aria-selected={isRegistering}
                aria-controls="auth-form-panel"
                className={`${styles.authTab} ${isRegistering ? styles.authTabActive : ''}`}
                onClick={() => switchMode('register')}
                disabled={isSubmitting}
              >
                <FaUserPlus /> Create account
              </button>
            </div>

            <form
              id="auth-form-panel"
              className={styles.authForm}
              role="tabpanel"
              aria-labelledby={isRegistering ? 'register-tab' : 'login-tab'}
              onSubmit={isRegistering ? handleRegistration : handleLogin}
              noValidate
              aria-busy={isSubmitting}
            >
              {isRegistering && (
                <div className={`${styles.accountTypeGroup} ${styles.fullWidth}`} role="group" aria-label="Account type">
                  <button
                    type="button"
                    className={`${styles.accountTypeButton} ${accountType === 'teacher' ? styles.accountTypeButtonActive : ''}`}
                    aria-pressed={accountType === 'teacher'}
                    onClick={() => { setAccountType('teacher'); registrationCodeRequestRef.current += 1; setRegistrationCodeStatus({ state: 'idle', className: '', message: '' }); setFieldErrors((current) => ({ ...current, registrationCode: undefined })); setError(''); setRegistrationNotice(''); }}
                    disabled={isSubmitting}
                  >Teacher</button>
                  <button
                    type="button"
                    className={`${styles.accountTypeButton} ${accountType === 'student' ? styles.accountTypeButtonActive : ''}`}
                    aria-pressed={accountType === 'student'}
                    onClick={() => { setAccountType('student'); setFieldErrors((current) => ({ ...current, registrationCode: undefined })); setError(''); setRegistrationNotice(''); }}
                    disabled={isSubmitting}
                  >Student</button>
                </div>
              )}

              {isRegistering && (
                <>
                  <div className={`${styles.fieldGroup} ${styles.fullWidth}`}>
                    <label htmlFor="register-name">Full name</label>
                    <div className={styles.inputShell}>
                      <FaUser className={styles.inputIcon} aria-hidden="true" />
                      <input
                        ref={nameRef}
                        id="register-name"
                        name="name"
                        type="text"
                        placeholder="Enter your full name"
                        autoComplete="name"
                        value={form.name}
                        onChange={(event) => updateField('name', event.target.value)}
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                        disabled={isSubmitting}
                        maxLength={120}
                        required
                      />
                    </div>
                    {fieldErrors.name && <p id="name-error" className={styles.fieldError}>{fieldErrors.name}</p>}
                  </div>

                  {accountType === 'student' && <div className={`${styles.fieldGroup} ${styles.fullWidth}`}>
                    <label htmlFor="register-code">Registration code</label>
                    <div className={styles.inputShell}>
                      <FaKey className={styles.inputIcon} aria-hidden="true" />
                      <input
                        ref={registrationCodeRef}
                        id="register-code"
                        name="registrationCode"
                        type="text"
                        placeholder="MUB-XXXXX-XXXXX"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={form.registrationCode}
                        onChange={(event) => updateField('registrationCode', event.target.value)}
                        onBlur={validateRegistrationCode}
                        aria-invalid={Boolean(fieldErrors.registrationCode || registrationCodeStatus.state === 'invalid')}
                        aria-describedby={fieldErrors.registrationCode ? 'registration-code-error' : 'registration-code-status'}
                        disabled={isSubmitting}
                        maxLength={20}
                        required
                      />
                    </div>
                    {fieldErrors.registrationCode
                      ? <p id="registration-code-error" className={styles.fieldError}>{fieldErrors.registrationCode}</p>
                      : <p id="registration-code-status" className={registrationCodeStatus.state === 'invalid' ? styles.fieldError : styles.fieldHint} role={registrationCodeStatus.state === 'invalid' ? 'alert' : 'status'}>
                        {registrationCodeStatus.state === 'checking'
                          ? registrationCodeStatus.message
                          : registrationCodeStatus.state === 'valid'
                            ? `Code verified for ${registrationCodeStatus.className}.`
                            : registrationCodeStatus.state === 'invalid'
                              ? registrationCodeStatus.message
                              : 'Ask your teacher for the code for your class.'}
                      </p>}
                  </div>}
                </>
              )}

              <div className={`${styles.fieldGroup} ${isRegistering ? '' : styles.fullWidth}`}>
                <label htmlFor={isRegistering ? 'register-email' : 'login-email'}>Email address</label>
                <div className={styles.inputShell}>
                  <FaEnvelope className={styles.inputIcon} aria-hidden="true" />
                  <input
                    ref={emailRef}
                    id={isRegistering ? 'register-email' : 'login-email'}
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={form.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                    disabled={isSubmitting}
                    required
                  />
                </div>
                {fieldErrors.email && <p id="email-error" className={styles.fieldError}>{fieldErrors.email}</p>}
              </div>

              <div className={`${styles.fieldGroup} ${isRegistering ? '' : styles.fullWidth}`}>
                <label htmlFor={isRegistering ? 'register-password' : 'login-password'}>Password</label>
                <div className={styles.inputShell}>
                  <FaLock className={styles.inputIcon} aria-hidden="true" />
                  <input
                    ref={passwordRef}
                    id={isRegistering ? 'register-password' : 'login-password'}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder={isRegistering ? 'At least 8 characters' : 'Enter your password'}
                    autoComplete={isRegistering ? 'new-password' : 'current-password'}
                    value={form.password}
                    onChange={(event) => updateField('password', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                    disabled={isSubmitting}
                    minLength={isRegistering ? 8 : undefined}
                    maxLength={isRegistering ? 72 : undefined}
                    required
                  />
                  <button
                    type="button"
                    className={styles.passwordToggle}
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    disabled={isSubmitting}
                  >
                    {showPassword ? <FaEyeSlash /> : <FaEye />}
                  </button>
                </div>
                {fieldErrors.password && <p id="password-error" className={styles.fieldError}>{fieldErrors.password}</p>}
              </div>

              {isRegistering && (
                <div className={styles.fieldGroup}>
                  <label htmlFor="register-confirm-password">Confirm password</label>
                  <div className={styles.inputShell}>
                    <FaLock className={styles.inputIcon} aria-hidden="true" />
                    <input
                      ref={confirmPasswordRef}
                      id="register-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Repeat your password"
                      autoComplete="new-password"
                      value={form.confirmPassword}
                      onChange={(event) => updateField('confirmPassword', event.target.value)}
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      aria-describedby={fieldErrors.confirmPassword ? 'confirm-password-error' : undefined}
                      disabled={isSubmitting}
                      maxLength={72}
                      required
                    />
                    <button
                      type="button"
                      className={styles.passwordToggle}
                      onClick={() => setShowConfirmPassword((current) => !current)}
                      aria-label={showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'}
                      aria-pressed={showConfirmPassword}
                      disabled={isSubmitting}
                    >
                      {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && <p id="confirm-password-error" className={styles.fieldError}>{fieldErrors.confirmPassword}</p>}
                </div>
              )}

              {error && <p className={styles.formAlert} role="alert">{error}</p>}
              {registrationNotice && <p className={styles.successNotice} role="status">{registrationNotice}</p>}

              <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
                {isSubmitting ? <FaSpinner className={styles.spinner} /> : isRegistering ? <FaUserPlus /> : <FaSignInAlt />}
                <span>{isSubmitting ? (isRegistering ? 'Creating account...' : 'Signing in...') : isRegistering ? 'Create account' : 'Sign in'}</span>
                {!isSubmitting && <FaArrowRight className={styles.submitArrow} />}
              </button>

              <div className={styles.helpNote}>
                {isRegistering ? <FaShieldAlt aria-hidden="true" /> : <FaHeadphones aria-hidden="true" />}
                <p>
                  {isRegistering
                    ? isTeacherRegistering
                      ? 'Teacher accounts need Dean of Studies approval before portal access is enabled.'
                      : 'Student accounts require the registration code provided by a teacher.'
                    : 'Need help signing in? Contact your school administrator.'}
                </p>
              </div>
            </form>

            <div className={styles.securityNote}>
              <FaCheckCircle aria-hidden="true" />
              <span>Your information is protected with secure account access.</span>
            </div>
            <p className={styles.copyright}>© {new Date().getFullYear()} Mubuga Technical Secondary School</p>
          </div>
        </section>
      </main>
    </div>
  );
};

export default Login;
