import React from 'react';
import { WarningIcon, ErrorIcon, CheckIcon, FileIcon, GameIcon } from './Icons.jsx';

export function StatusBar({
  activeFile,
  problems = [],
  partCount = 0,
  nodeCount = 0,
  beamCount = 0,
  triangleCount = 0,
  quadCount = 0,
  cursorPos = { line: 1, column: 1 },
  bottomPanelOpen,
  onToggleBottomPanel,
  simStatus = 'disconnected',
  onToggleSimConnection = null,
  onReloadVehicleInSim = null
}) {
  const errorCount = problems.filter((p) => p.severity === 'error').length;
  const warningCount = problems.filter((p) => p.severity === 'warning').length;
  const infoCount = problems.filter((p) => p.severity === 'info').length;

  return (
    <footer className="status-bar">
      <div className="status-section left">
        <button
          type="button"
          className={`status-btn problem-btn ${errorCount > 0 ? 'has-errors' : ''}`}
          onClick={onToggleBottomPanel}
          title="Toggle Problems / Validation Panel"
          aria-label={`Toggle Problems Panel (${errorCount} Errors, ${warningCount} Warnings)`}
          aria-pressed={bottomPanelOpen}
        >
          {errorCount > 0 ? (
            <ErrorIcon size={14} className="stat-icon error" />
          ) : warningCount > 0 ? (
            <WarningIcon size={14} className="stat-icon warning" />
          ) : (
            <CheckIcon size={14} className="stat-icon check" />
          )}
          <span>
            {errorCount} Errors, {warningCount} Warnings
            {infoCount > 0 ? `, ${infoCount} Notices` : ''}
          </span>
        </button>

        {activeFile && (
          <span className="status-item file-item">
            <FileIcon size={13} className="file-icon" />
            <span>
              {activeFile.title} {activeFile.isDirty ? '(Modified)' : ''}
            </span>
          </span>
        )}
      </div>

      <div className="status-section right">
        <span className="status-item stat-item" title="Active Parts in Viewport">
          Parts: <b>{partCount}</b>
        </span>
        <span className="status-item stat-item" title="Parsed Nodes">
          Nodes: <b>{nodeCount}</b>
        </span>
        <span className="status-item stat-item" title="Parsed Beams">
          Beams: <b>{beamCount}</b>
        </span>
        <span className="status-item stat-item" title="Parsed Triangles">
          Triangles: <b>{triangleCount}</b>
        </span>
        {quadCount > 0 && (
          <span className="status-item stat-item" title="Parsed Quads">
            Quads: <b>{quadCount}</b>
          </span>
        )}
        <span className="status-item cursor-item">
          Ln {cursorPos.line}, Col {cursorPos.column}
        </span>
        <span className="status-item enc-item">UTF-8</span>
        <span className="status-item lang-item">JBeam</span>
        <button
          type="button"
          className={`status-item status-sim-btn ${simStatus}`}
          onClick={onToggleSimConnection}
          title={`BeamNG Live Socket: ${simStatus === 'connected' ? 'Connected' : simStatus === 'connecting' ? 'Connecting to port 7000...' : 'Disconnected. Click to connect'}`}
          aria-label={`BeamNG Live Socket: ${simStatus}`}
        >
          <span className={`sim-dot ${simStatus}`} aria-hidden="true" />
          <GameIcon size={12} />
          <span>BeamNG: {simStatus}</span>
        </button>
        <button
          type="button"
          className="status-item status-sponsor-btn"
          onClick={() => {
            const url = 'https://github.com/sponsors/JagaTheGhost';
            if (window.jbeamAPI?.openExternalUrl) {
              window.jbeamAPI.openExternalUrl(url);
            } else {
              window.open(url, '_blank', 'noopener,noreferrer');
            }
          }}
          title="Sponsor JBeam.editor on GitHub"
          aria-label="Sponsor JBeam.editor on GitHub"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        </button>
      </div>
    </footer>
  );
}

export default StatusBar;
