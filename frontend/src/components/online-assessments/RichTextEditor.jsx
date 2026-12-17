import React, { useEffect, useRef, useState } from 'react';
import {
  FaBold, FaItalic, FaUnderline, FaListOl, FaListUl, FaTable
} from 'react-icons/fa';
import styles from './OnlineAssessmentShared.module.css';

const MATH_SYMBOLS = ['π', '√', '×', '÷', '≤', '≥', '∑'];

const RichTextEditor = ({ value, onChange, disabled = false, label = 'Answer', id, placeholder = 'Write your answer…' }) => {
  const editorRef = useRef(null);
  const [activeFormats, setActiveFormats] = useState({});

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && document.activeElement !== editor && editor.innerHTML !== (value || '')) {
      editor.innerHTML = value || '';
    }
  }, [value]);

  useEffect(() => {
    const updateFormats = () => {
      if (!editorRef.current) return;
      try {
        setActiveFormats({
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          underline: document.queryCommandState('underline'),
          unordered: document.queryCommandState('insertUnorderedList'),
          ordered: document.queryCommandState('insertOrderedList')
        });
      } catch {
        setActiveFormats({});
      }
    };
    document.addEventListener('selectionchange', updateFormats);
    return () => document.removeEventListener('selectionchange', updateFormats);
  }, []);

  const emitChange = () => onChange?.(editorRef.current?.innerHTML || '');

  const runCommand = (command, commandValue = null) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const insertHtml = (html) => runCommand('insertHTML', html);
  const insertSymbol = (symbol) => runCommand('insertText', symbol);

  const tools = [
    { label: 'Bold', icon: <FaBold />, active: activeFormats.bold, action: () => runCommand('bold') },
    { label: 'Italic', icon: <FaItalic />, active: activeFormats.italic, action: () => runCommand('italic') },
    { label: 'Underline', icon: <FaUnderline />, active: activeFormats.underline, action: () => runCommand('underline') },
    { label: 'Bullet list', icon: <FaListUl />, active: activeFormats.unordered, action: () => runCommand('insertUnorderedList') },
    { label: 'Numbered list', icon: <FaListOl />, active: activeFormats.ordered, action: () => runCommand('insertOrderedList') },
    {
      label: 'Insert table',
      icon: <FaTable />,
      action: () => insertHtml('<table><tbody><tr><th>Heading 1</th><th>Heading 2</th></tr><tr><td>Value 1</td><td>Value 2</td></tr></tbody></table><p><br></p>')
    }
  ];

  return (
    <div className={`${styles.richText} ${disabled ? styles.richTextDisabled : ''}`}>
      <div className={styles.richTextToolbar} role="toolbar" aria-label={`${label} formatting`}>
        {tools.map((tool) => (
          <button
            key={tool.label}
            type="button"
            className={tool.active ? styles.formatButtonActive : styles.formatButton}
            aria-label={tool.label}
            aria-pressed={tool.active ? 'true' : 'false'}
            title={tool.label}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={tool.action}
          >
            {tool.icon}
          </button>
        ))}
        <span className={styles.toolbarDivider} aria-hidden="true" />
        <span className={styles.mathLabel}>Math</span>
        {MATH_SYMBOLS.map((symbol) => (
          <button
            key={symbol}
            type="button"
            className={styles.formatButton}
            aria-label={`Insert ${symbol}`}
            title={`Insert ${symbol}`}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insertSymbol(symbol)}
          >
            {symbol}
          </button>
        ))}
        <span className={styles.toolbarHint} aria-hidden="true">∑</span>
      </div>
      <div
        ref={editorRef}
        id={id}
        className={styles.richTextEditor}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        aria-disabled={disabled}
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        onPaste={(event) => {
          if (disabled) return;
          event.preventDefault();
          const text = event.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
          emitChange();
        }}
      />
    </div>
  );
};

export default RichTextEditor;
