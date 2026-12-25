/**
 * JBeam.editor - Versioned Legal Acceptance Store (Main Process)
 * Stores minimal versioned acceptance records under app.getPath('userData')/legal-consent.json.
 * Kept strictly separate from optional diagnostics consent and BetaCaution suppression.
 */
const fs = require('fs');
const path = require('path');
const legalVersions = require('../../shared/legalVersions.json');

const LEGAL_SCHEMA_VERSION = legalVersions.schemaVersion;
const CURRENT_TERMS_VERSION = legalVersions.termsVersion;
const CURRENT_PRIVACY_VERSION = legalVersions.privacyVersion;

class LegalConsentStore {
  constructor(options = {}) {
    this.storeDir = options.storeDir || null;
    this.appVersion = options.appVersion || '0.6.0';
    this.schemaVersion = options.schemaVersion || LEGAL_SCHEMA_VERSION;
    this.currentTermsVersion = options.currentTermsVersion || CURRENT_TERMS_VERSION;
    this.currentPrivacyVersion = options.currentPrivacyVersion || CURRENT_PRIVACY_VERSION;
  }

  init({ storeDir, appVersion, currentTermsVersion, currentPrivacyVersion } = {}) {
    if (storeDir) this.storeDir = storeDir;
    if (appVersion) this.appVersion = String(appVersion);
    if (currentTermsVersion) this.currentTermsVersion = String(currentTermsVersion);
    if (currentPrivacyVersion) this.currentPrivacyVersion = String(currentPrivacyVersion);
  }

  _getFilePath() {
    return this.storeDir ? path.join(this.storeDir, 'legal-consent.json') : null;
  }

  validateRecord(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return { valid: false, reason: 'missing-or-malformed' };
    }
    if (record.schemaVersion !== this.schemaVersion) {
      return { valid: false, reason: 'schema-mismatch' };
    }
    if (typeof record.acceptedAt !== 'string' || Number.isNaN(Date.parse(record.acceptedAt))) {
      return { valid: false, reason: 'invalid-timestamp' };
    }
    if (typeof record.appVersion !== 'string' || !record.appVersion.trim()) {
      return { valid: false, reason: 'invalid-app-version' };
    }

    const termsMatch = record.termsVersion === this.currentTermsVersion;
    const privacyMatch = record.privacyVersion === this.currentPrivacyVersion;

    if (!termsMatch || !privacyMatch) {
      return {
        valid: false,
        reason: 'version-mismatch',
        requiresTerms: !termsMatch,
        requiresPrivacy: !privacyMatch
      };
    }

    return {
      valid: true,
      requiresTerms: false,
      requiresPrivacy: false
    };
  }

  readRecord() {
    const filePath = this._getFilePath();
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  getStatus() {
    const record = this.readRecord();
    const check = this.validateRecord(record);

    if (!check.valid) {
      return {
        ok: true,
        requiresAcceptance: true,
        requiresTerms: check.requiresTerms !== undefined ? check.requiresTerms : true,
        requiresPrivacy: check.requiresPrivacy !== undefined ? check.requiresPrivacy : true,
        reason: check.reason,
        currentTermsVersion: this.currentTermsVersion,
        currentPrivacyVersion: this.currentPrivacyVersion,
        schemaVersion: this.schemaVersion,
        appVersion: this.appVersion,
        record: record && typeof record === 'object' ? record : null
      };
    }

    return {
      ok: true,
      requiresAcceptance: false,
      requiresTerms: false,
      requiresPrivacy: false,
      reason: 'valid',
      currentTermsVersion: this.currentTermsVersion,
      currentPrivacyVersion: this.currentPrivacyVersion,
      schemaVersion: this.schemaVersion,
      appVersion: this.appVersion,
      record
    };
  }

  accept({ termsAccepted, privacyAccepted } = {}) {
    const status = this.getStatus();
    const needTerms = status.requiresTerms !== false;
    const needPrivacy = status.requiresPrivacy !== false;

    if (needTerms && termsAccepted !== true) {
      return {
        ok: false,
        error: 'Terms of Use acceptance is required.'
      };
    }
    if (needPrivacy && privacyAccepted !== true) {
      return {
        ok: false,
        error: 'Privacy Policy acknowledgement is required.'
      };
    }

    const filePath = this._getFilePath();
    if (!filePath) {
      return { ok: false, error: 'Legal consent store path is not configured.' };
    }

    const nextRecord = {
      schemaVersion: this.schemaVersion,
      termsVersion: this.currentTermsVersion,
      privacyVersion: this.currentPrivacyVersion,
      acceptedAt: new Date().toISOString(),
      appVersion: this.appVersion
    };

    try {
      fs.mkdirSync(this.storeDir, { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(nextRecord, null, 2), 'utf8');
      return { ok: true, record: nextRecord };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Failed to persist legal acceptance record.'
      };
    }
  }
}

const sharedLegalConsentStore = new LegalConsentStore();

module.exports = {
  LegalConsentStore,
  sharedLegalConsentStore,
  LEGAL_SCHEMA_VERSION,
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION
};
