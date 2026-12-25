import React, { useState, useEffect } from 'react';
import { WarningIcon } from './Icons.jsx';
import { Button, Checkbox, Modal } from './ui/index.js';
import './betaCautionModal.css';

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

  return (
    <Modal
      isOpen={isOpen}
      role="alertdialog"
      closeOnBackdrop={false}
      closeOnEscape={false}
      size="md"
      className="dev-notice-modal-shell"
      icon={
        <>
          <div className="dev-notice-icon-wrap">
            <WarningIcon size={20} />
          </div>
          <div className="dev-notice-brand-row">
            <span className="dev-notice-brand">
              JBeam<span className="dev-notice-brand-ext">.editor</span>
            </span>
            <span className="dev-notice-version-pill">{version}</span>
          </div>
        </>
      }
      title={<span className="dev-notice-heading">Early Development Beta Warning</span>}
      footer={
        <>
          <Checkbox
            checked={dontShowAgain}
            onChange={(checked) => setDontShowAgain(checked)}
            label="Don't show again until next update"
          />
          <Button
            variant="primary"
            size="lg"
            onClick={() => onAcknowledge(dontShowAgain)}
          >
            I Understand, Continue
          </Button>
        </>
      }
    >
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
    </Modal>
  );
}

export default BetaCautionModal;
