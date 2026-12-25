import React from 'react';
import NewVehicleModal from '../features/templates/NewVehicleModal.jsx';
import { BlueprintOverlayModal } from '../features/viewport/BlueprintOverlayModal.jsx';
import { ObjConverterModal } from '../features/jbeam/ObjConverterModal.jsx';
import { SystemPlacerModal } from '../features/templates/SystemPlacerModal.jsx';
import SettingsModal from './SettingsModal.jsx';
import FeedbackCenterModal from '../features/feedback/FeedbackCenterModal.jsx';
import PrivacyPolicyModal from '../features/feedback/PrivacyPolicyModal.jsx';
import LegalTermsModal from '../features/legal/LegalTermsModal.jsx';
import LegalDocumentModal from '../features/legal/LegalDocumentModal.jsx';
import AboutModal from '../features/legal/AboutModal.jsx';
import { ConfirmDialog } from './ui/index.js';

/**
 * Renders all application-level modals and confirmation dialogs.
 */
export default function AppModalsHost({
  appVersion,
  workspacePath,
  activeViewportParts,
  selectedNodeId,
  multiSelectedNodes,
  isNewVehicleModalOpen,
  setIsNewVehicleModalOpen,
  handleVehicleProjectCreated,
  blueprintModalOpen,
  setBlueprintModalOpen,
  blueprintConfig,
  setBlueprintConfig,
  objModalOpen,
  setObjModalOpen,
  openContentAsTab,
  systemPlacerModalOpen,
  setSystemPlacerModalOpen,
  handleInsertPlacerSections,
  isSettingsOpen,
  setIsSettingsOpen,
  isFeedbackOpen,
  setIsFeedbackOpen,
  isPrivacyPolicyOpen,
  setIsPrivacyPolicyOpen,
  legalChecked = true,
  legalStatus,
  onAcceptLegalTerms,
  onExitWithoutAccepting,
  activeLegalDoc,
  setActiveLegalDoc,
  isAboutOpen,
  setIsAboutOpen,
  feedbackInitialIncident = null,
  appSettings,
  handleUpdateAppSettings,
  unsavedAssemblyModal,
  setUnsavedAssemblyModal,
  handleDiscardAssemblyClose,
  handleConfirmSaveAssemblyClose,
  unsavedModalTab,
  handleCancelClose,
  handleDiscardAndClose,
  handleConfirmSaveAndClose,
  pendingAppCloseDirtyTabs,
  handleCancelAppClose,
  handleDiscardAppClose,
  handleConfirmSaveAppClose
}) {
  const firstActivePart = activeViewportParts
    ? Object.values(activeViewportParts).filter((p) => p && typeof p === 'object')[0]
    : null;

  const firstNamedPartEntry = activeViewportParts
    ? Object.entries(activeViewportParts)
        .filter(([k, p]) => k !== '__meta' && p && typeof p === 'object')
        .map(([, p]) => p)[0]
    : null;

  const firstActivePartName =
    Object.keys(activeViewportParts || {}).filter((k) => k !== '__meta')[0] || 'main';

  return (
    <>
      <NewVehicleModal
        isOpen={isNewVehicleModalOpen}
        onClose={() => setIsNewVehicleModalOpen(false)}
        currentWorkspacePath={workspacePath}
        onVehicleCreated={handleVehicleProjectCreated}
      />

      <BlueprintOverlayModal
        isOpen={blueprintModalOpen}
        onClose={() => setBlueprintModalOpen(false)}
        blueprintConfig={blueprintConfig}
        onChangeBlueprintConfig={setBlueprintConfig}
      />

      <ObjConverterModal
        isOpen={objModalOpen}
        onClose={() => setObjModalOpen(false)}
        activePartData={firstActivePart}
        onImportJBeamText={(importedText, pName) =>
          openContentAsTab(
            `${pName || 'imported'}.jbeam`,
            `${pName || 'imported'}.jbeam`,
            importedText
          )
        }
      />

      <SystemPlacerModal
        isOpen={systemPlacerModalOpen}
        onClose={() => setSystemPlacerModalOpen(false)}
        activePartName={firstActivePartName}
        activePartData={firstNamedPartEntry}
        selectedNodeId={selectedNodeId}
        multiSelectedNodes={multiSelectedNodes}
        onInsertSectionRows={handleInsertPlacerSections}
      />

      <SettingsModal
        variant="modal"
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={appSettings}
        onUpdateSettings={handleUpdateAppSettings}
        onOpenPrivacyPolicy={() => setIsPrivacyPolicyOpen(true)}
        onOpenLegalDoc={(docId) => setActiveLegalDoc?.(docId)}
        onOpenAbout={() => setIsAboutOpen?.(true)}
        legalStatus={legalStatus}
      />

      <LegalTermsModal
        isOpen={Boolean(legalStatus?.requiresAcceptance)}
        termsVersion={legalStatus?.currentTermsVersion || '1.0'}
        privacyVersion={legalStatus?.currentPrivacyVersion || '1.0'}
        requiresTerms={Boolean(legalStatus?.requiresTerms)}
        requiresPrivacy={Boolean(legalStatus?.requiresPrivacy)}
        onOpenDocument={(docId) => setActiveLegalDoc?.(docId)}
        onAccept={onAcceptLegalTerms}
        onExit={onExitWithoutAccepting}
      />

      <FeedbackCenterModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        feedbackApiUrl={appSettings?.feedbackApiUrl || ''}
        defaultAttachDiagnostics={Boolean(appSettings?.defaultAttachDiagnostics)}
        initialIncident={feedbackInitialIncident}
        onOpenPrivacyPolicy={() => setIsPrivacyPolicyOpen(true)}
      />

      <PrivacyPolicyModal
        isOpen={Boolean(isPrivacyPolicyOpen)}
        onClose={() => setIsPrivacyPolicyOpen?.(false)}
      />

      <AboutModal
        isOpen={Boolean(isAboutOpen)}
        onClose={() => setIsAboutOpen?.(false)}
        appVersion={legalStatus?.appVersion || appVersion}
        onOpenDocument={(docId) => setActiveLegalDoc?.(docId)}
      />

      <LegalDocumentModal
        docId={activeLegalDoc}
        isOpen={Boolean(activeLegalDoc)}
        onClose={() => setActiveLegalDoc?.(null)}
        onSelectDoc={(docId) => setActiveLegalDoc?.(docId)}
      />

      <ConfirmDialog
        isOpen={Boolean(unsavedAssemblyModal)}
        onCancel={() => setUnsavedAssemblyModal(null)}
        onDiscard={handleDiscardAssemblyClose}
        onConfirm={handleConfirmSaveAssemblyClose}
        title="Unsaved Config Changes"
        confirmLabel="Save & Close"
        message={
          unsavedAssemblyModal &&
          (unsavedAssemblyModal.dirtyTabs.length === 1 ? (
            <>
              Save changes to config <strong>{unsavedAssemblyModal.dirtyTabs[0].title}</strong>{' '}
              before closing?
            </>
          ) : (
            <>
              Save changes to{' '}
              <strong>{unsavedAssemblyModal.dirtyTabs.length} unsaved configs</strong> before
              closing?
            </>
          ))
        }
        subtext="Your .pc slot and tuning edits will be lost if you close without saving."
      />

      <ConfirmDialog
        isOpen={Boolean(unsavedModalTab)}
        onCancel={handleCancelClose}
        onDiscard={handleDiscardAndClose}
        onConfirm={handleConfirmSaveAndClose}
        title="Unsaved Changes"
        confirmLabel="Save"
        message={
          unsavedModalTab && (
            <>
              Do you want to save the changes you made to <strong>{unsavedModalTab.title}</strong>?
            </>
          )
        }
        subtext="Your changes will be lost if you close this file without saving."
      />

      <ConfirmDialog
        isOpen={Boolean(pendingAppCloseDirtyTabs?.length)}
        onCancel={handleCancelAppClose}
        onDiscard={handleDiscardAppClose}
        onConfirm={handleConfirmSaveAppClose}
        title="Unsaved Changes"
        confirmLabel="Save & Close"
        message={
          pendingAppCloseDirtyTabs?.length === 1 ? (
            <>
              Do you want to save the changes you made to{' '}
              <strong>{pendingAppCloseDirtyTabs[0].title}</strong> before closing?
            </>
          ) : pendingAppCloseDirtyTabs?.length > 1 ? (
            <>
              You have <strong>{pendingAppCloseDirtyTabs.length} unsaved files</strong> (
              {pendingAppCloseDirtyTabs.map((t) => t.title).join(', ')}). Save changes before
              closing?
            </>
          ) : null
        }
        subtext="Your changes will be lost if you close without saving."
      />
    </>
  );
}
