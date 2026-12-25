import React from 'react';
import { Modal, Button, ValidationBanner } from '../../components/ui/index.js';
import './feedbackCenter.css';

export function PrivacyPolicyModal({ isOpen, onClose }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Feedback & Diagnostics Privacy Policy"
      size="lg"
      footer={
        <Button variant="primary" size="md" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="fb-policy-body">
        <ValidationBanner severity="info">
          JBeam.editor never uploads diagnostics, crash dumps, or feedback in the background.
          Reports are only sent to GitHub when you explicitly confirm submission in the Review step.
        </ValidationBanner>

        <section className="fb-policy-section">
          <h4>1. Information Stored Locally on Your Device</h4>
          <ul>
            <li>Redacted application diagnostic logs (JSONL, rotated locally).</li>
            <li>Crash and hang incident metadata (timestamps, termination reason, duration).</li>
            <li>Local native crash dumps (stored only on your device; never uploaded).</li>
            <li>Unsent feedback drafts and your local submission history.</li>
            <li>Application version and distribution channel (Microsoft Store, GitHub, or Dev).</li>
          </ul>
        </section>

        <section className="fb-policy-section">
          <h4>2. Information Submitted to GitHub (When You Submit a Report)</h4>
          <ul>
            <li>Report category, title, and description.</li>
            <li>Optional reproduction steps, expected behavior, and actual behavior.</li>
            <li>Application version and distribution channel.</li>
            <li>
              Sanitized diagnostic log excerpts and runtime environment metadata,{' '}
              <strong>only when you explicitly opt in</strong> for that submission.
            </li>
          </ul>
          <p className="fb-hint">
            Submissions are routed through the JBeam.editor feedback backend to create or comment on
            issues in the public <code>JagaTheGhost/JBeam.editor</code> GitHub repository. Hosting
            and GitHub infrastructure necessarily process standard network transport metadata.
          </p>
        </section>

        <section className="fb-policy-section">
          <h4>3. Information Never Collected or Uploaded</h4>
          <ul>
            <li>
              Your <code>.jbeam</code> files, <code>.dae</code> 3D models, or vehicle mods.
            </li>
            <li>
              <code>.zip</code> archives or project directories.
            </li>
            <li>
              Raw native crash dumps (<code>.dmp</code> files).
            </li>
            <li>GitHub credentials, personal tokens, or passwords.</li>
          </ul>
        </section>

        <section className="fb-policy-section">
          <h4>4. Your Controls & Retention</h4>
          <p className="fb-hint">
            You can inspect, filter, or exclude diagnostic entries before every submission, change
            retention limits, or clear local logs, crash dumps, and saved reports at any time in{' '}
            <strong>Settings → Privacy & Diagnostics</strong>.
          </p>
        </section>
      </div>
    </Modal>
  );
}

export default PrivacyPolicyModal;
