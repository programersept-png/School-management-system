import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import styles from './TeacherRegistration.module.css';

const TeacherRegistration = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);

    const userInfo = JSON.parse(localStorage.getItem('userInfo') || 'null');
    if (!userInfo?.token) {
      setError('Please sign in as the headmaster before registering a teacher.');
      setIsSubmitting(false);
      return;
    }

    try {
      const { data } = await api.post('/headmaster/teachers', {
        name,
        email,
        password
      }, {
        headers: { Authorization: `Bearer ${userInfo.token}` }
      });
      setMessage(`Teacher account created for ${data.name} (${data.email}).`);
      setName('');
      setEmail('');
      setPassword('');
    } catch (registrationError) {
      setError(registrationError.response?.data?.message || 'Unable to register teacher. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <Link className={styles.backLink} to="/headmaster">Back to Headmaster Dashboard</Link>
        <h1>Register a Teacher</h1>
        <p>Create a teacher account and assign their sign-in password.</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="teacher-name">Teacher name</label>
          <input
            id="teacher-name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />

          <label htmlFor="teacher-email">Email address</label>
          <input
            id="teacher-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="teacher-password">Initial password</label>
          <input
            id="teacher-password"
            type="password"
            autoComplete="new-password"
            minLength="8"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <small>Use at least 8 characters. The teacher can use this password to sign in.</small>

          {error && <p className={styles.error} role="alert">{error}</p>}
          {message && <p className={styles.success} role="status">{message}</p>}

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Create teacher account'}
          </button>
        </form>
      </section>
    </main>
  );
};

export default TeacherRegistration;
