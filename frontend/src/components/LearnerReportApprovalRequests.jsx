import React, { useEffect, useState } from 'react';
import { FaCheck, FaRedo, FaTimes } from 'react-icons/fa';
import api from '../services/api';
import styles from './LearnerReportApprovalRequests.module.css';

const LearnerReportApprovalRequests = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.get('/headmaster/learner-report-approval-requests');
      setRequests(data.requests || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load learner report approval requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRequests(); }, []);

  const reviewRequest = async (request, approved) => {
    setBusyId(request._id);
    setError('');
    try {
      const { data } = await api.patch(`/headmaster/learner-report-approval-requests/${request._id}`, { approved });
      setRequests((current) => current.filter((item) => item._id !== request._id));
      setNotice(data.message || `Learner report request ${approved ? 'approved' : 'rejected'}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to review this request.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className={styles.panel} aria-labelledby="learner-report-approval-title">
      <header className={styles.header}>
        <div><h2 id="learner-report-approval-title">Learner report approval</h2><p>Approve a Dean of Studies request before the report can be generated.</p></div>
        <button type="button" className={styles.refresh} onClick={loadRequests} disabled={loading}><FaRedo /> Refresh</button>
      </header>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {loading ? <p className={styles.empty}>Loading approval requests…</p> : requests.length ? (
        <div className={styles.list}>
          {requests.map((request) => (
            <article className={styles.item} key={request._id}>
              <div><strong>{request.studentName || `Whole class · ${request.className}`}</strong><span>{request.className} · {request.term}</span><small>Requested by {request.requestedBy}</small></div>
              <div className={styles.actions}>
                <button type="button" onClick={() => reviewRequest(request, true)} disabled={Boolean(busyId)}><FaCheck /> Approve</button>
                <button type="button" onClick={() => reviewRequest(request, false)} disabled={Boolean(busyId)}><FaTimes /> Reject</button>
              </div>
            </article>
          ))}
        </div>
      ) : <p className={styles.empty}>No learner report approval requests are waiting.</p>}
    </section>
  );
};

export default LearnerReportApprovalRequests;
