import React from 'react';

const palette = {
  Academic: { background: '#e0f2fe', color: '#075985' },
  Examination: { background: '#ede9fe', color: '#5b21b6' },
  Meeting: { background: '#fef3c7', color: '#92400e' },
  Attendance: { background: '#dcfce7', color: '#166534' },
  General: { background: '#e2e8f0', color: '#475569' }
};

const MessageCategoryBadge = ({ category, confidence }) => {
  if (!category) return null;
  const colors = palette[category] || palette.General;
  const confidenceText = Number.isFinite(confidence) && confidence > 0
    ? ` · ${Math.round(confidence * 100)}% confidence`
    : '';

  return (
    <span
      title={`${category}${confidenceText}`}
      style={{
        display: 'inline-flex',
        marginLeft: 8,
        padding: '3px 8px',
        borderRadius: 999,
        background: colors.background,
        color: colors.color,
        fontSize: 10,
        fontWeight: 700,
        verticalAlign: 'middle',
        whiteSpace: 'nowrap'
      }}
    >
      {category}
    </span>
  );
};

export default MessageCategoryBadge;
