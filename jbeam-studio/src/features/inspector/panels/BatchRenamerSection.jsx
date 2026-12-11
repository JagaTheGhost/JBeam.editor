import React from 'react';
import NumberStepper from '../../../components/NumberStepper.jsx';
import { TagIcon } from '../../../components/Icons.jsx';
import { formatBatchNodeName } from '../../jbeam/batchRenamer.js';

export function BatchRenamerSection({
  batchRenamePattern,
  batchRenameIndex,
  onUpdateBatchRenamePattern,
  onUpdateBatchRenameIndex,
  onResetBatchRenameIndex,
  onToggleBatchRename
}) {
  return (
    <div className="inspector-section">
      <div
        className="inspector-section-title"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <TagIcon size={13} />
          Batch Node Renamer
        </span>
        {onToggleBatchRename && (
          <button
            onClick={onToggleBatchRename}
            className="batch-start-toggle-btn active"
            title="Stop sequential batch node renaming (R or Esc)"
          >
            Done
          </button>
        )}
      </div>
      <div className="prop-row">
        <span className="prop-label">Pattern</span>
        <input
          type="text"
          className="inspector-mini-input"
          value={batchRenamePattern}
          onChange={(e) => onUpdateBatchRenamePattern && onUpdateBatchRenamePattern(e.target.value)}
          placeholder="#fl"
          title="Naming pattern with '#' placeholder (e.g. #fl -> 1fl, 2fl)"
        />
      </div>
      <div className="prop-row">
        <span className="prop-label">Node Index</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <NumberStepper
            min={1}
            value={batchRenameIndex}
            onChange={(val) => onUpdateBatchRenameIndex && onUpdateBatchRenameIndex(val)}
            width={64}
            title="Next sequential index number"
          />
          {onResetBatchRenameIndex && (
            <button
              onClick={onResetBatchRenameIndex}
              className="inspector-mini-btn"
              title="Reset index to 1"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <div className="prop-row">
        <span className="prop-label">Next ID</span>
        <span
          className="prop-value"
          style={{ fontFamily: 'monospace', fontWeight: 600, color: '#fff' }}
        >
          {formatBatchNodeName(batchRenamePattern, batchRenameIndex)}
        </span>
      </div>
      <div className="batch-renamer-active-hint">
        Click any node in 3D viewport to rename sequentially.
      </div>
    </div>
  );
}
