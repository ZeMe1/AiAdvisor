import React from 'react';
import ModalPortal from './ModalPortal.jsx';

export default function ConfirmModal({
  isOpen,
  title = 'Confirmation',
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = false,
  onConfirm,
  onCancel,
}) {
  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="modal-backdrop" onClick={onCancel}>
        <div
          className="modal-card"
          style={{ maxWidth: '440px' }}
          onClick={(e) => e.stopPropagation()}
        >
          <h3 className="t-section">{title}</h3>
          <p className="t-meta" style={{ margin: '8px 0 18px 0', fontSize: '13px', lineHeight: '19px' }}>
            {message}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn" onClick={onCancel}>
              {cancelText}
            </button>
            <button
              type="button"
              className={isDanger ? 'btn btn-danger' : 'btn btn-primary'}
              onClick={() => {
                onConfirm();
              }}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
