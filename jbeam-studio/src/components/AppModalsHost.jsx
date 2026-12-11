import React from 'react';
import NewVehicleModal from '../features/templates/NewVehicleModal.jsx';
import { BlueprintOverlayModal } from '../features/viewport/BlueprintOverlayModal.jsx';
import { ObjConverterModal } from '../features/jbeam/ObjConverterModal.jsx';
import { SystemPlacerModal } from '../features/templates/SystemPlacerModal.jsx';
import SettingsModal from './SettingsModal.jsx';
import BetaCautionModal from './BetaCautionModal.jsx';
import { CloseIcon } from './Icons.jsx';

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
  appSettings,
  handleUpdateAppSettings,
  setShowBetaCaution,
  showBetaCaution,
  handleAcknowledgeCaution,
  unsavedAssemblyModal,
  setUnsavedAssemblyModal,
  handleDiscardAssemblyClose,
  handleConfirmSaveAssemblyClose,
  unsavedModalTab,
  handleCancelClose,
  handleDiscardAndClose,
  handleConfirmSaveAndClose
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
        onResetBetaNotice={() => {
          localStorage.removeItem('jbeam_beta_caution_suppressed_version');
          setShowBetaCaution(true);
        }}
      />

      <BetaCautionModal
        isOpen={showBetaCaution}
        version={appVersion}
        onClose={() => setShowBetaCaution(false)}
        onAcknowledge={handleAcknowledgeCaution}
      />

      {unsavedAssemblyModal && (
        <div className="blueprint-modal-backdrop" onClick={() => setUnsavedAssemblyModal(null)}>
          <div className="bng-dialog-card" onClick={(e) => e.stopPropagation()}>
            <div className="bng-dialog-header">
              <span className="bng-dialog-title">Unsaved Config Changes</span>
              <button
                type="button"
                onClick={() => setUnsavedAssemblyModal(null)}
                className="bng-dialog-close-btn"
                title="Cancel (Esc)"
              >
                <CloseIcon size={12} />
              </button>
            </div>
            <div className="bng-dialog-body">
              <p className="bng-dialog-message">
                {unsavedAssemblyModal.dirtyTabs.length === 1 ? (
                  <>
                    Save changes to config{' '}
                    <strong>{unsavedAssemblyModal.dirtyTabs[0].title}</strong> before closing?
                  </>
                ) : (
                  <>
                    Save changes to{' '}
                    <strong>{unsavedAssemblyModal.dirtyTabs.length} unsaved configs</strong> before
                    closing?
                  </>
                )}
              </p>
              <p className="bng-dialog-subtext">
                Your .pc slot and tuning edits will be lost if you close without saving.
              </p>
            </div>
            <div className="bng-dialog-actions">
              <button type="button" className="bng-btn danger" onClick={handleDiscardAssemblyClose}>
                Don't Save
              </button>
              <button
                type="button"
                className="bng-btn secondary"
                onClick={() => setUnsavedAssemblyModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="bng-btn primary"
                onClick={handleConfirmSaveAssemblyClose}
              >
                Save &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {unsavedModalTab && (
        <div className="blueprint-modal-backdrop" onClick={handleCancelClose}>
          <div className="bng-dialog-card" onClick={(e) => e.stopPropagation()}>
            <div className="bng-dialog-header">
              <span className="bng-dialog-title">Unsaved Changes</span>
              <button
                type="button"
                onClick={handleCancelClose}
                className="bng-dialog-close-btn"
                title="Cancel (Esc)"
              >
                <CloseIcon size={12} />
              </button>
            </div>
            <div className="bng-dialog-body">
              <p className="bng-dialog-message">
                Do you want to save the changes you made to <strong>{unsavedModalTab.title}</strong>
                ?
              </p>
              <p className="bng-dialog-subtext">
                Your changes will be lost if you close this file without saving.
              </p>
            </div>
            <div className="bng-dialog-actions">
              <button type="button" className="bng-btn danger" onClick={handleDiscardAndClose}>
                Don't Save
              </button>
              <button type="button" className="bng-btn secondary" onClick={handleCancelClose}>
                Cancel
              </button>
              <button type="button" className="bng-btn primary" onClick={handleConfirmSaveAndClose}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
