import React, { useEffect, useRef, useState } from 'react';
import { FaImage, FaSchool, FaSpinner, FaTrash, FaUpload, FaUser } from 'react-icons/fa';
import { MAX_PROFILE_DATA_URL_LENGTH, prepareImageFile } from '../services/imageUpload';
import styles from './ImageUploadField.module.css';

const ImageUploadField = ({
  label,
  value,
  onChange,
  helperText = 'PNG, JPEG, or WebP. The image is resized before saving.',
  variant = 'profile',
  maxDimension = 512,
  maxDataUrlLength = MAX_PROFILE_DATA_URL_LENGTH,
  disabled = false,
  dirty = false
}) => {
  const inputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const FallbackIcon = variant === 'logo' ? FaSchool : FaUser;

  useEffect(() => setPreviewFailed(false), [value]);
  useEffect(() => setError(''), [value]);

  const selectFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || disabled || processing) return;

    setError('');
    setProcessing(true);
    try {
      const dataUrl = await prepareImageFile(file, {
        maxDimension,
        maxDataUrlLength,
        shape: variant === 'logo' ? 'contain' : 'square'
      });
      onChange(dataUrl);
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to prepare this image.');
    } finally {
      setProcessing(false);
    }
  };

  const removeImage = () => {
    if (disabled || processing) return;
    setError('');
    onChange('');
  };

  return (
    <div className={`${styles.field} ${variant === 'logo' ? styles.logoField : ''}`}>
      <div className={styles.preview}>
        {value && !previewFailed ? (
          <img src={value} alt={`${label} preview`} onError={() => setPreviewFailed(true)} />
        ) : (
          <FallbackIcon aria-hidden="true" />
        )}
        {processing && <span className={styles.processing}><FaSpinner className={styles.spinner} /></span>}
      </div>
      <div className={styles.content}>
        <div className={styles.heading}>
          <strong>{label}</strong>
          {dirty && <span className={styles.dirty}><i /> Unsaved changes</span>}
        </div>
        <p>{helperText}</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled || processing}>
            {processing ? <FaSpinner className={styles.spinner} /> : <FaUpload />}
            {processing ? 'Preparing…' : value ? 'Change image' : 'Upload image'}
          </button>
          {value && (
            <button type="button" className={styles.removeButton} onClick={removeImage} disabled={disabled || processing}>
              <FaTrash /> Remove
            </button>
          )}
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={selectFile} hidden />
        </div>
        {!value && <span className={styles.hint}><FaImage /> No custom image selected</span>}
        {error && <span className={styles.error} role="alert">{error}</span>}
      </div>
    </div>
  );
};

export default ImageUploadField;
