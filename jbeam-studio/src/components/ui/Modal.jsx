import React, { useEffect, useId, useRef } from 'react';
import { CloseIcon } from '../Icons.jsx';
import { Button, IconButton } from './Button.jsx';

/**
 * Accessible Modal primitive with focus restoration, Escape handling, and Tab trapping.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  icon = null,
  size = 'md',
  role = 'dialog',
  closeOnBackdrop = true,
  closeOnEscape = true,
  footer = null,
  className = '',
  children
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const prevFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);
  onCloseRef.current = onClose;
  closeOnEscapeRef.current = closeOnEscape;

  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;

    const el = dialogRef.current;
    if (el) {
      const focusable = el.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        el.focus();
      }
    }

    const handleKeyDown = (e) => {
      if (
        dialogRef.current &&
        typeof document !== 'undefined' &&
        typeof document.querySelectorAll === 'function'
      ) {
        const allModals = document.querySelectorAll('.ui-modal');
        if (allModals.length > 0 && allModals[allModals.length - 1] !== dialogRef.current) {
          return;
        }
      }
      if (e.key === 'Escape' && closeOnEscapeRef.current) {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="ui-modal-backdrop" onClick={closeOnBackdrop ? () => onClose?.() : undefined}>
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={`ui-modal ui-modal--${size} ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || onClose) && (
          <div className="ui-modal-header">
            <div className="ui-modal-title-row">
              {icon}
              {title && <span id={titleId}>{title}</span>}
            </div>
            {onClose && (
              <IconButton
                size="sm"
                variant="ghost"
                ariaLabel="Close dialog"
                tooltip="Close (Esc)"
                icon={<CloseIcon size={13} />}
                onClick={onClose}
              />
            )}
          </div>
        )}
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Standardized confirmation / unsaved-changes dialog built on Modal.
 */
export function ConfirmDialog({
  isOpen,
  onCancel,
  onConfirm,
  onDiscard = null,
  title = 'Confirm Action',
  message,
  subtext = null,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  discardLabel = "Don't Save",
  confirmVariant = 'primary'
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      role="alertdialog"
      footer={
        <>
          {onDiscard && (
            <Button variant="destructive" size="lg" onClick={onDiscard}>
              {discardLabel}
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={confirmVariant} size="lg" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div>{message}</div>
      {subtext && <p className="ui-confirm-subtext">{subtext}</p>}
    </Modal>
  );
}

export default Modal;
