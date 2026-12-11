import React, { useState, useRef, useEffect, useMemo } from 'react';
import CustomSelect from '../../../components/CustomSelect.jsx';
import {
  EyeIcon,
  EyeOffIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CodeIcon,
  WarningIcon,
  EditIcon
} from '../../../components/Icons.jsx';
import {
  safeFormatStr,
  cleanLocalizationString,
  slotNodeMatchesFilters
} from '../assemblyTreeUtils.js';

export function SlotTreeNode({
  slotItem,
  depth = 0,
  parentFilePath = null,
  partVisibility = {},
  partsMap = {},
  onToggleVisibility,
  onSelectPartForSlot,
  onOpenPartInEditor,
  onSlotContextMenu,
  onJumpToSlotDeclaration,
  onHoverAssemblyPart,
  onSelectAssemblyPartIn3D,
  selectedPartIn3D = null,
  includeCommonInDropdowns = false,
  commonPartsBySlotType = {},
  searchFilter = '',
  onlyChanged = false,
  onlyPopulated = false,
  compareSelections = null,
  expandSignal = null,
  collapseTargetSignal = null
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const rowRef = useRef(null);

  useEffect(() => {
    if (!expandSignal) return;
    setIsExpanded(expandSignal.mode === 'expand');
  }, [expandSignal]);

  const {
    slotName,
    description,
    chosenPart,
    isNone,
    coreSlot,
    allowTypes = [],
    availableParts = [],
    child
  } = slotItem;

  const isSelectedIn3D = Boolean(selectedPartIn3D && child?.partName === selectedPartIn3D);

  useEffect(() => {
    if (isSelectedIn3D && rowRef.current) {
      rowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isSelectedIn3D]);

  const sSlotName = safeFormatStr(slotName, 'slot');
  const sDesc = safeFormatStr(description, sSlotName);
  const sChosenPart = safeFormatStr(chosenPart, '');
  const filterLower = (searchFilter || '').trim().toLowerCase();

  useEffect(() => {
    if (collapseTargetSignal && collapseTargetSignal.slotName === sSlotName) {
      setIsExpanded(false);
    }
  }, [collapseTargetSignal, sSlotName]);

  const { uniqueAvailableParts, commonPartSet } = useMemo(() => {
    const seen = new Set();
    const list = [];
    const cSet = new Set();
    for (const partId of availableParts || []) {
      const s = safeFormatStr(partId);
      if (s && !seen.has(s)) {
        seen.add(s);
        list.push(s);
      }
    }
    if (includeCommonInDropdowns && commonPartsBySlotType) {
      for (const aType of allowTypes || []) {
        const candidates = commonPartsBySlotType[aType] || [];
        for (const cPart of candidates) {
          if (cPart && !seen.has(cPart)) {
            seen.add(cPart);
            cSet.add(cPart);
            list.push(cPart);
          }
        }
      }
    }
    if (!isNone && sChosenPart && !seen.has(sChosenPart)) {
      list.unshift(sChosenPart);
    }
    return { uniqueAvailableParts: list, commonPartSet: cSet };
  }, [
    availableParts,
    allowTypes,
    includeCommonInDropdowns,
    commonPartsBySlotType,
    isNone,
    sChosenPart
  ]);

  const isVisibleInTree = useMemo(
    () =>
      slotNodeMatchesFilters(slotItem, filterLower, onlyChanged, onlyPopulated, compareSelections),
    [slotItem, filterLower, onlyChanged, onlyPopulated, compareSelections]
  );

  if (!isVisibleInTree) return null;

  const hasChildren = Boolean(child && child.slots && child.slots.length > 0);
  const isVisible = child ? partVisibility[child.partName] !== false : true;
  const isMissingPart = Boolean(
    !isNone && sChosenPart && sSlotName !== 'root' && !partsMap[sChosenPart]
  );
  const isDiffFromCompare = Boolean(
    compareSelections &&
    sSlotName !== 'root' &&
    (compareSelections[sSlotName] ?? '') !== (isNone ? '' : sChosenPart)
  );

  return (
    <div
      className={`assembly-slot-node ${hasChildren && isExpanded ? 'is-expanded' : ''}`}
      data-slot-key={sSlotName}
      data-depth={depth}
      style={{ paddingLeft: `${Math.min(depth * 10, 50)}px` }}
    >
      <div
        ref={rowRef}
        className={`assembly-slot-row ${child ? 'has-part' : 'empty-slot'} ${isDiffFromCompare ? 'is-diff' : ''} ${isSelectedIn3D ? 'is-selected-3d' : ''}`}
        onMouseEnter={() => {
          if (child?.partName) onHoverAssemblyPart?.(child.partName);
        }}
        onMouseLeave={() => {
          if (child?.partName) onHoverAssemblyPart?.(null);
        }}
        onContextMenu={(e) => {
          if (sSlotName === 'root') return;
          e.preventDefault();
          e.stopPropagation();
          onSlotContextMenu?.(e, slotItem);
        }}
      >
        {/* Expand/Collapse Arrow */}
        <span className="slot-expand-arrow" onClick={() => setIsExpanded((prev) => !prev)}>
          {hasChildren ? (
            isExpanded ? (
              <ChevronDownIcon size={12} />
            ) : (
              <ChevronRightIcon size={12} />
            )
          ) : (
            <span className="dot">•</span>
          )}
        </span>

        {/* Visibility Eye Toggle */}
        {child ? (
          <button
            onClick={() => onToggleVisibility(child.partName)}
            className={`slot-vis-btn ${isVisible ? 'active' : 'hidden'}`}
            title={isVisible ? `Hide ${child.partName} in 3D` : `Show ${child.partName} in 3D`}
          >
            {isVisible ? <EyeIcon size={13} /> : <EyeOffIcon size={13} />}
          </button>
        ) : (
          <span className="slot-vis-spacer" />
        )}

        {/* Part Color Badge */}
        {child && (
          <span
            className="part-color-badge"
            style={{ backgroundColor: child.color, cursor: 'pointer' }}
            onClick={() => onSelectAssemblyPartIn3D?.(child.partName)}
            title={`Click to select ${child.partName} in 3D`}
          />
        )}

        {/* Slot Info & Dropdown */}
        <div className="slot-details">
          <div
            className="slot-title-row"
            title={`${sDesc} [${sSlotName}] (Click name to select in 3D; right-click for cross-tab copy)`}
          >
            <span
              className="slot-name"
              style={child ? { cursor: 'pointer' } : undefined}
              onClick={() => {
                if (child?.partName) onSelectAssemblyPartIn3D?.(child.partName);
              }}
            >
              {cleanLocalizationString(sDesc) || sSlotName}
            </span>
            <span
              className={`slot-id ${parentFilePath && sSlotName !== 'root' ? 'clickable-slot-id' : ''}`}
              onClick={() => {
                if (parentFilePath && sSlotName !== 'root') {
                  onJumpToSlotDeclaration?.(parentFilePath, sSlotName);
                }
              }}
              title={
                parentFilePath && sSlotName !== 'root'
                  ? `Jump to "${sSlotName}" declaration in parent JBeam`
                  : sSlotName
              }
            >
              [{sSlotName}]
            </span>
            {coreSlot && (
              <span className="slot-tag-core" title="Core slot required by vehicle">
                CORE
              </span>
            )}
            {!isNone && sChosenPart && partsMap[sChosenPart]?.isCommonPart && (
              <span
                className="slot-tag-common"
                title="Loaded on-demand from BeamNG vehicles/common"
              >
                COMMON
              </span>
            )}
            {(slotItem.slotOptions?.nodeOffset || slotItem.slotOptions?.nodeMove) && (
              <span
                className="slot-tag-offset"
                style={parentFilePath ? { cursor: 'pointer' } : undefined}
                onClick={() => {
                  if (parentFilePath && sSlotName !== 'root') {
                    onJumpToSlotDeclaration?.(parentFilePath, sSlotName);
                  }
                }}
                title={`Slot spatial transform: ${JSON.stringify(slotItem.slotOptions.nodeOffset || slotItem.slotOptions.nodeMove)} (Click to jump to declaration)`}
              >
                OFFSET
              </span>
            )}
            {isMissingPart && (
              <span
                className="slot-tag-missing"
                title={`Part "${sChosenPart}" not found in workspace (may be in vehicles/common)`}
              >
                <WarningIcon size={10} /> External
              </span>
            )}
            {isDiffFromCompare && (
              <span
                className="slot-tag-diff"
                title={`Differs from compared config (${compareSelections[sSlotName] || 'none'})`}
              >
                DIFF
              </span>
            )}
          </div>

          <div className="slot-selector-row">
            <CustomSelect
              value={isNone ? 'none' : sChosenPart || ''}
              options={[
                { value: 'none', label: '-- Empty / None --' },
                ...uniqueAvailableParts.map((sPartId) => ({
                  value: sPartId,
                  label: commonPartSet.has(sPartId) ? `${sPartId} (Common)` : sPartId
                }))
              ]}
              onChange={(val) => onSelectPartForSlot(slotName, val)}
              className="slot-part-custom-select"
              compact={true}
              placeholder="-- Empty / None --"
              title={isNone ? 'Empty / None' : sChosenPart}
            />

            {child?.filePath && (
              <button
                onClick={() => onOpenPartInEditor(child.filePath, child.partName)}
                className="slot-edit-btn"
                title={`Open ${child.partName} in Code Editor`}
              >
                <EditIcon size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Render Nested Children if chosen part has its own slots */}
      {hasChildren && isExpanded && (
        <div className="assembly-children">
          {child.slots.map((subSlot) => (
            <SlotTreeNode
              key={safeFormatStr(subSlot.slotName, Math.random().toString())}
              slotItem={subSlot}
              depth={depth + 1}
              parentFilePath={child.filePath || parentFilePath}
              partVisibility={partVisibility}
              partsMap={partsMap}
              onToggleVisibility={onToggleVisibility}
              onSelectPartForSlot={onSelectPartForSlot}
              onOpenPartInEditor={onOpenPartInEditor}
              onSlotContextMenu={onSlotContextMenu}
              onJumpToSlotDeclaration={onJumpToSlotDeclaration}
              onHoverAssemblyPart={onHoverAssemblyPart}
              onSelectAssemblyPartIn3D={onSelectAssemblyPartIn3D}
              selectedPartIn3D={selectedPartIn3D}
              includeCommonInDropdowns={includeCommonInDropdowns}
              commonPartsBySlotType={commonPartsBySlotType}
              searchFilter={searchFilter}
              onlyChanged={onlyChanged}
              onlyPopulated={onlyPopulated}
              compareSelections={compareSelections}
              expandSignal={expandSignal}
              collapseTargetSignal={collapseTargetSignal}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Tuning ($variables) panel for the active config tab.
 */
