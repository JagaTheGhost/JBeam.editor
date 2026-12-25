import termsContent from '../../../../docs/legal/TERMS_OF_USE.md?raw';
import privacyContent from '../../../../docs/legal/PRIVACY_POLICY.md?raw';
import noticesContent from '../../../../THIRD_PARTY_NOTICES.md?raw';
import licenseContent from '../../../../LICENSE?raw';
import legalVersions from '../../../shared/legalVersions.json';

export const BETA_STATUS_LABEL = 'JBeam.editor Beta — Early Development';

export const BETA_DISCLOSURE_TEXT =
  'JBeam.editor is currently in early development and is distributed as beta software. ' +
  'Features, interfaces, and functionality may change between releases. You may encounter ' +
  'bugs, incomplete features, unexpected behavior, or compatibility issues. Keep independent ' +
  'backups of your projects and important files, and do not rely on beta software as the sole ' +
  'copy of important work.';

export const LEGAL_DOCUMENTS = {
  terms: {
    id: 'terms',
    title: 'Terms of Use',
    docType: 'Legal Agreement',
    version: legalVersions.termsVersion,
    content: termsContent
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy',
    docType: 'Privacy Notice',
    version: legalVersions.privacyVersion,
    content: privacyContent
  },
  notices: {
    id: 'notices',
    title: 'Third-Party Notices',
    docType: 'Attribution & Licenses',
    version: 'Bundled',
    content: noticesContent
  },
  license: {
    id: 'license',
    title: 'MIT License',
    docType: 'Software License',
    version: 'MIT',
    content: licenseContent
  }
};

export const LEGAL_DOCUMENT_ORDER = ['terms', 'privacy', 'notices', 'license'];

export function getLegalDocument(docId) {
  return LEGAL_DOCUMENTS[docId] || null;
}
