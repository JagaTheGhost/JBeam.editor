import React, { useState, useEffect } from 'react';
import { WarningIcon } from './Icons.jsx';

/**
 * Early Development Beta Notice Modal
 * Strict acknowledgment warning requiring explicit button click to dismiss.
 */
export function BetaCautionModal({ isOpen, version = 'v0.5', onAcknowledge }) {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDontShowAgain(false);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay dev-notice-overlay">
      <div
        className="modal-container dev-notice-modal"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dev-notice-title"
      >
        {/* Header */}
        <div className="dev-notice-header">
          <div className="dev-notice-icon-wrap">
            <WarningIcon size={20} />
          </div>
          <div className="dev-notice-header-copy">
            <div className="dev-notice-brand-row">
              <span className="dev-notice-brand">
                JBeam<span className="dev-notice-brand-ext">.editor</span>
              </span>
              <span className="dev-notice-version-pill">{version}</span>
            </div>
            <h3 id="dev-notice-title" className="dev-notice-heading">
              Early Development Beta Warning
            </h3>
          </div>
        </div>

        {/* Body */}
        <div className="dev-notice-body">
          <p className="dev-notice-intro">
            <strong className="dev-notice-brand-inline">
              JBeam<span className="dev-notice-brand-ext">.editor</span>
            </strong>{' '}
            is in active <strong>Beta ({version})</strong>. Features and file writers are still
            evolving, so unexpected file edits or parser edge cases can occur.
          </p>

          <div className="dev-notice-card">
            <div className="dev-notice-card-header">
              <WarningIcon size={13} />
              <span className="dev-notice-card-title">Before You Start Editing</span>
            </div>
            <div className="dev-notice-checklist">
              <div className="dev-notice-check-item">
                <span className="dev-notice-step-num">1</span>
                <div className="dev-notice-step-copy">
                  <strong>Create a backup copy</strong> of your vehicle mod before opening or saving
                  files.
                </div>
              </div>
              <div className="dev-notice-check-item">
                <span className="dev-notice-step-num">2</span>
                <div className="dev-notice-step-copy">
                  <strong>Never edit your only working copy</strong> — always work on a duplicate
                  folder.
                </div>
              </div>
            </div>
          </div>

          <div className="dev-notice-agentic-note">
            *Project is been developed under <span>AGENTIC WORKFLOW</span>
          </div>
        </div>

        {/* Footer */}
        <div className="dev-notice-footer">
          <label className="dev-notice-checkbox-label">
            <input
              type="checkbox"
              className="dev-notice-checkbox-input"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
            />
            <span className="dev-notice-checkbox-box" aria-hidden="true">
              {dontShowAgain && (
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <path
                    d="M2.5 6.2L4.9 8.6L9.5 3.6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
            <span className="dev-notice-checkbox-text">
              Don&apos;t show again until next update
            </span>
          </label>

          <button
            type="button"
            className="dev-notice-btn-primary"
            onClick={() => onAcknowledge(dontShowAgain)}
          >
            I Understand, Continue
          </button>
        </div>
      </div>
    </div>
  );
}

export default BetaCautionModal;
