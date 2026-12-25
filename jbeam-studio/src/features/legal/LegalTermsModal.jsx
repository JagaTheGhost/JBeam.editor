import React, { useState, useEffect } from 'react';
import { Modal, Button, Checkbox, ValidationBanner } from '../../components/ui/index.js';
import { BETA_DISCLOSURE_TEXT } from './legalDocuments.js';
import './legalModals.css';

export function LegalTermsModal({
  isOpen,
  termsVersion = '1.0',
  privacyVersion = '1.0',
  requiresTerms = true,
  requiresPrivacy = true,
  onOpenDocument,
  onAccept,
  onExit
}) {
  const [termsChecked, setTermsChecked] = useState(false);
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTermsChecked(false);
    setPrivacyChecked(false);
    setIsSubmitting(false);
    setErrorMsg(null);
  }, [isOpen]);

  const canContinue =
    (!requiresTerms || termsChecked) && (!requiresPrivacy || privacyChecked) && !isSubmitting;

  const handleContinue = async () => {
    if (!canContinue) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    const res = await onAccept({
      termsAccepted: !requiresTerms || termsChecked,
      privacyAccepted: !requiresPrivacy || privacyChecked,
      requiresTerms,
      requiresPrivacy
    });
    setIsSubmitting(false);
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not save acceptance record. Please try again.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      role="alertdialog"
      closeOnBackdrop={false}
      closeOnEscape={false}
      size="md"
      className="legal-modal-shell"
      title={
        <div className="legal-brand-header">
          <div className="legal-brand-row">
            <span className="legal-brand-name">
              JBeam<span className="legal-brand-ext">.editor</span>
            </span>
            <span className="legal-beta-pill">JBeam.editor — Beta</span>
          </div>
          <span className="legal-brand-subtitle">Terms of Use &amp; Privacy Notice</span>
        </div>
      }
      footer={
        <div className="legal-accept-footer">
          <Button variant="secondary" size="md" onClick={onExit} disabled={isSubmitting}>
            Exit Application
          </Button>
          <Button variant="primary" size="md" onClick={handleContinue} disabled={!canContinue}>
            {isSubmitting ? 'Saving...' : 'Continue'}
          </Button>
        </div>
      }
    >
      <div className="legal-accept-body">
        <div className="legal-beta-card">
          <span className="legal-beta-card-title">JBeam.editor Beta — Early Development</span>
          {BETA_DISCLOSURE_TEXT}
        </div>

        <div className="legal-doc-cards-grid">
          <button
            type="button"
            className="legal-doc-card-btn"
            onClick={() => onOpenDocument?.('terms')}
          >
            <span className="legal-doc-card-title">Read Terms of Use</span>
            <span className="legal-doc-card-meta">
              <span>v{termsVersion}</span>
              <span>Open →</span>
            </span>
          </button>

          <button
            type="button"
            className="legal-doc-card-btn"
            onClick={() => onOpenDocument?.('privacy')}
          >
            <span className="legal-doc-card-title">Read Privacy Policy</span>
            <span className="legal-doc-card-meta">
              <span>v{privacyVersion}</span>
              <span>Open →</span>
            </span>
          </button>

          <button
            type="button"
            className="legal-doc-card-btn"
            onClick={() => onOpenDocument?.('notices')}
          >
            <span className="legal-doc-card-title">Third-Party Notices</span>
            <span className="legal-doc-card-meta">
              <span>MIT &amp; OFL</span>
              <span>Open →</span>
            </span>
          </button>
        </div>

        <div className="legal-checkbox-group">
          {requiresTerms ? (
            <Checkbox
              checked={termsChecked}
              onChange={(checked) => setTermsChecked(checked)}
              label="I have read and agree to the Terms of Use."
            />
          ) : (
            <div className="legal-privacy-note">
              Terms of Use (v{termsVersion}) — already accepted.
            </div>
          )}
          {requiresPrivacy ? (
            <Checkbox
              checked={privacyChecked}
              onChange={(checked) => setPrivacyChecked(checked)}
              label="I acknowledge the Privacy Policy."
            />
          ) : (
            <div className="legal-privacy-note">
              Privacy Policy (v{privacyVersion}) — already acknowledged.
            </div>
          )}
        </div>

        <p className="legal-privacy-note">
          Accepting these terms does <strong>not</strong> enable diagnostic uploads. Optional
          diagnostics remain disabled by default and are only sent if you explicitly attach them in
          the Feedback &amp; Diagnostics Center.
        </p>

        {errorMsg && <ValidationBanner severity="error">{errorMsg}</ValidationBanner>}
      </div>
    </Modal>
  );
}

export default LegalTermsModal;
