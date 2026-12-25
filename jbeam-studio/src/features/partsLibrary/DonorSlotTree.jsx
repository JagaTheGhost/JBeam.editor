import React, { useMemo, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '../../components/Icons.jsx';
import { Button } from '../../components/ui';
import { buildDonorSlotTree, donorSlotMatchesSearch } from './donorSlotTreeUtils.js';

function DonorSlotRow({
  slotRow,
  depth = 0,
  isConfigOnly,
  selectedPartId,
  inSelectedSubtree = false,
  onSelectPart,
  onChangeInteractiveSlot,
  searchLower,
  expandSignal
}) {
  const [expanded, setExpanded] = useState(true);
  const [lastSignal, setLastSignal] = useState(expandSignal);

  if (expandSignal !== lastSignal) {
    setLastSignal(expandSignal);
    if (expandSignal?.mode === 'expand') setExpanded(true);
    else if (expandSignal?.mode === 'collapse') setExpanded(false);
  }

  if (searchLower && !donorSlotMatchesSearch(slotRow, searchLower)) {
    return null;
  }

  const childSlots = slotRow.childNode?.slots || [];
  const hasChildren = childSlots.length > 0;
  const isSelected = Boolean(
    selectedPartId && slotRow.chosenPart?.id && selectedPartId === slotRow.chosenPart.id
  );
  const subtreeActive = isSelected || inSelectedSubtree;

  const displayPartName = slotRow.isEmpty ? 'Empty' : slotRow.chosenPart?.name || slotRow.chosenKey;

  const isForceExpanded = Boolean(searchLower);
  const showChildren = hasChildren && (isForceExpanded || expanded);

  return (
    <>
      <div
        role="treeitem"
        aria-expanded={hasChildren ? showChildren : undefined}
        aria-selected={isSelected}
        tabIndex={0}
        className={`pl-bng-row ${isSelected ? 'is-selected' : ''} ${!isSelected && inSelectedSubtree ? 'is-in-subtree' : ''} ${slotRow.isEmpty ? 'is-empty' : ''}`}
        style={{ paddingLeft: `${depth * 18 + 10}px` }}
        onClick={() => {
          if (slotRow.chosenPart) onSelectPart?.(slotRow.chosenPart);
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && slotRow.chosenPart) {
            e.preventDefault();
            onSelectPart?.(slotRow.chosenPart);
          } else if (e.key === 'ArrowRight' && hasChildren && !expanded) {
            e.preventDefault();
            setExpanded(true);
          } else if (e.key === 'ArrowLeft' && hasChildren && expanded) {
            e.preventDefault();
            setExpanded(false);
          }
        }}
      >
        <div className="pl-bng-slot-col">
          {depth > 0 && (
            <div className="pl-bng-guides" aria-hidden="true">
              {Array.from({ length: depth }).map((_, idx) => (
                <span
                  key={idx}
                  className={`pl-bng-guide-line ${subtreeActive && idx === depth - 1 ? 'is-active' : ''}`}
                  style={{ left: `${idx * 18 + 18}px` }}
                />
              ))}
            </div>
          )}
          {hasChildren ? (
            <button
              type="button"
              className="pl-bng-chevron"
              aria-label={showChildren ? 'Collapse slot' : 'Expand slot'}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((v) => !v);
              }}
            >
              {showChildren ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
            </button>
          ) : (
            <span className="pl-bng-chevron-spacer" aria-hidden="true" />
          )}
          <span
            className="pl-bng-slot-label"
            title={`${slotRow.description} (${slotRow.slotName})`}
          >
            {slotRow.description}
          </span>
        </div>

        <div
          className="pl-bng-part-col"
          onClick={(e) => (isConfigOnly ? null : e.stopPropagation())}
        >
          {isConfigOnly ? (
            <div
              className={`pl-bng-part-pill ${slotRow.isEmpty ? 'is-empty' : ''}`}
              title={slotRow.chosenKey || 'Empty'}
            >
              <span className="pl-bng-part-arrow">›</span>
              <span className="pl-bng-part-name">{displayPartName}</span>
            </div>
          ) : (
            <div className="pl-bng-select-wrap">
              <select
                className={`pl-bng-select ${slotRow.isEmpty ? 'is-empty' : ''}`}
                value={slotRow.chosenKey}
                aria-label={`Select part for ${slotRow.description}`}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  onChangeInteractiveSlot?.(slotRow.slotName, nextKey);
                  if (nextKey) {
                    const matched = slotRow.availableParts.find((p) => p.partKey === nextKey);
                    if (matched) onSelectPart?.(matched);
                  }
                }}
              >
                <option value="">Empty</option>
                {slotRow.availableParts.map((ap) => (
                  <option key={ap.partKey} value={ap.partKey}>
                    {ap.name || ap.partKey}
                  </option>
                ))}
              </select>
              <span
                className="pl-bng-opt-count"
                title={`${slotRow.availableParts.length} compatible parts`}
              >
                {slotRow.availableParts.length}
              </span>
            </div>
          )}
        </div>

        <div className="pl-bng-meta-col">
          {slotRow.chosenPart ? (
            <span>
              {slotRow.chosenPart.stats?.nodes || 0}n / {slotRow.chosenPart.stats?.beams || 0}b
            </span>
          ) : (
            <span className="pl-bng-meta-muted">—</span>
          )}
        </div>
      </div>

      {showChildren &&
        childSlots.map((childSlot) => (
          <DonorSlotRow
            key={`${slotRow.slotName}_${childSlot.slotName}_${depth + 1}`}
            slotRow={childSlot}
            depth={depth + 1}
            isConfigOnly={isConfigOnly}
            selectedPartId={selectedPartId}
            inSelectedSubtree={subtreeActive}
            onSelectPart={onSelectPart}
            onChangeInteractiveSlot={onChangeInteractiveSlot}
            searchLower={searchLower}
            expandSignal={expandSignal}
          />
        ))}
    </>
  );
}

export function DonorSlotTree({
  vehicleId,
  partsList = [],
  selectedConfig = null,
  selectedPartId = null,
  onSelectPart,
  search = ''
}) {
  const isConfigOnly = Boolean(selectedConfig);
  const [interactiveSelections, setInteractiveSelections] = useState({});
  const [expandSignal, setExpandSignal] = useState(null);

  // Reset interactive overrides when switching vehicles
  const [lastVehId, setLastVehId] = useState(vehicleId);
  if (vehicleId !== lastVehId) {
    setLastVehId(vehicleId);
    setInteractiveSelections({});
  }

  const { rootPart, tree, stats } = useMemo(
    () =>
      buildDonorSlotTree({
        partsList,
        vehicleId,
        configPartsMap: selectedConfig?.partsMap || null,
        interactiveSelections,
        isConfigOnly
      }),
    [partsList, vehicleId, selectedConfig, interactiveSelections, isConfigOnly]
  );

  const searchLower = (search || '').trim().toLowerCase();

  if (!tree) {
    return (
      <div className="pl-bng-empty">
        No slot hierarchy found for this vehicle. Try clicking <strong>Refresh Index</strong> to
        rebuild the part slot cache.
      </div>
    );
  }

  return (
    <div className="pl-bng-tree-wrap">
      <div className="pl-bng-tree-toolbar">
        <div className="pl-bng-tree-summary">
          <span className="pl-bng-tree-counts">
            {isConfigOnly
              ? `${selectedConfig.name} • ${stats.equipped} / ${stats.slots} slots equipped`
              : `All Vehicle Slots • ${stats.slots} slots (${partsList.length} parts available)`}
          </span>
        </div>
        <div className="pl-bng-tree-actions">
          {!isConfigOnly && Object.keys(interactiveSelections).length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setInteractiveSelections({})}
              title="Reset slot selections to vehicle defaults"
            >
              Reset Slots
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpandSignal({ mode: 'expand', ts: Date.now() })}
          >
            Expand All
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpandSignal({ mode: 'collapse', ts: Date.now() })}
          >
            Collapse All
          </Button>
        </div>
      </div>

      <div className="pl-bng-tree-head">
        <span>Slot</span>
        <span>{isConfigOnly ? 'Equipped Part' : 'Available Parts'}</span>
        <span className="pl-bng-meta-head">Physics</span>
      </div>

      <div className="pl-bng-tree-body" role="tree" aria-label="Vehicle parts slot tree">
        {(tree.slots || []).map((slotRow) => (
          <DonorSlotRow
            key={`${slotRow.slotName}_0`}
            slotRow={slotRow}
            depth={0}
            isConfigOnly={isConfigOnly}
            selectedPartId={selectedPartId}
            inSelectedSubtree={false}
            onSelectPart={onSelectPart}
            onChangeInteractiveSlot={(slotName, nextKey) =>
              setInteractiveSelections((prev) => ({ ...prev, [slotName]: nextKey }))
            }
            searchLower={searchLower}
            expandSignal={expandSignal}
          />
        ))}
      </div>
    </div>
  );
}
