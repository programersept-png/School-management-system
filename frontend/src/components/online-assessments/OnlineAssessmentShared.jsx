import React, { useEffect, useId, useRef, useState } from 'react';
import { FaDownload, FaFile, FaSpinner, FaTimes } from 'react-icons/fa';
import { onlineAssessmentApi, formatFileSize, getOnlineAssessmentError } from '../../services/onlineAssessments';
import styles from './OnlineAssessmentShared.module.css';

export const HtmlContent = ({ html, className = '', as: Tag = 'div' }) => (
  <Tag
    className={className}
    dangerouslySetInnerHTML={{ __html: typeof html === 'string' ? html : '' }}
  />
);

export const StatusBadge = ({ tone = 'neutral', children }) => (
  <span className={`${styles.statusBadge} ${styles[`tone_${tone}`] || styles.tone_neutral}`}>
    {children}
  </span>
);

export const FieldError = ({ id, children }) => (
  children ? <span className={styles.fieldError} id={id} role="alert">{children}</span> : null
);

export const Modal = ({
  title,
  description,
  onClose,
  children,
  footer,
  busy = false,
  size = 'medium',
  labelledBy
}) => {
  const generatedId = useId();
  const titleId = labelledBy || `online-dialog-${generatedId}`;
  const descriptionId = `${titleId}-description`;
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      const firstField = dialog?.querySelector('[autofocus], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)');
      (firstField || dialog)?.focus();
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busyRef.current) {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      const focusable = dialog?.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <div
      className={styles.modalBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className={`${styles.modal} ${styles[`modal_${size}`] || styles.modal_medium}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
      >
        <header className={styles.modalHeader}>
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} disabled={busy} aria-label="Close dialog">
            <FaTimes />
          </button>
        </header>
        <div className={styles.modalBody}>{children}</div>
        {footer && <footer className={styles.modalFooter}>{footer}</footer>}
      </section>
    </div>
  );
};

export const ConfirmDialog = ({ title, description, confirmLabel, cancelLabel = 'Cancel', onConfirm, onClose, busy = false, destructive = false, children }) => (
  <Modal
    title={title}
    description={description}
    onClose={onClose}
    busy={busy}
    size="small"
    footer={(
      <>
        <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={busy}>{cancelLabel}</button>
        <button type="button" className={`${styles.primaryButton} ${destructive ? styles.dangerButton : ''}`} onClick={onConfirm} disabled={busy}>
          {busy && <FaSpinner className={styles.spinner} />}{confirmLabel}
        </button>
      </>
    )}
  >
    {children}
  </Modal>
);

export const AttachmentViewer = ({ attachment, label = 'attachment' }) => {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const objectUrlRef = useRef('');

  const clearObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = '';
    }
  };

  useEffect(() => () => clearObjectUrl(), []);

  if (!attachment?.downloadUrl) {
    return <span className={styles.muted}>Attachment unavailable.</span>;
  }

  const openPreview = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    clearObjectUrl();
    try {
      const { data } = await onlineAssessmentApi.attachment(attachment.downloadUrl, { inline: true });
      const blob = data instanceof Blob ? data : new Blob([data], { type: attachment.mimeType || 'application/octet-stream' });
      const mimeType = attachment.mimeType || blob.type;
      if (mimeType.startsWith('image/') || mimeType === 'application/pdf') {
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setPreview({ kind: mimeType.startsWith('image/') ? 'image' : 'pdf', url });
      } else if (mimeType === 'text/plain' || mimeType === 'text/csv' || mimeType === 'application/csv') {
        setPreview({ kind: 'text', content: (await blob.text()).slice(0, 30000) });
      } else {
        setPreview({ kind: 'unsupported' });
      }
    } catch (previewError) {
      setError(getOnlineAssessmentError(previewError, `Unable to preview this ${label}.`));
    } finally {
      setLoading(false);
    }
  };

  const closePreview = () => {
    clearObjectUrl();
    setPreview(null);
    setError('');
  };

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    setError('');
    let url = '';
    try {
      const { data } = await onlineAssessmentApi.attachment(attachment.downloadUrl);
      const blob = data instanceof Blob ? data : new Blob([data], { type: attachment.mimeType });
      url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.originalName || 'attachment';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (downloadError) {
      setError(getOnlineAssessmentError(downloadError, `Unable to download this ${label}.`));
    } finally {
      if (url) URL.revokeObjectURL(url);
      setDownloading(false);
    }
  };

  return (
    <div className={styles.attachment}>
      <div className={styles.attachmentMeta}>
        <FaFile aria-hidden="true" />
        <span><strong>{attachment.originalName || 'Attachment'}</strong><small>{formatFileSize(attachment.size)}{attachment.mimeType ? ` · ${attachment.mimeType}` : ''}</small></span>
      </div>
      <div className={styles.attachmentActions}>
        <button type="button" className={styles.smallButton} onClick={openPreview} disabled={loading}>
          {loading ? <FaSpinner className={styles.spinner} /> : null}{loading ? 'Opening…' : 'Preview'}
        </button>
        <button type="button" className={styles.smallButton} onClick={download} disabled={downloading}>
          <FaDownload />{downloading ? 'Downloading…' : 'Download'}
        </button>
      </div>
      {error && <p className={styles.fieldError} role="alert">{error}</p>}
      {preview && (
        <div className={styles.attachmentPreview}>
          <div className={styles.attachmentPreviewHeader}>
            <strong>{attachment.originalName}</strong>
            <button type="button" className={styles.iconButton} onClick={closePreview} aria-label="Close attachment preview"><FaTimes /></button>
          </div>
          {preview.kind === 'image' && <img src={preview.url} alt={attachment.originalName || 'Assessment attachment'} />}
          {preview.kind === 'pdf' && <iframe src={preview.url} title={attachment.originalName || 'PDF attachment'} />}
          {preview.kind === 'text' && <pre>{preview.content}</pre>}
          {preview.kind === 'unsupported' && <p>This file type cannot be previewed here. Use Download to open it on your device.</p>}
        </div>
      )}
    </div>
  );
};
