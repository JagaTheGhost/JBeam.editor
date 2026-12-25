import { useCallback } from 'react';
import { decodeWithMeta } from '../features/jbeam/sjsonParser.js';
import { validateJBeamDocument } from '../features/jbeam/jbeamValidator.js';
import {
  updateNodeCoordinatesLossless,
  addNodeLossless,
  addBeamLossless,
  updateBeamTypeLossless,
  updateBeamPropertiesLossless,
  updateNodePropertiesLossless,
  addTriangleLossless,
  addQuadLossless,
  deleteNodeLossless,
  deleteBeamLossless,
  deleteTriangleLossless,
  deleteQuadLossless,
  subdivideBeamLossless,
  renameNodeLossless,
  prefixAllNodesInPart,
  getPartPrefix,
  flipSurfaceLossless,
  quickConnectNodesLossless,
  extrudeNodesLossless
} from '../features/jbeam/astUpdater.js';
import { extractNodeCoords } from '../domain/jbeam/elementUtils.js';
import {
  detectCursorNodeContext,
  extractNodeCommentSections,
  resolveNextNodeId
} from '../features/jbeam/nodePlacementUtils.js';
import { getSymmetricNodeId, getSymmetricCoordinates } from '../features/jbeam/symmetryUtils.js';
import { formatBatchNodeName } from '../features/jbeam/batchRenamer.js';

/**
 * Orchestrates lossless JBeam AST edits (node/beam/triangle/quad/rename/extrude/subdivide/flip)
 * with bilateral symmetry support and Monaco editor undo/redo synchronization.
 */
export function useJBeamEditing({
  activeTab,
  activeTabId,
  activeTabRef,
  tabs,
  tabsRef,
  activeTabIdRef,
  setTabs,
  editorRef,
  validationResult,
  validationResultRef,
  compositeVehiclePartsRef = null,
  runValidation,
  symmetryEnabled,
  symmetryEnabledRef,
  setNonActiveViewType,
  setSelectedNodeId,
  setSelectedBeamInfo,
  setSelectedSurfaceInfo,
  setMultiSelectedNodes,
  setLiveCoords,
  batchRenamePattern,
  batchRenameIndex,
  setBatchRenameIndex,
  setLastRenamedFeedback,
  setMultiPartFeedback,
  historyManagerRef = null,
  isApplyingHistoryRef = null,
  onHistoryStateChange = null
}) {
  // Commit one or multiple tab text edits atomically to state + global Undo/Redo stack + Monaco
  const applyBatchEdits = useCallback(
    (editsList, label = 'Edit', options = {}) => {
      if (!Array.isArray(editsList) || editsList.length === 0) return false;
      const allTabs = tabsRef.current || tabs || [];
      const curActiveId = activeTabIdRef.current || activeTabId;

      const resolvedEntries = [];
      const textByTabId = new Map();

      for (const item of editsList) {
        if (!item?.tabId || item.newText === undefined || item.newText === null) continue;
        const prevTab =
          allTabs.find((t) => t.id === item.tabId) ||
          (item.tabId === curActiveId ? activeTabRef.current : null);
        const beforeText =
          item.beforeText !== undefined ? item.beforeText : (prevTab?.content ?? '');
        if (beforeText === item.newText) continue;
        resolvedEntries.push({
          tabId: item.tabId,
          filePath: item.filePath || prevTab?.filePath || null,
          beforeText,
          afterText: item.newText
        });
        textByTabId.set(item.tabId, item.newText);
      }

      if (resolvedEntries.length === 0) return false;

      if (historyManagerRef?.current && !options.skipHistory && !isApplyingHistoryRef?.current) {
        historyManagerRef.current.recordBatch(resolvedEntries, label);
        onHistoryStateChange?.();
      }

      // Sync active Monaco editor model if present (while suppressing duplicate onDidChangeContent)
      if (textByTabId.has(curActiveId) && editorRef.current) {
        const nextActiveText = textByTabId.get(curActiveId);
        const model = editorRef.current.getModel();
        if (model && model.getValue() !== nextActiveText) {
          const prevFlag = isApplyingHistoryRef ? isApplyingHistoryRef.current : false;
          if (isApplyingHistoryRef) isApplyingHistoryRef.current = true;
          try {
            editorRef.current.executeEdits(label, [
              {
                range: model.getFullModelRange(),
                text: nextActiveText
              }
            ]);
            editorRef.current.pushUndoStop();
          } finally {
            if (isApplyingHistoryRef) isApplyingHistoryRef.current = prevFlag;
          }
        }
        if (activeTabRef.current) {
          activeTabRef.current = {
            ...activeTabRef.current,
            content: nextActiveText,
            isDirty: true
          };
        }
      }

      const markDirty = options.markDirty !== undefined ? options.markDirty : true;
      const applyMap = (list) =>
        list.map((t) =>
          textByTabId.has(t.id) ? { ...t, content: textByTabId.get(t.id), isDirty: markDirty } : t
        );

      if (tabsRef.current) {
        tabsRef.current = applyMap(tabsRef.current);
      }
      setTabs((prev) => applyMap(prev));
      return true;
    },
    [activeTabId, tabs]
  );

  // Central helper to apply lossless edits to any open tab (active or background)
  const applyEditToTab = useCallback(
    (targetTabId, newText, source = 'viewport-action', options = {}) => {
      if (!targetTabId || newText === undefined || newText === null) return false;
      return applyBatchEdits([{ tabId: targetTabId, newText }], source, options);
    },
    [applyBatchEdits]
  );

  // Central helper to apply lossless edits to activeTab with full Monaco undo/redo support
  const applyDocumentEdit = useCallback(
    (newText, source = 'viewport-action') => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !newText) return;
      applyEditToTab(curTab.id, newText, source);
    },
    [activeTab, applyEditToTab]
  );

  // Resolve which open tab (active or background) owns a given partName / tabTitle / nodeIds
  const resolveTabForPartOrNode = useCallback(
    ({ partName = null, tabTitle = null, nodeIds = [] } = {}) => {
      const cleanPart = partName ? String(partName).replace(/__tab_.*$/, '') : null;
      const curTab = activeTabRef.current || activeTab;
      const curParts = (validationResultRef.current || validationResult).parts || {};
      const curPartKeys = Object.keys(curParts).filter((k) => k !== '__meta');

      if (curTab) {
        if (cleanPart && curParts[cleanPart] && (!tabTitle || tabTitle === curTab.title)) {
          return { tab: curTab, partName: cleanPart, parts: curParts, isActive: true };
        }
        if (nodeIds.length > 0 && (!tabTitle || tabTitle === curTab.title)) {
          for (const pKey of curPartKeys) {
            if (curParts[pKey]?.nodes && nodeIds.some((nid) => curParts[pKey].nodes[nid])) {
              return { tab: curTab, partName: pKey, parts: curParts, isActive: true };
            }
          }
        }
      }

      const allTabs = tabsRef.current || tabs || [];
      // Check background tabs (prioritizing matching tabTitle if provided)
      const orderedTabs = tabTitle
        ? [
            ...allTabs.filter((t) => t.title === tabTitle),
            ...allTabs.filter((t) => t.title !== tabTitle)
          ]
        : allTabs;

      for (const tab of orderedTabs) {
        if (!tab?.content) continue;
        if (curTab && tab.id === curTab.id) continue;
        try {
          const val = validateJBeamDocument(tab.content, tab.filePath || tab.title);
          const tParts = val?.parts || {};
          const tPartKeys = Object.keys(tParts).filter((k) => k !== '__meta');
          if (cleanPart && tParts[cleanPart]) {
            return { tab, partName: cleanPart, parts: tParts, isActive: false };
          }
          if (nodeIds.length > 0) {
            for (const pKey of tPartKeys) {
              if (tParts[pKey]?.nodes && nodeIds.some((nid) => tParts[pKey].nodes[nid])) {
                return { tab, partName: pKey, parts: tParts, isActive: false };
              }
            }
          }
          if (tabTitle && tab.title === tabTitle && tPartKeys.length > 0) {
            return { tab, partName: tPartKeys[0], parts: tParts, isActive: false };
          }
        } catch {
          // Ignore unparseable background tab
        }
      }

      // Fallback to active tab (explicitly marked so cross-file resolvers can prefer disk files first)
      if (curTab) {
        return {
          tab: curTab,
          partName: cleanPart || curPartKeys[0] || 'main',
          parts: curParts,
          isActive: true,
          isFallback: true
        };
      }
      return null;
    },
    [activeTab, tabs, validationResult]
  );

  // Viewport/Inspector -> Code Sync (Lossless Two-Way Sync with Batch & Symmetry Support)
  const handleCommitNodeMove = useCallback(
    (nodeIdOrBatch, newBeamngPos) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab) return;

      const parts = (validationResultRef.current || validationResult).parts || {};
      const compositeParts = compositeVehiclePartsRef?.current || null;
      const enrichWithAssemblyXform = (partNode, partName, nodeId) => {
        const compNode = compositeParts?.[partName]?.nodes?.[nodeId];
        if (!compNode) return partNode;
        return {
          ...partNode,
          totalOffset: compNode.totalOffset ?? partNode.totalOffset,
          posNoOffset: compNode.posNoOffset ?? partNode.posNoOffset,
          __nodeXform: compNode.__nodeXform ?? partNode.__nodeXform
        };
      };
      const nodesToUpdate = [];

      if (Array.isArray(nodeIdOrBatch)) {
        // Batch multi-node commit
        const batchIds = new Set(nodeIdOrBatch.map((x) => x?.id).filter(Boolean));

        for (const item of nodeIdOrBatch) {
          if (!item || !item.id || !Array.isArray(item.pos)) continue;
          const nid = item.id;
          const pos = item.pos;

          let matchedAny = false;
          for (const pKey of Object.keys(parts).filter((k) => k !== '__meta')) {
            const part = parts[pKey];
            if (part?.nodes && part.nodes[nid]) {
              nodesToUpdate.push({
                ...enrichWithAssemblyXform(part.nodes[nid], pKey, nid),
                partName: pKey,
                id: nid,
                pos
              });
              matchedAny = true;
            }
          }
          if (!matchedAny) {
            const compMatch = compositeParts
              ? Object.keys(compositeParts).find(
                  (pk) => pk !== '__meta' && compositeParts[pk]?.nodes?.[nid]
                )
              : null;
            const compNode = compMatch ? compositeParts[compMatch].nodes[nid] : null;
            nodesToUpdate.push({
              ...(compNode || {}),
              ...(compMatch ? { partName: compMatch } : {}),
              id: nid,
              pos
            });
          }

          // If symmetry is enabled and mirror node was not in the batch, mirror it
          if (symmetryEnabled) {
            const mirrorId = getSymmetricNodeId(nid);
            if (mirrorId && mirrorId !== nid && !batchIds.has(mirrorId)) {
              let matchedMirror = false;
              for (const pKey of Object.keys(parts).filter((k) => k !== '__meta')) {
                const part = parts[pKey];
                if (part?.nodes && part.nodes[mirrorId]) {
                  nodesToUpdate.push({
                    ...enrichWithAssemblyXform(part.nodes[mirrorId], pKey, mirrorId),
                    partName: pKey,
                    id: mirrorId,
                    pos: getSymmetricCoordinates(pos)
                  });
                  matchedMirror = true;
                }
              }
              if (!matchedMirror) {
                const compMatch = compositeParts
                  ? Object.keys(compositeParts).find(
                      (pk) => pk !== '__meta' && compositeParts[pk]?.nodes?.[mirrorId]
                    )
                  : null;
                const compNode = compMatch ? compositeParts[compMatch].nodes[mirrorId] : null;
                nodesToUpdate.push({
                  ...(compNode || {}),
                  ...(compMatch ? { partName: compMatch } : {}),
                  id: mirrorId,
                  pos: getSymmetricCoordinates(pos)
                });
              }
            }
          }
        }
      } else {
        // Single node commit
        const nodeId = nodeIdOrBatch;
        if (!nodeId || !Array.isArray(newBeamngPos)) return;

        let matchedAny = false;
        for (const pKey of Object.keys(parts).filter((k) => k !== '__meta')) {
          const part = parts[pKey];
          if (part?.nodes && part.nodes[nodeId]) {
            nodesToUpdate.push({
              ...enrichWithAssemblyXform(part.nodes[nodeId], pKey, nodeId),
              partName: pKey,
              id: nodeId,
              pos: newBeamngPos
            });
            matchedAny = true;
          }
        }
        if (!matchedAny) {
          const compMatch = compositeParts
            ? Object.keys(compositeParts).find(
                (pk) => pk !== '__meta' && compositeParts[pk]?.nodes?.[nodeId]
              )
            : null;
          const compNode = compMatch ? compositeParts[compMatch].nodes[nodeId] : null;
          nodesToUpdate.push({
            ...(compNode || {}),
            ...(compMatch ? { partName: compMatch } : {}),
            id: nodeId,
            pos: newBeamngPos
          });
        }

        // Left/Right Symmetry Support
        if (symmetryEnabled) {
          const mirrorId = getSymmetricNodeId(nodeId);
          if (mirrorId && mirrorId !== nodeId) {
            let matchedMirror = false;
            for (const pKey of Object.keys(parts).filter((k) => k !== '__meta')) {
              const part = parts[pKey];
              if (part?.nodes && part.nodes[mirrorId]) {
                nodesToUpdate.push({
                  ...enrichWithAssemblyXform(part.nodes[mirrorId], pKey, mirrorId),
                  partName: pKey,
                  id: mirrorId,
                  pos: getSymmetricCoordinates(newBeamngPos)
                });
                matchedMirror = true;
              }
            }
            if (!matchedMirror) {
              const compMatch = compositeParts
                ? Object.keys(compositeParts).find(
                    (pk) => pk !== '__meta' && compositeParts[pk]?.nodes?.[mirrorId]
                  )
                : null;
              const compNode = compMatch ? compositeParts[compMatch].nodes[mirrorId] : null;
              nodesToUpdate.push({
                ...(compNode || {}),
                ...(compMatch ? { partName: compMatch } : {}),
                id: mirrorId,
                pos: getSymmetricCoordinates(newBeamngPos)
              });
            }
          }
        }
      }

      if (nodesToUpdate.length === 0) return;

      // Route node coordinate updates to every owning open tab (supports multi-file cluster moves)
      const activeUpdates = [];
      const bgTabsUpdates = new Map(); // tabId -> { tab, nodes: [] }
      const allTabs = tabsRef.current || tabs || [];
      const curActiveId = activeTabIdRef.current || activeTabId;

      for (const u of nodesToUpdate) {
        const partExistsInActive = u.partName
          ? Boolean(parts[u.partName]?.nodes?.[u.id])
          : Object.values(parts).some((p) => p?.nodes?.[u.id]);
        if (partExistsInActive || allTabs.length <= 1) {
          activeUpdates.push(u);
        } else {
          const resolved = resolveTabForPartOrNode({ partName: u.partName, nodeIds: [u.id] });
          if (resolved && resolved.tab && resolved.tab.id !== curActiveId) {
            if (!bgTabsUpdates.has(resolved.tab.id)) {
              bgTabsUpdates.set(resolved.tab.id, { tab: resolved.tab, nodes: [] });
            }
            bgTabsUpdates.get(resolved.tab.id).nodes.push({ ...u, partName: resolved.partName });
          } else {
            activeUpdates.push(u);
          }
        }
      }

      const batchEdits = [];
      if (activeUpdates.length > 0) {
        const updateRes = updateNodeCoordinatesLossless(curTab.content, activeUpdates);
        if (!updateRes.error && updateRes.modifiedCount > 0) {
          batchEdits.push({
            tabId: curTab.id,
            filePath: curTab.filePath,
            newText: updateRes.updatedText
          });
          runValidation(updateRes.updatedText, curTab.filePath || curTab.title);
        }
      }

      for (const { tab: bgTab, nodes: bgNodes } of bgTabsUpdates.values()) {
        const bgRes = updateNodeCoordinatesLossless(bgTab.content, bgNodes);
        if (!bgRes.error && bgRes.modifiedCount > 0) {
          batchEdits.push({
            tabId: bgTab.id,
            filePath: bgTab.filePath,
            newText: bgRes.updatedText
          });
        }
      }

      if (batchEdits.length > 0) {
        applyBatchEdits(batchEdits, 'Move nodes');
        setLiveCoords(null);
      }
    },
    [
      activeTab,
      activeTabId,
      tabs,
      validationResult,
      symmetryEnabled,
      applyBatchEdits,
      applyEditToTab,
      resolveTabForPartOrNode,
      runValidation
    ]
  );

  // Option 2: Add Node visually (cursor-aware, smart naming & bidirectional mirror parity)
  const handleAddNode = useCallback(
    (beamngPos, properties = {}, placementOptions = {}) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !Array.isArray(beamngPos)) return;
      const parts = (validationResultRef.current || validationResult).parts || {};
      const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
      const fallbackPartName = partKeys.length > 0 ? partKeys[0] : 'main';

      // Inspect live Monaco cursor position for in-section insertion & context detection
      const liveCursorLine = editorRef.current?.getPosition?.()?.lineNumber || null;
      const cursorCtx = detectCursorNodeContext(curTab.content, liveCursorLine, fallbackPartName);
      const targetPartName = cursorCtx.partName || fallbackPartName;

      // Collect all existing node IDs across parts to guarantee collision-free naming
      const existingNodeIds = new Set();
      for (const pKey of partKeys) {
        const p = parts[pKey];
        if (p?.nodes) {
          for (const nid of Object.keys(p.nodes).filter((k) => k !== '__meta')) {
            existingNodeIds.add(nid);
          }
        }
      }

      const isSymmetric = symmetryEnabled && Math.abs(beamngPos[0]) > 0.005;
      const requestedBase =
        typeof placementOptions.namePrefix === 'string' && placementOptions.namePrefix.trim()
          ? placementOptions.namePrefix.trim()
          : cursorCtx.inNodesSection && cursorCtx.detectedBaseName
            ? cursorCtx.detectedBaseName
            : '';

      const newNodeId = resolveNextNodeId({
        baseName: requestedBase,
        existingNodeIds,
        isSymmetric,
        xCoord: beamngPos[0]
      });

      const resolvedGroup =
        typeof placementOptions.group === 'string'
          ? placementOptions.group.trim()
          : cursorCtx.inNodesSection
            ? cursorCtx.activeGroup
            : '';

      const resolvedComment = typeof placementOptions.comment === 'string'
        ? placementOptions.comment.trim()
        : '';

      // Determine insertion line: cursor position if inside matching section, else end of selected comment section
      let targetInsertAfterLine = cursorCtx.inNodesSection ? cursorCtx.insertAfterLine : null;
      if (resolvedComment) {
        const sections = extractNodeCommentSections(curTab.content, targetPartName);
        const matchedSection = sections.find((s) => s.comment === resolvedComment);
        if (matchedSection) {
          if (!cursorCtx.inNodesSection || cursorCtx.activeComment !== resolvedComment) {
            targetInsertAfterLine = matchedSection.lastLine;
          }
        }
      }

      const res = addNodeLossless(
        curTab.content,
        targetPartName,
        {
          id: newNodeId,
          pos: beamngPos,
          properties,
          comment: resolvedComment,
          group: resolvedGroup,
          insertAfterLine: targetInsertAfterLine
        },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to add node:', res.error);
        return;
      }

      applyDocumentEdit(res.updatedText, 'add-node');
      if (typeof res.insertedEndLine === 'number' && editorRef.current) {
        const nextLine1Based = res.insertedEndLine + 1;
        editorRef.current.setPosition({ lineNumber: nextLine1Based, column: 1 });
      }
      setSelectedNodeId(newNodeId);
      runValidation(res.updatedText, curTab.filePath || curTab.title);
    },
    [activeTab, validationResult, symmetryEnabled, applyDocumentEdit, runValidation, editorRef]
  );

  // Option 2: Add Beam visually (Intra-Part or Cross-Part Mounting across any open tab)
  const handleAddBeam = useCallback(
    (id1, id2, properties = {}, isCrossPart = false, options = {}) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !id1 || !id2) return;

      const startData = options.startData;
      const endData = options.endData;

      if (isCrossPart) {
        // Determine which endpoint belongs to an editable open tab (active tab preferred, else background open tab)
        const startOpen =
          startData && !startData.isExternal
            ? resolveTabForPartOrNode({
                partName: startData.partName,
                tabTitle: startData.tabTitle,
                nodeIds: [id1]
              })
            : null;
        const endOpen =
          endData && !endData.isExternal
            ? resolveTabForPartOrNode({
                partName: endData.partName,
                tabTitle: endData.tabTitle,
                nodeIds: [id2]
              })
            : null;

        let owningResolved = null;
        let activeNodeId = id1;
        let counterpartNodeId = id2;

        if (startOpen?.isActive) {
          owningResolved = startOpen;
          activeNodeId = id1;
          counterpartNodeId = id2;
        } else if (endOpen?.isActive) {
          owningResolved = endOpen;
          activeNodeId = id2;
          counterpartNodeId = id1;
        } else if (startOpen && !startData?.isExternal) {
          owningResolved = startOpen;
          activeNodeId = id1;
          counterpartNodeId = id2;
        } else if (endOpen && !endData?.isExternal) {
          owningResolved = endOpen;
          activeNodeId = id2;
          counterpartNodeId = id1;
        } else {
          owningResolved = resolveTabForPartOrNode({ nodeIds: [id1, id2] });
        }

        if (!owningResolved?.tab) return;
        const targetTab = owningResolved.tab;
        const targetPartName = owningResolved.partName;
        let workingContent = targetTab.content;
        let actualId1 = activeNodeId;
        let actualId2 = counterpartNodeId;

        // Check for node ID collision between the two parts (e.g. both parts have 'n1r')
        if (options.hasCollision || activeNodeId === counterpartNodeId) {
          const prefix = getPartPrefix(targetPartName, targetTab.title);
          const newActiveId = `${prefix}${activeNodeId}`;

          const renameRes = renameNodeLossless(
            workingContent,
            targetPartName,
            activeNodeId,
            newActiveId,
            { symmetry: false }
          );
          if (!renameRes.error && renameRes.updatedText) {
            workingContent = renameRes.updatedText;
            actualId1 = newActiveId;
            actualId2 = counterpartNodeId;
            setLastRenamedFeedback({
              oldId: activeNodeId,
              newId: newActiveId,
              timestamp: Date.now()
            });
          }
        }

        // Configure BeamNG mounting properties: optional: true and breakGroup
        const mountProps = { ...properties, optional: true };
        const breakGroup = options.breakGroup || `${targetPartName}_mount`;
        mountProps.breakGroup = breakGroup;

        const res = addBeamLossless(
          workingContent,
          targetPartName,
          { id1: actualId1, id2: actualId2, properties: mountProps, isCrossPart: true, breakGroup },
          symmetryEnabled
        );

        if (res.error) {
          console.error('Failed to add cross-part beam:', res.error);
          return;
        }

        applyEditToTab(targetTab.id, res.updatedText, 'add-cross-beam');
        if (owningResolved.isActive) {
          runValidation(res.updatedText, targetTab.filePath || targetTab.title);
        }
        return;
      }

      // Standard Intra-Part Beam (supports both active and background open tabs)
      if (id1 === id2) return;
      const resolved = resolveTabForPartOrNode({
        partName: startData?.partName || endData?.partName,
        tabTitle: startData?.tabTitle || endData?.tabTitle,
        nodeIds: [id1, id2]
      });
      if (!resolved?.tab) return;

      const res = addBeamLossless(
        resolved.tab.content,
        resolved.partName,
        { id1, id2, properties },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to add beam:', res.error);
        return;
      }

      applyEditToTab(resolved.tab.id, res.updatedText, 'add-beam');
      if (resolved.isActive) {
        runValidation(res.updatedText, resolved.tab.filePath || resolved.tab.title);
      }
    },
    [activeTab, symmetryEnabled, applyEditToTab, resolveTabForPartOrNode, runValidation]
  );

  // Option 2b: Prefix All Active Part Nodes (Resolving Cross-Part Collisions)
  const handlePrefixAllActiveNodes = useCallback(() => {
    const curTab = activeTabRef.current || activeTab;
    if (!curTab) return;
    const parts = (validationResultRef.current || validationResult).parts || {};
    const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
    const targetPartName = partKeys.length > 0 ? partKeys[0] : 'main';

    const prefix = getPartPrefix(targetPartName, curTab.title);
    const res = prefixAllNodesInPart(curTab.content, targetPartName, prefix);
    if (res.error) {
      console.error('Failed to prefix nodes:', res.error);
      return;
    }
    if (res.renamedCount > 0) {
      applyDocumentEdit(res.updatedText, 'prefix-nodes');
      runValidation(res.updatedText, curTab.filePath || curTab.title);
      const sampleMappings = (res.renames || []).slice(0, 6).map((m) => `${m.oldId} → ${m.newId}`);
      setMultiPartFeedback({
        type: 'clash',
        title: `Resolved Clashes: Prefixed ${res.renamedCount} Nodes with "${prefix}"`,
        details:
          sampleMappings.length > 0
            ? sampleMappings
            : [`All nodes in "${targetPartName}" now prefixed with "${prefix}"`],
        totalCount: res.renamedCount,
        timestamp: Date.now()
      });
      setLastRenamedFeedback({
        oldId: 'Collision Fixed',
        newId: `Prefixed ${res.renamedCount} nodes with "${prefix}"`,
        timestamp: Date.now()
      });
    } else {
      setMultiPartFeedback({
        type: 'info',
        title: 'No Node Clashes Left to Rename',
        details: [`Active part nodes already use unique prefix "${prefix}".`],
        totalCount: 0,
        timestamp: Date.now()
      });
    }
  }, [activeTab, validationResult, applyDocumentEdit, runValidation]);

  // Shared pure helper: compute proximity auto-mount candidates (<= 0.15m) without mutating files
  const computeAutoLinkMountCandidates = useCallback(() => {
    const curTab = activeTabRef.current || activeTab;
    if (!curTab)
      return { curTab: null, targetPartName: 'main', candidates: [], requiresMultipleTabs: true };
    const parts = (validationResultRef.current || validationResult).parts || {};
    const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
    const targetPartName = partKeys.length > 0 ? partKeys[0] : 'main';
    const curPart = parts[targetPartName];
    if (!curPart?.nodes)
      return {
        curTab,
        targetPartName,
        candidates: [],
        requiresMultipleTabs: !tabs || tabs.length < 2
      };

    const counterpartNodes = [];
    if (tabs && tabs.length > 1) {
      const curId = curTab.id;
      for (const t of tabs) {
        if (t.id === curId || !t.content) continue;
        try {
          const parsed = decodeWithMeta(t.content, t.title, false);
          for (const pk of Object.keys(parsed.data || {}).filter((k) => k !== '__meta')) {
            const p = parsed.data[pk];
            if (p?.nodes) {
              const rows = Array.isArray(p.nodes) ? p.nodes : Object.values(p.nodes);
              for (const r of rows) {
                if (!r || typeof r !== 'object') continue;
                const nid = r.id || r['0'] || (Array.isArray(r) ? r[0] : null);
                if (nid && typeof nid === 'string' && nid.toLowerCase() !== 'id') {
                  const px = Number(r.posX ?? r['1'] ?? (r.pos ? r.pos[0] : 0));
                  const py = Number(r.posY ?? r['2'] ?? (r.pos ? r.pos[1] : 0));
                  const pz = Number(r.posZ ?? r['3'] ?? (r.pos ? r.pos[2] : 0));
                  counterpartNodes.push({ id: nid, x: px, y: py, z: pz, tabTitle: t.title });
                }
              }
            }
          }
        } catch (_) {}
      }
    }

    if (counterpartNodes.length === 0) {
      return { curTab, targetPartName, candidates: [], requiresMultipleTabs: true };
    }

    const existingLinks = new Set();
    if (curPart.beams) {
      const bRows = Array.isArray(curPart.beams) ? curPart.beams : Object.values(curPart.beams);
      for (const br of bRows) {
        if (!br || typeof br !== 'object') continue;
        const a = br['id1:'] || br[0];
        const b = br['id2:'] || br[1];
        if (a && b) {
          existingLinks.add(`${a}__${b}`);
          existingLinks.add(`${b}__${a}`);
        }
      }
    }

    const activeRows = Array.isArray(curPart.nodes) ? curPart.nodes : Object.values(curPart.nodes);
    const candidates = [];
    const plannedPairs = new Set();

    for (const r of activeRows) {
      if (!r || typeof r !== 'object') continue;
      const nid = r.id || r['0'] || (Array.isArray(r) ? r[0] : null);
      if (!nid || typeof nid !== 'string' || nid.toLowerCase() === 'id') continue;
      const px = Number(r.posX ?? r['1'] ?? (r.pos ? r.pos[0] : 0));
      const py = Number(r.posY ?? r['2'] ?? (r.pos ? r.pos[1] : 0));
      const pz = Number(r.posZ ?? r['3'] ?? (r.pos ? r.pos[2] : 0));

      let closest = null;
      let minDistSq = 0.15 * 0.15; // 15cm threshold
      for (const cnp of counterpartNodes) {
        const dx = px - cnp.x;
        const dy = py - cnp.y;
        const dz = pz - cnp.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq <= minDistSq) {
          minDistSq = dSq;
          closest = cnp;
        }
      }

      if (closest) {
        const willRename = nid === closest.id;
        const actId = willRename ? `${getPartPrefix(targetPartName, curTab.title)}${nid}` : nid;
        if (
          existingLinks.has(`${actId}__${closest.id}`) ||
          plannedPairs.has(`${actId}__${closest.id}`)
        ) {
          continue;
        }
        plannedPairs.add(`${actId}__${closest.id}`);
        plannedPairs.add(`${closest.id}__${actId}`);
        candidates.push({
          nid,
          actId,
          targetId: closest.id,
          willRename,
          p1: [px, py, pz],
          p2: [closest.x, closest.y, closest.z],
          distCm: (Math.sqrt(minDistSq) * 100).toFixed(1),
          tabTitle: closest.tabTitle
        });
      }
    }

    return { curTab, targetPartName, candidates, requiresMultipleTabs: false };
  }, [activeTab, validationResult, tabs]);

  const previewAutoLinkClosestMounts = useCallback(() => {
    const { candidates, requiresMultipleTabs } = computeAutoLinkMountCandidates();
    return { candidates, requiresMultipleTabs };
  }, [computeAutoLinkMountCandidates]);

  // Option 2c: Auto-Link Closest Mounting Points Between Open Components
  const handleAutoLinkClosestMounts = useCallback(() => {
    const { curTab, targetPartName, candidates, requiresMultipleTabs } =
      computeAutoLinkMountCandidates();
    if (!curTab) return;

    if (requiresMultipleTabs) {
      setMultiPartFeedback({
        type: 'info',
        title: 'Auto-Mount Requires 2+ Open Tabs',
        details: [
          'Open a counterpart JBeam file (e.g. body or chassis) in another tab to link mounts.'
        ],
        totalCount: 0,
        timestamp: Date.now()
      });
      return;
    }

    let workingContent = curTab.content;
    let linkedCount = 0;
    const linkedSummaries = [];
    const breakGroup = `${targetPartName}_mount`;

    for (const c of candidates) {
      let actId = c.nid;
      if (c.willRename) {
        const ren = renameNodeLossless(workingContent, targetPartName, c.nid, c.actId, {
          symmetry: false
        });
        if (!ren.error && ren.updatedText) {
          workingContent = ren.updatedText;
          actId = c.actId;
        }
      }
      const res = addBeamLossless(
        workingContent,
        targetPartName,
        {
          id1: actId,
          id2: c.targetId,
          properties: {
            beamSpring: 2500000,
            beamDeform: 45000,
            beamStrength: 95000,
            optional: true,
            breakGroup
          },
          isCrossPart: true,
          breakGroup
        },
        false
      );
      if (!res.error && res.updatedText) {
        workingContent = res.updatedText;
        linkedCount++;
        linkedSummaries.push(`${actId} ↔ ${c.targetId} (${c.distCm}cm, ${c.tabTitle})`);
      }
    }

    if (linkedCount > 0) {
      applyDocumentEdit(workingContent, 'auto-mount');
      runValidation(workingContent, curTab.filePath || curTab.title);
      setNonActiveViewType('crossBeams');
      setMultiPartFeedback({
        type: 'mount',
        title: `Auto-Mount Connected ${linkedCount} New Mounting Beams`,
        details: linkedSummaries,
        totalCount: linkedCount,
        timestamp: Date.now()
      });
      setLastRenamedFeedback({
        oldId: 'Auto-Mount',
        newId: `Generated ${linkedCount} mounting beams (optional: true)`,
        timestamp: Date.now()
      });
    } else {
      setMultiPartFeedback({
        type: 'info',
        title: 'No Unlinked Proximity Mounts Found',
        details: [
          'All counterpart node pairs within 0.15m are already connected, or no pairs are within 15cm.'
        ],
        totalCount: 0,
        timestamp: Date.now()
      });
    }
  }, [
    computeAutoLinkMountCandidates,
    applyDocumentEdit,
    runValidation,
    setNonActiveViewType,
    setMultiPartFeedback,
    setLastRenamedFeedback
  ]);

  // Option 2: Add Triangle visually (supports active and background open tabs)
  const handleAddTriangle = useCallback(
    (id1, id2, id3, properties = {}) => {
      if (!id1 || !id2 || !id3) return;
      const resolved = resolveTabForPartOrNode({ nodeIds: [id1, id2, id3] });
      if (!resolved?.tab) return;

      const res = addTriangleLossless(
        resolved.tab.content,
        resolved.partName,
        { id1, id2, id3, properties },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to add triangle:', res.error);
        return;
      }

      applyEditToTab(resolved.tab.id, res.updatedText, 'add-triangle');
      if (resolved.isActive) {
        runValidation(res.updatedText, resolved.tab.filePath || resolved.tab.title);
      }
    },
    [symmetryEnabled, applyEditToTab, resolveTabForPartOrNode, runValidation]
  );

  // Option 2: Add Quad visually (supports active and background open tabs)
  const handleAddQuad = useCallback(
    (id1, id2, id3, id4, properties = {}) => {
      if (!id1 || !id2 || !id3 || !id4) return;
      const resolved = resolveTabForPartOrNode({ nodeIds: [id1, id2, id3, id4] });
      if (!resolved?.tab) return;

      const res = addQuadLossless(
        resolved.tab.content,
        resolved.partName,
        { id1, id2, id3, id4, properties },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to add quad:', res.error);
        return;
      }

      applyEditToTab(resolved.tab.id, res.updatedText, 'add-quad');
      if (resolved.isActive) {
        runValidation(res.updatedText, resolved.tab.filePath || resolved.tab.title);
      }
    },
    [symmetryEnabled, applyEditToTab, resolveTabForPartOrNode, runValidation]
  );

  // Subdivide Beam (Add node between beam endpoints)
  const handleSubdivideBeam = useCallback(
    (partNameOrOpts, id1Arg, id2Arg, splitPosArg, customNodeIdArg = null, cutsArg = 1) => {
      let partName = partNameOrOpts;
      let id1 = id1Arg;
      let id2 = id2Arg;
      let splitPos = splitPosArg;
      let customNodeId = customNodeIdArg;
      let cuts = typeof cutsArg === 'number' ? cutsArg : 1;

      if (typeof partNameOrOpts === 'object' && partNameOrOpts !== null) {
        partName = partNameOrOpts.partName;
        id1 = partNameOrOpts.id1;
        id2 = partNameOrOpts.id2;
        splitPos = partNameOrOpts.splitPos || partNameOrOpts.point;
        customNodeId = partNameOrOpts.customNodeId || null;
        cuts = typeof partNameOrOpts.cuts === 'number' ? partNameOrOpts.cuts : 1;
      }

      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !id1 || !id2) return;

      const parts = (validationResultRef.current || validationResult).parts || {};
      const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
      let targetPartName = partName || (partKeys.length > 0 ? partKeys[0] : 'main');

      // Retrieve endpoints p1 and p2 to compute intermediate positions
      let p1 = null;
      let p2 = null;
      for (const pk of partKeys) {
        const p = parts[pk];
        if (p?.nodes) {
          if (!p1 && p.nodes[id1]) {
            const n = p.nodes[id1];
            p1 = [n.posX ?? n.pos?.[0] ?? 0, n.posY ?? n.pos?.[1] ?? 0, n.posZ ?? n.pos?.[2] ?? 0];
          }
          if (!p2 && p.nodes[id2]) {
            const n = p.nodes[id2];
            p2 = [n.posX ?? n.pos?.[0] ?? 0, n.posY ?? n.pos?.[1] ?? 0, n.posZ ?? n.pos?.[2] ?? 0];
          }
        }
      }

      if (!p1 || !p2) {
        if (Array.isArray(splitPos)) {
          p1 = splitPos;
          p2 = splitPos;
        } else {
          return;
        }
      }

      const existingNodeIds = new Set();
      for (const pKey of partKeys) {
        const p = parts[pKey];
        if (p?.nodes) {
          for (const nid of Object.keys(p.nodes).filter((k) => k !== '__meta')) {
            existingNodeIds.add(nid);
          }
        }
      }

      let maxNum = 0;
      for (const nid of existingNodeIds) {
        const m = nid.match(/^(?:n|node_?)(\d+)/i);
        if (m) {
          const num = parseInt(m[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }

      const newNodes = [];
      for (let c = 1; c <= cuts; c++) {
        const t = cuts === 1 ? 0.5 : c / (cuts + 1);
        const pos = [
          Number((p1[0] + t * (p2[0] - p1[0])).toFixed(4)),
          Number((p1[1] + t * (p2[1] - p1[1])).toFixed(4)),
          Number((p1[2] + t * (p2[2] - p1[2])).toFixed(4))
        ];

        let nid;
        if (customNodeId && String(customNodeId).trim()) {
          const trimmed = String(customNodeId).trim();
          nid =
            cuts === 1
              ? trimmed
              : trimmed.includes('#')
                ? trimmed.replace(/#+/, String(c))
                : `${trimmed}_${c}`;
        } else {
          const nextNum = maxNum + c;
          const isSymmetric = symmetryEnabled && Math.abs(pos[0]) > 0.005;
          if (isSymmetric) {
            nid = pos[0] < 0 ? `n${nextNum}r` : `n${nextNum}l`;
          } else {
            nid = `n${nextNum}`;
          }
        }
        newNodes.push({ id: nid, pos });
      }

      const res = subdivideBeamLossless(
        curTab.content,
        targetPartName,
        { id1, id2, newNodes, newNodeId: newNodes[0]?.id, newPos: newNodes[0]?.pos },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to subdivide beam:', res.error);
        return;
      }

      applyDocumentEdit(res.updatedText, 'subdivide-beam');
      if (newNodes.length > 0) setSelectedNodeId(newNodes[0].id);
      runValidation(res.updatedText, curTab.filePath || curTab.title);
    },
    [activeTab, validationResult, symmetryEnabled, applyDocumentEdit, runValidation]
  );

  // Quick-connect 2, 3, or 4 nodes into Beam, Triangle, or Quad ("F" key)
  const handleQuickConnect = useCallback(
    (nodeIds) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !Array.isArray(nodeIds) || nodeIds.length < 2) return;

      const parts = (validationResultRef.current || validationResult).parts || {};
      const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
      let targetPartName = partKeys.length > 0 ? partKeys[0] : 'main';

      for (const pKey of partKeys) {
        if (parts[pKey]?.nodes && nodeIds.some((nid) => parts[pKey].nodes[nid])) {
          targetPartName = pKey;
          break;
        }
      }

      const res = quickConnectNodesLossless(curTab.content, targetPartName, nodeIds, {
        beamProperties: {
          beamSpring: 2001000,
          beamDamp: 200,
          beamDeform: 35000,
          beamStrength: 150000
        },
        symmetry: symmetryEnabled
      });

      if (res.error) {
        console.error('Failed to quick-connect nodes:', res.error);
        return;
      }

      applyDocumentEdit(res.updatedText, `quick-connect-${res.createdType}`);
      runValidation(res.updatedText, curTab.filePath || curTab.title);
    },
    [activeTab, validationResult, symmetryEnabled, applyDocumentEdit, runValidation]
  );

  // Extrude selected nodes with connecting beams and cross-bracing ("E" key)
  const handleExtrudeNodes = useCallback(
    ({ nodeIds, delta, properties }) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !Array.isArray(nodeIds) || nodeIds.length === 0) return;

      const parts = (validationResultRef.current || validationResult).parts || {};
      const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
      let targetPartName = partKeys.length > 0 ? partKeys[0] : 'main';

      const nodesData = [];
      for (const pKey of partKeys) {
        const p = parts[pKey];
        if (p?.nodes) {
          for (const [nid, nObj] of Object.entries(p.nodes)) {
            if (nodeIds.includes(nid)) {
              targetPartName = pKey;
              nodesData.push({ id: nid, pos: extractNodeCoords(nObj) });
            }
          }
        }
      }

      const res = extrudeNodesLossless(
        curTab.content,
        targetPartName,
        {
          nodeIds,
          nodesData,
          delta: delta || [0, -0.3, 0],
          properties: properties || {
            beamSpring: 2001000,
            beamDamp: 200,
            beamDeform: 35000,
            beamStrength: 150000
          },
          crossBracing: true
        },
        symmetryEnabled
      );

      if (res.error) {
        console.error('Failed to extrude nodes:', res.error);
        return;
      }

      applyDocumentEdit(res.updatedText, 'extrude-nodes');
      if (res.newNodes && res.newNodes.length > 0) {
        setSelectedNodeId(res.newNodes[0].id);
      }
      runValidation(res.updatedText, curTab.filePath || curTab.title);
    },
    [activeTab, validationResult, symmetryEnabled, applyDocumentEdit, runValidation]
  );

  // Option 2: Delete Selected Element (Node, Beam, Surface) across any open tab with Symmetry & Multi-Select Support
  const handleDeleteSelected = useCallback(
    (type, target) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab) return;
      const parts = (validationResultRef.current || validationResult).parts || {};
      const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
      const curActiveId = activeTabIdRef.current || activeTabId;

      if (type === 'node' || type === 'nodes') {
        const rawNodes = Array.isArray(target) ? target : [target];
        if (rawNodes.length === 0) return;

        const nodesToDelete = new Set(rawNodes);
        if (symmetryEnabled) {
          for (const nid of rawNodes) {
            const symId = getSymmetricNodeId(nid);
            if (symId) nodesToDelete.add(symId);
          }
        }

        const tabDeletes = new Map(); // tabId -> { tab, items: [{ nid, partName }], isActive }
        for (const nid of nodesToDelete) {
          const resolved = resolveTabForPartOrNode({ nodeIds: [nid] });
          if (!resolved?.tab) continue;
          if (!tabDeletes.has(resolved.tab.id)) {
            tabDeletes.set(resolved.tab.id, {
              tab: resolved.tab,
              items: [],
              isActive: resolved.tab.id === curActiveId
            });
          }
          tabDeletes.get(resolved.tab.id).items.push({ nid, partName: resolved.partName });
        }

        const batchDeletes = [];
        for (const entry of tabDeletes.values()) {
          let updated = entry.tab.content;
          for (const { nid, partName } of entry.items) {
            const res = deleteNodeLossless(updated, partName, nid, true);
            if (!res.error && res.updatedText) {
              updated = res.updatedText;
            }
          }
          if (updated !== entry.tab.content) {
            batchDeletes.push({
              tabId: entry.tab.id,
              filePath: entry.tab.filePath,
              newText: updated
            });
            if (entry.isActive) {
              runValidation(updated, entry.tab.filePath || entry.tab.title);
            }
          }
        }
        if (batchDeletes.length > 0) {
          applyBatchEdits(batchDeletes, 'Delete nodes');
        }

        setSelectedNodeId(null);
        setMultiSelectedNodes([]);
        return;
      }

      if (type === 'beam' && target) {
        const id1 =
          target.id1 ||
          target.beam?.['id1:'] ||
          (typeof target === 'string' ? target.split('_')[0] : null);
        const id2 =
          target.id2 ||
          target.beam?.['id2:'] ||
          (typeof target === 'string' ? target.split('_')[1] : null);
        if (!id1 || !id2) return;

        const resolved = resolveTabForPartOrNode({
          partName: target.partName,
          tabTitle: target.tabTitle,
          nodeIds: [id1, id2]
        });
        if (!resolved?.tab) return;

        let currentText = resolved.tab.content;
        const pName = resolved.partName;
        const res = deleteBeamLossless(currentText, pName, id1, id2);
        if (!res.error && res.updatedText) currentText = res.updatedText;

        if (symmetryEnabled) {
          const sym1 = getSymmetricNodeId(id1);
          const sym2 = getSymmetricNodeId(id2);
          if (sym1 && sym2 && (sym1 !== id1 || sym2 !== id2)) {
            const resSym = deleteBeamLossless(currentText, pName, sym1, sym2);
            if (!resSym.error && resSym.updatedText) currentText = resSym.updatedText;
          }
        }

        setSelectedBeamInfo(null);
        if (currentText !== resolved.tab.content) {
          applyEditToTab(resolved.tab.id, currentText, 'delete-beam');
          if (resolved.isActive) {
            runValidation(currentText, resolved.tab.filePath || resolved.tab.title);
          }
        }
        return;
      }

      if ((type === 'surface' || type === 'triangle' || type === 'quad') && target) {
        const surfaceType = target.type || (target.nodes?.length === 4 ? 'quad' : 'triangle');
        const nodes =
          target.nodes || [target.id1, target.id2, target.id3, target.id4].filter(Boolean);
        const resolved = resolveTabForPartOrNode({
          partName: target.partName,
          nodeIds: nodes
        });
        if (!resolved?.tab) return;

        let currentText = resolved.tab.content;
        const pName = resolved.partName;

        if (surfaceType === 'quad' && nodes.length === 4) {
          const res = deleteQuadLossless(
            currentText,
            pName,
            nodes[0],
            nodes[1],
            nodes[2],
            nodes[3]
          );
          if (!res.error && res.updatedText) currentText = res.updatedText;

          if (symmetryEnabled) {
            const sym1 = getSymmetricNodeId(nodes[0]);
            const sym2 = getSymmetricNodeId(nodes[1]);
            const sym3 = getSymmetricNodeId(nodes[2]);
            const sym4 = getSymmetricNodeId(nodes[3]);
            if (sym1 && sym2 && sym3 && sym4) {
              const resSym = deleteQuadLossless(currentText, pName, sym1, sym4, sym3, sym2);
              if (!resSym.error && resSym.updatedText) currentText = resSym.updatedText;
            }
          }
        } else if (nodes.length >= 3) {
          const res = deleteTriangleLossless(currentText, pName, nodes[0], nodes[1], nodes[2]);
          if (!res.error && res.updatedText) currentText = res.updatedText;

          if (symmetryEnabled) {
            const sym1 = getSymmetricNodeId(nodes[0]);
            const sym2 = getSymmetricNodeId(nodes[1]);
            const sym3 = getSymmetricNodeId(nodes[2]);
            if (sym1 && sym2 && sym3) {
              const resSym = deleteTriangleLossless(currentText, pName, sym1, sym3, sym2);
              if (!resSym.error && resSym.updatedText) currentText = resSym.updatedText;
            }
          }
        }

        setSelectedSurfaceInfo(null);
        if (currentText !== resolved.tab.content) {
          applyEditToTab(resolved.tab.id, currentText, 'delete-surface');
          if (resolved.isActive) {
            runValidation(currentText, resolved.tab.filePath || resolved.tab.title);
          }
        }
      }
    },
    [
      activeTab,
      activeTabId,
      validationResult,
      symmetryEnabled,
      applyEditToTab,
      resolveTabForPartOrNode,
      runValidation
    ]
  );

  // Option 2 & 3: Cascading Node Renaming across all tables
  const handleRenameNode = useCallback(
    (partName, oldNodeId, newNodeId, options = {}) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab || !oldNodeId || !newNodeId || oldNodeId === newNodeId) return;

      const res = renameNodeLossless(curTab.content, partName, oldNodeId, newNodeId, {
        symmetry: options.symmetry !== undefined ? options.symmetry : symmetryEnabled,
        allParts: false
      });

      if (res.error) {
        console.error('Rename node error:', res.error);
        return;
      }

      if (res.renamedCount > 0) {
        applyDocumentEdit(res.updatedText, 'rename-node');
        setSelectedNodeId(newNodeId);
        runValidation(res.updatedText, curTab.filePath || curTab.title);
      }
    },
    [activeTab, symmetryEnabled, applyDocumentEdit, runValidation]
  );

  // Batch Node Renamer: click in 3D sequentially renames nodes based on pattern
  const handleBatchRenameNode = useCallback(
    (clickedNodeId) => {
      if (!clickedNodeId) return;
      const curTab = activeTabRef.current || activeTab;
      if (!curTab) return;

      const targetId = formatBatchNodeName(batchRenamePattern, batchRenameIndex);
      if (!targetId || targetId === clickedNodeId) {
        setBatchRenameIndex((prev) => prev + 1);
        return;
      }

      let partName = null;
      const valResult = validationResultRef.current || validationResult;
      if (valResult.parts) {
        for (const pKey of Object.keys(valResult.parts).filter((k) => k !== '__meta')) {
          const p = valResult.parts[pKey];
          if (p?.nodes && p.nodes[clickedNodeId]) {
            partName = pKey;
            break;
          }
        }
      }
      if (!partName && valResult.parts) {
        const firstPart = Object.keys(valResult.parts).find((k) => k !== '__meta');
        if (firstPart) partName = firstPart;
      }
      if (!partName) return;

      const res = renameNodeLossless(curTab.content, partName, clickedNodeId, targetId, {
        symmetry:
          symmetryEnabledRef.current !== undefined ? symmetryEnabledRef.current : symmetryEnabled,
        allParts: false
      });

      if (res.error) {
        console.error('Batch rename error:', res.error);
        return;
      }

      if (res.renamedCount > 0) {
        applyDocumentEdit(res.updatedText, 'batch-rename-node');
        setSelectedNodeId(targetId);
        setLastRenamedFeedback({
          oldId: clickedNodeId,
          newId: targetId,
          timestamp: Date.now()
        });
        setBatchRenameIndex((prev) => prev + 1);
        runValidation(res.updatedText, curTab.filePath || curTab.title);
      }
    },
    [
      activeTab,
      batchRenamePattern,
      batchRenameIndex,
      validationResult,
      symmetryEnabled,
      applyDocumentEdit,
      runValidation
    ]
  );

  // Change Beam Physics Type Losslessly (Normal, Support, Hydro, Bounded, Anisotropic, Pressured, LBeam)
  const handleChangeBeamType = useCallback(
    (partName, id1, id2, newBeamType) => {
      const resolved = resolveTabForPartOrNode({ partName, nodeIds: [id1, id2] });
      const targetTab = resolved?.tab || activeTabRef.current || activeTab;
      if (!targetTab?.content) return;

      const targetPart =
        resolved?.partName ||
        partName ||
        Object.keys(resolved?.parts || validationResultRef.current?.parts || {})[0] ||
        'main';
      const res = updateBeamTypeLossless(
        targetTab.content,
        targetPart,
        id1,
        id2,
        newBeamType,
        symmetryEnabled
      );
      if (res.error) {
        console.error('Failed to update beam type:', res.error);
        return;
      }

      if (res.updatedText) {
        applyEditToTab(targetTab.id, res.updatedText, 'change-beam-type');
        setSelectedBeamInfo((prev) =>
          prev
            ? {
                ...prev,
                beam: { ...prev.beam, beamType: newBeamType }
              }
            : null
        );
        if (targetTab.id === (activeTabIdRef.current || activeTabId)) {
          runValidation(res.updatedText, targetTab.filePath || targetTab.title);
        }
      }
    },
    [
      activeTab,
      activeTabId,
      symmetryEnabled,
      resolveTabForPartOrNode,
      applyEditToTab,
      runValidation
    ]
  );

  // Update Beam Physical Properties Losslessly (beamSpring, beamDamp, beamDeform, beamStrength, beamPrecompression)
  const handleUpdateBeamProperties = useCallback(
    (partName, id1, id2, newProps) => {
      const resolved = resolveTabForPartOrNode({ partName, nodeIds: [id1, id2] });
      const targetTab = resolved?.tab || activeTabRef.current || activeTab;
      if (!targetTab?.content) return;

      const targetPart =
        resolved?.partName ||
        partName ||
        Object.keys(resolved?.parts || validationResultRef.current?.parts || {})[0] ||
        'main';
      const res = updateBeamPropertiesLossless(
        targetTab.content,
        targetPart,
        id1,
        id2,
        newProps,
        symmetryEnabled
      );
      if (res.error) {
        console.error('Failed to update beam properties:', res.error);
        return;
      }

      if (res.updatedText) {
        applyEditToTab(targetTab.id, res.updatedText, 'update-beam-props');
        setSelectedBeamInfo((prev) =>
          prev
            ? {
                ...prev,
                beam: { ...prev.beam, ...newProps }
              }
            : null
        );
        if (targetTab.id === (activeTabIdRef.current || activeTabId)) {
          runValidation(res.updatedText, targetTab.filePath || targetTab.title);
        }
      }
    },
    [
      activeTab,
      activeTabId,
      symmetryEnabled,
      resolveTabForPartOrNode,
      applyEditToTab,
      runValidation
    ]
  );

  // Update Node Physical Properties Losslessly (nodeWeight, nodeMaterial, frictionCoef)
  const handleUpdateNodeProperties = useCallback(
    (partName, nodeId, newProps) => {
      const resolved = resolveTabForPartOrNode({ partName, nodeIds: [nodeId] });
      const targetTab = resolved?.tab || activeTabRef.current || activeTab;
      if (!targetTab?.content) return;

      const targetPart =
        resolved?.partName ||
        partName ||
        Object.keys(resolved?.parts || validationResultRef.current?.parts || {})[0] ||
        'main';
      const res = updateNodePropertiesLossless(
        targetTab.content,
        targetPart,
        nodeId,
        newProps,
        symmetryEnabled
      );
      if (res.error) {
        console.error('Failed to update node properties:', res.error);
        return;
      }

      if (res.updatedText) {
        applyEditToTab(targetTab.id, res.updatedText, 'update-node-props');
        if (targetTab.id === (activeTabIdRef.current || activeTabId)) {
          runValidation(res.updatedText, targetTab.filePath || targetTab.title);
        }
      }
    },
    [
      activeTab,
      activeTabId,
      symmetryEnabled,
      resolveTabForPartOrNode,
      applyEditToTab,
      runValidation
    ]
  );

  // Batch Update Properties Across Multiple Selected Nodes
  const handleBatchUpdateNodes = useCallback(
    (nodeIds, newProps) => {
      const curTab = activeTabRef.current || activeTab;
      if (!curTab?.content || !Array.isArray(nodeIds) || nodeIds.length === 0) return;

      const valResult = validationResultRef.current || validationResult;
      let text = curTab.content;
      let updatedCount = 0;

      for (const nodeId of nodeIds) {
        let targetPart = null;
        if (valResult?.parts) {
          for (const pKey of Object.keys(valResult.parts).filter((k) => k !== '__meta')) {
            const p = valResult.parts[pKey];
            if (p?.nodes && (p.nodes[nodeId] || p.nodes[`${pKey}_${nodeId}`])) {
              targetPart = pKey;
              break;
            }
          }
        }
        if (!targetPart) targetPart = Object.keys(valResult?.parts || {})[0] || 'main';
        const res = updateNodePropertiesLossless(
          text,
          targetPart,
          nodeId,
          newProps,
          symmetryEnabled
        );
        if (res.updatedText && !res.error) {
          text = res.updatedText;
          updatedCount++;
        }
      }

      if (updatedCount > 0 && text !== curTab.content) {
        applyDocumentEdit(text, 'batch-update-node-props');
        runValidation(text, curTab.filePath || curTab.title);
      }
    },
    [activeTab, validationResult, symmetryEnabled, applyDocumentEdit, runValidation]
  );

  // Flip Surface Normal / Invert Winding Order
  const handleFlipSurfaceNormal = useCallback(
    (surfaceInfo) => {
      if (!surfaceInfo || !surfaceInfo.nodes || !editorRef.current) return;
      const model = editorRef.current.getModel();
      if (!model) return;

      const currentText = model.getValue();
      const sectionName = surfaceInfo.type === 'quad' ? 'quads' : 'triangles';
      const res = flipSurfaceLossless(
        currentText,
        surfaceInfo.partName,
        sectionName,
        surfaceInfo.nodes,
        {
          symmetry: symmetryEnabled
        }
      );

      if (res.error) {
        console.warn('[JBeamStudio] Flip surface error:', res.error);
        return;
      }

      editorRef.current.executeEdits('flip-surface-normal', [
        {
          range: model.getFullModelRange(),
          text: res.updatedText
        }
      ]);

      const flippedNodes = [...surfaceInfo.nodes].reverse();
      setSelectedSurfaceInfo((prev) =>
        prev
          ? {
              ...prev,
              nodes: flippedNodes,
              id1: flippedNodes[0],
              id2: flippedNodes[1],
              id3: flippedNodes[2],
              id4: flippedNodes[3],
              normal: prev.normal ? [-prev.normal[0], -prev.normal[1], -prev.normal[2]] : [0, 1, 0]
            }
          : null
      );
    },
    [symmetryEnabled]
  );

  return {
    applyBatchEdits,
    applyEditToTab,
    applyDocumentEdit,
    resolveTabForPartOrNode,
    handleCommitNodeMove,
    handleAddNode,
    handleAddBeam,
    handlePrefixAllActiveNodes,
    previewAutoLinkClosestMounts,
    handleAutoLinkClosestMounts,
    handleAddTriangle,
    handleAddQuad,
    handleSubdivideBeam,
    handleQuickConnect,
    handleExtrudeNodes,
    handleDeleteSelected,
    handleRenameNode,
    handleBatchRenameNode,
    handleChangeBeamType,
    handleUpdateBeamProperties,
    handleUpdateNodeProperties,
    handleBatchUpdateNodes,
    handleFlipSurfaceNormal
  };
}
