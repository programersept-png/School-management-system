import React, { useRef, useState } from 'react';
import { FaEraser, FaUndo, FaUpload } from 'react-icons/fa';
import styles from './AnswerCanvas.module.css';

const AnswerCanvas = ({ onUpload, disabled = false, uploading = false, uploadProgress = 0, hasExistingAttachment = false }) => {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const historyRef = useRef([]);
  const [penColor, setPenColor] = useState('#172554');
  const [penSize, setPenSize] = useState(4);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [error, setError] = useState('');

  const getContext = () => canvasRef.current?.getContext('2d');

  const pointFromEvent = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height)
    };
  };

  const remember = () => {
    const canvas = canvasRef.current;
    const context = getContext();
    if (!canvas || !context) return;
    historyRef.current.push(context.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 20) historyRef.current.shift();
    setCanUndo(true);
  };

  const startDrawing = (event) => {
    if (disabled || uploading || event.button > 0) return;
    const context = getContext();
    if (!context) {
      setError('Drawing is not supported in this browser. You can upload an image instead.');
      return;
    }
    event.preventDefault();
    remember();
    drawingRef.current = true;
    canvasRef.current.setPointerCapture?.(event.pointerId);
    const point = pointFromEvent(event);
    lastPointRef.current = point;
    context.beginPath();
    context.arc(point.x, point.y, penSize / 2, 0, Math.PI * 2);
    context.fillStyle = penColor;
    context.fill();
    setHasDrawing(true);
    setError('');
  };

  const continueDrawing = (event) => {
    if (!drawingRef.current || disabled || uploading) return;
    event.preventDefault();
    const context = getContext();
    const point = pointFromEvent(event);
    const previous = lastPointRef.current || point;
    context.strokeStyle = penColor;
    context.lineWidth = penSize;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    lastPointRef.current = point;
  };

  const stopDrawing = (event) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    if (canvasRef.current?.hasPointerCapture?.(event.pointerId)) {
      canvasRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const undo = () => {
    if (disabled || uploading) return;
    const context = getContext();
    const previous = historyRef.current.pop();
    if (!context || !previous) return;
    context.putImageData(previous, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    setHasDrawing(historyRef.current.length > 0);
  };

  const clear = () => {
    if (disabled || uploading) return;
    const canvas = canvasRef.current;
    const context = getContext();
    if (!canvas || !context) return;
    remember();
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const uploadCanvas = () => {
    if (disabled || uploading || !canvasRef.current) return;
    setError('');
    const canvas = canvasRef.current;
    const sendBlob = (blob) => {
      if (!blob || blob.size === 0) {
        setError('The drawing is empty. Draw something before uploading.');
        return;
      }
      onUpload(blob);
    };
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(sendBlob, 'image/png');
    } else {
      const dataUrl = canvas.toDataURL('image/png');
      const [, content] = dataUrl.split(',');
      const binary = atob(content);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      sendBlob(new Blob([bytes], { type: 'image/png' }));
    }
  };

  return (
    <div className={styles.canvasField}>
      <div className={styles.canvasToolbar}>
        <label className={styles.penControl}>Pen color
          <input type="color" value={penColor} onChange={(event) => setPenColor(event.target.value)} disabled={disabled || uploading} />
        </label>
        <label className={styles.penControl}>Pen size
          <input type="range" min="1" max="18" value={penSize} onChange={(event) => setPenSize(Number(event.target.value))} disabled={disabled || uploading} />
          <output>{penSize}px</output>
        </label>
        <div className={styles.canvasActions}>
          <button type="button" className={styles.canvasButton} onClick={undo} disabled={disabled || uploading || !canUndo}><FaUndo /> Undo</button>
          <button type="button" className={styles.canvasButton} onClick={clear} disabled={disabled || uploading || !hasDrawing}><FaEraser /> Clear</button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className={styles.drawingCanvas}
        width={1000}
        height={460}
        role="img"
        aria-label="Diagram drawing canvas. Draw with a pointer, or upload an image using the button below."
        onPointerDown={startDrawing}
        onPointerMove={continueDrawing}
        onPointerUp={stopDrawing}
        onPointerCancel={stopDrawing}
      />
      {uploading && (
        <div className={styles.uploadProgress}>
          <div className={styles.progressTrack} role="progressbar" aria-label="Drawing upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={uploadProgress}>
            <span style={{ width: `${uploadProgress}%` }} />
          </div>
          <small>Uploading drawing… {uploadProgress}%</small>
        </div>
      )}
      {error && <p className={styles.canvasError} role="alert">{error}</p>}
      <div className={styles.canvasFooter}>
        <p>{hasExistingAttachment ? 'A saved drawing is attached. Draw and upload again to replace it.' : 'Draw your answer, then upload it to save it with your assessment.'}</p>
        <div className={styles.canvasFooterActions}>
          <label className={styles.uploadAlternative}>
            <FaUpload /> Upload image instead
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={disabled || uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onUpload(file);
              }}
            />
          </label>
          <button type="button" className={styles.uploadDrawing} onClick={uploadCanvas} disabled={disabled || uploading || !hasDrawing}>
            {uploading ? 'Uploading…' : 'Upload drawing'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AnswerCanvas;
