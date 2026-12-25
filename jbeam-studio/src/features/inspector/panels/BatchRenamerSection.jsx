import React from 'react';
import { TagIcon } from '../../../components/Icons.jsx';
import { Button, Input, NumberInput } from '../../../components/ui/index.js';
import { formatBatchNodeName } from '../../jbeam/batchRenamer.js';

export function BatchRenamerSection({
  batchRenamePattern,
  batchRenameIndex,
  onUpdateBatchRenamePattern,
  onUpdateBatchRenameIndex,
  onResetBatchRenameIndex,
  onToggleBatchRename,
  readOnly = false
}) {
  return (
    <div className="inspector-section">
      <div className="inspector-section-title inspector-section-title--row">
        <span className="inspector-section-title-group">
          <TagIcon size={13} />
          <span>Batch Node Renamer</span>
        </span>
        {onToggleBatchRename && (
          <Button
            variant="primary"
            size="sm"
            disabled={readOnly}
            onClick={() => !readOnly && onToggleBatchRename()}
            title="Stop sequential batch node renaming (R or Esc)"
          >
            Done
          </Button>
        )}
      </div>
      <div className="prop-row">
        <label htmlFor="batch-rename-pattern" className="prop-label">
          Pattern
        </label>
        <div style={{ width: 96 }}>
          <Input
            id="batch-rename-pattern"
            type="text"
            size="sm"
            mono
            value={batchRenamePattern}
            disabled={readOnly}
            onChange={(e) =>
              !readOnly && onUpdateBatchRenamePattern && onUpdateBatchRenamePattern(e.target.value)
            }
            placeholder="#fl"
            title="Naming pattern with '#' placeholder (e.g. #fl -> 1fl, 2fl)"
          />
        </div>
      </div>
      <div className="prop-row">
        <span className="prop-label">Node Index</span>
        <div className="inspector-inline-row">
          <NumberInput
            min={1}
            value={batchRenameIndex}
            disabled={readOnly}
            onChange={(val) =>
              !readOnly && onUpdateBatchRenameIndex && onUpdateBatchRenameIndex(val)
            }
            width={64}
            title="Next sequential index number"
          />
          {onResetBatchRenameIndex && (
            <Button
              variant="secondary"
              size="sm"
              disabled={readOnly}
              onClick={() => !readOnly && onResetBatchRenameIndex()}
              title="Reset index to 1"
            >
              Reset
            </Button>
          )}
        </div>
      </div>
      <div className="prop-row">
        <span className="prop-label">Next ID</span>
        <span className="prop-value inspector-val-strong">
          {formatBatchNodeName(batchRenamePattern, batchRenameIndex)}
        </span>
      </div>
      <div className="batch-renamer-active-hint">
        Click any node in 3D viewport to rename sequentially.
      </div>
    </div>
  );
}
