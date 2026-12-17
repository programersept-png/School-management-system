import React, { useEffect, useId, useRef, useState } from 'react';
import { FaCheckCircle, FaRedo, FaSave, FaSpinner, FaTimesCircle } from 'react-icons/fa';
import api from '../services/api';
import ImageUploadField from './ImageUploadField';
import styles from './ProfilePictureEditor.module.css';

const ProfilePictureEditor = ({ value = '', name = 'Staff member', onSaved }) => {
  const titleId = useId();
  const [draft, setDraft] = useState(value || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const savedValueRef = useRef(value || '');
  const dirty = draft !== (value || '');

  useEffect(() => {
    setDraft(value || '');
    if ((value || '') !== savedValueRef.current) {
      setError('');
      setNotice('');
    }
  }, [value]);

  const updateDraft = (nextValue) => {
    setDraft(nextValue);
    setError('');
    setNotice('');
  };

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch('/auth/profile-picture', { profilePic: draft });
      const profilePic = data.profilePic || '';
      savedValueRef.current = profilePic;
      setDraft(profilePic);
      setNotice(profilePic ? 'Profile picture updated.' : 'Profile picture removed. Initials will be shown.');
      onSaved(profilePic);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save your profile picture.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={styles.editor} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div>
          <span>Personalize your account</span>
          <h3 id={titleId}>Profile picture</h3>
          <p>Choose a photo that staff and school leadership can recognize.</p>
        </div>
        <span className={styles.badge}>{name}</span>
      </div>
      <ImageUploadField
        label="Your photo"
        value={draft}
        onChange={updateDraft}
        dirty={dirty}
        disabled={saving}
        helperText="Square crop · PNG, JPEG, or WebP · resized to 512 px before saving."
      />
      <div className={styles.footer}>
        <button type="button" className={styles.cancelButton} onClick={() => updateDraft(value || '')} disabled={!dirty || saving}>
          <FaRedo /> Reset
        </button>
        <button type="button" className={styles.saveButton} onClick={save} disabled={!dirty || saving}>
          {saving ? <FaSpinner className={styles.spinner} /> : <FaSave />}
          {saving ? 'Saving…' : draft ? 'Save picture' : 'Remove picture'}
        </button>
      </div>
      {error && <p className={styles.error} role="alert"><FaTimesCircle /> {error}</p>}
      {notice && <p className={styles.notice} role="status"><FaCheckCircle /> {notice}</p>}
    </section>
  );
};

export default ProfilePictureEditor;
