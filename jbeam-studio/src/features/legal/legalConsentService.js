/**
 * Renderer boundary for versioned legal acceptance.
 * Authoritative persistence runs in Electron main process via window.jbeamAPI.legal.
 * Falls back to localStorage only when running in standalone browser mode.
 */

import legalVersions from '../../../shared/legalVersions.json';

export const LEGAL_STORAGE_KEY = 'jbeam_legal_consent_v1';
export const FALLBACK_SCHEMA_VERSION = legalVersions.schemaVersion;
export const FALLBACK_TERMS_VERSION = legalVersions.termsVersion;
export const FALLBACK_PRIVACY_VERSION = legalVersions.privacyVersion;

function validateFallbackRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (raw.schemaVersion !== FALLBACK_SCHEMA_VERSION) return false;
  if (raw.termsVersion !== FALLBACK_TERMS_VERSION) return false;
  if (raw.privacyVersion !== FALLBACK_PRIVACY_VERSION) return false;
  if (typeof raw.acceptedAt !== 'string' || Number.isNaN(Date.parse(raw.acceptedAt))) return false;
  return true;
}

export async function getLegalConsentStatus(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  if (api?.legal?.getStatus) {
    try {
      const res = await api.legal.getStatus();
      if (!res || typeof res !== 'object') {
        return { ok: false, requiresAcceptance: true, requiresTerms: true, requiresPrivacy: true };
      }
      return {
        ...res,
        requiresAcceptance: res.requiresAcceptance !== false
      };
    } catch {
      return { ok: false, requiresAcceptance: true, requiresTerms: true, requiresPrivacy: true };
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LEGAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (validateFallbackRecord(parsed)) {
          return {
            ok: true,
            requiresAcceptance: false,
            requiresTerms: false,
            requiresPrivacy: false,
            currentTermsVersion: FALLBACK_TERMS_VERSION,
            currentPrivacyVersion: FALLBACK_PRIVACY_VERSION,
            record: parsed
          };
        }
      }
    }
  } catch {
    // Fail safely -> require acceptance
  }

  return {
    ok: true,
    requiresAcceptance: true,
    requiresTerms: true,
    requiresPrivacy: true,
    currentTermsVersion: FALLBACK_TERMS_VERSION,
    currentPrivacyVersion: FALLBACK_PRIVACY_VERSION,
    record: null
  };
}

export async function acceptLegalTerms(
  { termsAccepted, privacyAccepted, requiresTerms = true, requiresPrivacy = true },
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  if (requiresTerms && termsAccepted !== true) {
    return {
      ok: false,
      error: 'Terms of Use acceptance is required.'
    };
  }
  if (requiresPrivacy && privacyAccepted !== true) {
    return {
      ok: false,
      error: 'Privacy Policy acknowledgement is required.'
    };
  }

  if (api?.legal?.accept) {
    try {
      const res = await api.legal.accept({
        termsAccepted: Boolean(termsAccepted || !requiresTerms),
        privacyAccepted: Boolean(privacyAccepted || !requiresPrivacy)
      });
      if (!res?.ok) {
        return {
          ok: false,
          error: res?.error || 'Unable to save legal acceptance record.'
        };
      }
      return res;
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Unable to save legal acceptance record.'
      };
    }
  }

  try {
    const record = {
      schemaVersion: FALLBACK_SCHEMA_VERSION,
      termsVersion: FALLBACK_TERMS_VERSION,
      privacyVersion: FALLBACK_PRIVACY_VERSION,
      acceptedAt: new Date().toISOString(),
      appVersion: 'web'
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEGAL_STORAGE_KEY, JSON.stringify(record));
    }
    return { ok: true, record };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to save legal acceptance record.' };
  }
}

export async function exitApplication(
  api = typeof window !== 'undefined' ? window.jbeamAPI : null
) {
  if (api?.legal?.exitApp) {
    return api.legal.exitApp();
  }
  if (typeof window !== 'undefined' && typeof window.close === 'function') {
    window.close();
  }
  return { ok: true };
}
