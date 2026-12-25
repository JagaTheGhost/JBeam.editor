import React from 'react';
import { Modal, Button } from '../../components/ui/index.js';
import { BETA_STATUS_LABEL, BETA_DISCLOSURE_TEXT } from './legalDocuments.js';
import './legalModals.css';

export function AboutModal({ isOpen, onClose, appVersion = '0.6.0', onOpenDocument }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="legal-brand-row">
          <span className="legal-brand-name">
            JBeam<span className="legal-brand-ext">.editor</span>
          </span>
          <span className="legal-doc-version-pill">v{appVersion}</span>
          <span className="legal-beta-pill">{BETA_STATUS_LABEL}</span>
        </div>
      }
      size="md"
      className="legal-modal-shell"
      footer={
        <Button variant="primary" size="md" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="legal-about-grid">
        <div className="legal-about-meta">
          <span className="legal-about-key">Version</span>
          <span>{appVersion}</span>
          <span className="legal-about-key">Copyright</span>
          <span>Copyright (c) 2026 Jagadeeswaran A (JagaTheGhost)</span>
          <span className="legal-about-key">License</span>
          <span>MIT License</span>
          <span className="legal-about-key">Contact</span>
          <span>
            <a href="mailto:jbeameditor.contact@gmail.com">jbeameditor.contact@gmail.com</a>
          </span>
        </div>

        <div className="legal-beta-card">
          <span className="legal-beta-card-title">Early Development Notice</span>
          {BETA_DISCLOSURE_TEXT}
        </div>

        <div className="legal-doc-links-row">
          <Button variant="secondary" size="sm" onClick={() => onOpenDocument?.('terms')}>
            Terms of Use
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenDocument?.('privacy')}>
            Privacy Policy
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenDocument?.('notices')}>
            Third-Party Notices
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenDocument?.('license')}>
            MIT License
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default AboutModal;
