import { useCallback } from 'react';
import { insertRowsIntoSectionLossless } from '../features/jbeam/astUpdater.js';
import {
  addPowertrainDeviceInText,
  connectPowertrainDeviceInText,
  removePowertrainDeviceInText,
  updateGearboxRatiosInText,
  generateModularPowertrainFiles
} from '../features/powertrain/powertrainParser.js';

/**
 * Manages Dedicated Mechanical Workspace interactions, code editing,
 * and powertrain/suspension authoring callbacks.
 */
export function useMechanicalWorkspace({
  tabs,
  tabsRef,
  setTabs,
  workspaceIndex,
  compositeVehicleParts,
  mechWorkspaceActivePartKey,
  mechWorkspaceOverview,
  setWorkspacePrefs,
  setCodeHoveredElement,
  setMechSelectedCategory,
  setMechSelectedItemId,
  setMechSelectedItemData,
  setMechCodeFilePath,
  setMechCodeRevealTarget,
  setMechFocusTrigger,
  setMechPickedNodes,
  isApplyingHistoryRef,
  historyManagerRef,
  bumpHistoryVersion,
  applyEditToTab,
  readPartFileContent,
  resolveOrOpenTabForPart,
  handleCreateWorkspaceFile
}) {
  const handleMechHoverItem = useCallback(
    (item) => {
      if (!item) {
        setCodeHoveredElement(null);
        return;
      }
      if (item.id1 && item.id2) {
        setCodeHoveredElement({
          type: 'beam',
          id1: item.id1,
          id2: item.id2,
          partName: item.partName
        });
      } else if (item.boundNodes && item.boundNodes.length > 0) {
        setCodeHoveredElement({
          nodes: item.boundNodes.map((id) => ({ type: 'node', id, partName: item.partName }))
        });
      } else if (item.id1) {
        setCodeHoveredElement({ type: 'node', id: item.id1, partName: item.partName });
      } else {
        setCodeHoveredElement(null);
      }
    },
    [setCodeHoveredElement]
  );

  const handleMechSelectItem = useCallback(
    (category, id, data) => {
      setMechSelectedCategory(category);
      setMechSelectedItemId(id);
      setMechSelectedItemData(data);
      if (!data) return;
      const targetPart = data.partName || mechWorkspaceActivePartKey;
      const resolvedFilePath =
        data.filePath ||
        workspaceIndex?.partsMap?.[targetPart]?.filePath ||
        compositeVehicleParts?.[targetPart]?.__filePath;
      if (resolvedFilePath) {
        setMechCodeFilePath(resolvedFilePath);
      }
      setMechFocusTrigger({
        boundNodes: data.boundNodes || null,
        id1: data.id1 || null,
        id2: data.id2 || null,
        boundMeshes: data.boundMeshes || null,
        seq: Date.now()
      });
    },
    [
      mechWorkspaceActivePartKey,
      workspaceIndex,
      compositeVehicleParts,
      setMechSelectedCategory,
      setMechSelectedItemId,
      setMechSelectedItemData,
      setMechCodeFilePath,
      setMechFocusTrigger
    ]
  );

  const handleMechFocus3D = useCallback(
    (category, item) => {
      if (!item) return;
      setMechSelectedCategory(category);
      setMechSelectedItemData(item);
      setWorkspacePrefs((prev) => ({
        ...prev,
        mechanical: {
          ...prev.mechanical,
          companionTab: 'split'
        }
      }));
      setMechFocusTrigger({
        boundNodes: item.boundNodes || null,
        id1: item.id1 || null,
        id2: item.id2 || null,
        boundMeshes: item.boundMeshes || null,
        seq: Date.now()
      });
    },
    [setMechSelectedCategory, setMechSelectedItemData, setWorkspacePrefs, setMechFocusTrigger]
  );

  const handleMechJumpToCode = useCallback(
    (category, item) => {
      if (!item) return;
      const targetName =
        category === 'device'
          ? item.name
          : category === 'part'
            ? item.partName
            : category === 'hydro'
              ? item.beamName || item.id1
              : category === 'variable'
                ? item.name
                : category === 'brakes'
                  ? item.name
                  : item.breakGroup || item.id1 || item.name;

      const targetPart = item.partName || mechWorkspaceActivePartKey;
      const resolvedFilePath =
        item.filePath ||
        workspaceIndex?.partsMap?.[targetPart]?.filePath ||
        compositeVehicleParts?.[targetPart]?.__filePath;
      const targetLine = item.__meta?.range ? item.__meta.range[0] + 1 : null;

      setWorkspacePrefs((prev) => ({
        ...prev,
        mechanical: {
          ...prev.mechanical,
          companionTab: 'split'
        }
      }));
      if (resolvedFilePath) {
        setMechCodeFilePath(resolvedFilePath);
        setMechCodeRevealTarget({
          filePath: resolvedFilePath,
          lineNumber: targetLine,
          searchToken: targetName,
          seq: Date.now()
        });
      }
    },
    [
      mechWorkspaceActivePartKey,
      workspaceIndex,
      compositeVehicleParts,
      setWorkspacePrefs,
      setMechCodeFilePath,
      setMechCodeRevealTarget
    ]
  );

  const handleMechRevealPartInCode = useCallback(
    (partName, sectionName = null, propKey = null) => {
      if (!partName) return;
      const resolvedFilePath =
        workspaceIndex?.partsMap?.[partName]?.filePath ||
        compositeVehicleParts?.[partName]?.__filePath;
      setWorkspacePrefs((prev) => ({
        ...prev,
        mechanical: {
          ...prev.mechanical,
          companionTab: 'split'
        }
      }));
      if (resolvedFilePath) {
        setMechCodeFilePath(resolvedFilePath);
        setMechCodeRevealTarget({
          filePath: resolvedFilePath,
          lineNumber: null,
          searchToken: propKey || sectionName || partName,
          seq: Date.now()
        });
      }
    },
    [
      workspaceIndex,
      compositeVehicleParts,
      setWorkspacePrefs,
      setMechCodeFilePath,
      setMechCodeRevealTarget
    ]
  );

  const handleMechChangeFileText = useCallback(
    async (filePath, newText) => {
      if (!filePath || newText === undefined) return;
      const norm = String(filePath).replace(/\\/g, '/').toLowerCase();
      const curTabs = tabsRef.current || tabs || [];
      const existing = curTabs.find(
        (t) => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm
      );
      if (existing) {
        if (existing.content === newText) return;
        if (!isApplyingHistoryRef.current && historyManagerRef.current) {
          historyManagerRef.current.recordEdit({
            tabId: existing.id,
            filePath: existing.filePath || filePath,
            beforeText: existing.content ?? '',
            afterText: newText,
            label: 'Mechanical Code Edit',
            typing: true
          });
          bumpHistoryVersion();
        }
        applyEditToTab(existing.id, newText, 'mech-code-edit', { skipHistory: true });
        return;
      }
      const beforeContent = (await readPartFileContent(filePath)) ?? '';
      const fileName = filePath.split(/[\\/]/).pop();
      const newId = `tab-mech-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTab = {
        id: newId,
        title: fileName,
        filePath,
        content: newText,
        tabType: 'code',
        isDirty: true
      };
      if (!isApplyingHistoryRef.current && historyManagerRef.current) {
        historyManagerRef.current.recordEdit({
          tabId: newId,
          filePath,
          beforeText: beforeContent,
          afterText: newText,
          label: 'Mechanical Code Edit',
          typing: true
        });
        bumpHistoryVersion();
      }
      if (
        tabsRef.current &&
        !tabsRef.current.some(
          (t) => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm
        )
      ) {
        tabsRef.current = [...tabsRef.current, newTab];
      }
      setTabs((prev) => {
        if (
          prev.some(
            (t) => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm
          )
        ) {
          return prev.map((t) =>
            t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm
              ? { ...t, content: newText, isDirty: true }
              : t
          );
        }
        return [...prev, newTab];
      });
    },
    [
      tabs,
      tabsRef,
      setTabs,
      isApplyingHistoryRef,
      historyManagerRef,
      applyEditToTab,
      readPartFileContent,
      bumpHistoryVersion
    ]
  );

  const handleMechSaveFilePath = useCallback(
    async (filePath, currentText) => {
      if (!filePath) return false;
      const norm = String(filePath).replace(/\\/g, '/').toLowerCase();
      if (window.jbeamAPI?.saveDirectFile) {
        const res = await window.jbeamAPI.saveDirectFile(filePath, currentText);
        if (res?.success) {
          setTabs((prev) =>
            prev.map((t) =>
              t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm
                ? { ...t, content: currentText, isDirty: false }
                : t
            )
          );
          return true;
        }
      }
      return false;
    },
    [setTabs]
  );

  const handleMechAddDevice = useCallback(
    async ({ type, name, inputName, inputIndex, targetPartName }) => {
      if (!type || !name) return false;
      const partKey = targetPartName || mechWorkspaceActivePartKey;
      const targetTab = await resolveOrOpenTabForPart(partKey);
      if (!targetTab) return false;
      const updatedText = addPowertrainDeviceInText(targetTab.content || '', {
        type,
        name,
        inputName: inputName || 'dummy',
        inputIndex: inputIndex ?? 1
      });
      if (updatedText && updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, updatedText, 'mech-add-device');
        if (targetTab.filePath) {
          setMechCodeFilePath(targetTab.filePath);
          setMechCodeRevealTarget({
            filePath: targetTab.filePath,
            searchToken: name,
            seq: Date.now()
          });
        }
        return true;
      }
      return false;
    },
    [
      mechWorkspaceActivePartKey,
      resolveOrOpenTabForPart,
      applyEditToTab,
      setMechCodeFilePath,
      setMechCodeRevealTarget
    ]
  );

  const handleMechConnectDevice = useCallback(
    async (deviceItem, nextInput, nextPort) => {
      if (!deviceItem?.name) return false;
      const targetPart = deviceItem.partName || mechWorkspaceActivePartKey;
      const targetTab = await resolveOrOpenTabForPart(targetPart, deviceItem.filePath);
      if (!targetTab) return false;
      const updatedText = connectPowertrainDeviceInText(
        targetTab.content || '',
        deviceItem.name,
        nextInput || 'dummy',
        nextPort ?? 1
      );
      if (updatedText && updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, updatedText, 'mech-connect-device');
        return true;
      }
      return false;
    },
    [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleMechRemoveDevice = useCallback(
    async (deviceItem) => {
      if (!deviceItem?.name) return false;
      const targetPart = deviceItem.partName || mechWorkspaceActivePartKey;
      const targetTab = await resolveOrOpenTabForPart(targetPart, deviceItem.filePath);
      if (!targetTab) return false;
      const updatedText = removePowertrainDeviceInText(targetTab.content || '', deviceItem.name);
      if (updatedText && updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, updatedText, 'mech-remove-device');
        return true;
      }
      return false;
    },
    [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleMechUpdateGearboxRatios = useCallback(
    async ({ gearboxName, partName, ratios, finalDrive }) => {
      const targetPart = partName || mechWorkspaceActivePartKey;
      const targetTab = await resolveOrOpenTabForPart(targetPart);
      if (!targetTab) return false;
      const primaryDiffName =
        (mechWorkspaceOverview?.diffSpecs || []).find((d) => d.gearRatio > 0)?.name ||
        mechWorkspaceOverview?.diffSpecs?.[0]?.name ||
        'differential_R';
      const updatedText = updateGearboxRatiosInText(
        targetTab.content || '',
        gearboxName || 'gearbox',
        ratios,
        finalDrive,
        primaryDiffName
      );
      if (updatedText && updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, updatedText, 'mech-gearbox-ratios');
        return true;
      }
      return false;
    },
    [mechWorkspaceActivePartKey, mechWorkspaceOverview, resolveOrOpenTabForPart, applyEditToTab]
  );

  const handleMechGeneratePowertrainPack = useCallback(
    async (cfg) => {
      try {
        const files = generateModularPowertrainFiles(cfg);
        if (!Array.isArray(files) || files.length === 0) return false;
        for (const f of files) {
          await handleCreateWorkspaceFile(f.fileName, f.content);
        }
        return true;
      } catch {
        return false;
      }
    },
    [handleCreateWorkspaceFile]
  );

  const handleMechAddAnchor = useCallback(
    async ({ kind, id1, id2, beamSpring, beamDamp, factor }) => {
      const targetPart = mechWorkspaceActivePartKey;
      const targetTab = await resolveOrOpenTabForPart(targetPart);
      if (!targetTab) return false;
      let sectionName = 'beams';
      let rowStr = '';
      if (kind === 'hydro') {
        sectionName = 'hydros';
        rowStr = `["${id1}", "${id2}", {"factor": ${factor ?? 0.14}, "inRate": 1.25, "outRate": 1.25}]`;
      } else if (kind === 'bounded') {
        sectionName = 'beams';
        rowStr = `["${id1}", "${id2}", {"beamType": "|BOUNDED", "beamSpring": ${beamSpring ?? 35000}, "beamDamp": ${beamDamp ?? 3500}, "longBoundRange": 0.12, "shortBoundRange": 0.12}]`;
      } else {
        sectionName = 'beams';
        rowStr = `["${id1}", "${id2}", {"breakGroup": "engine_mount", "beamSpring": ${beamSpring ?? 850000}, "beamDamp": ${beamDamp ?? 1200}, "beamDeform": 25000, "beamStrength": 75000}]`;
      }
      const res = insertRowsIntoSectionLossless(targetTab.content || '', targetPart, sectionName, [
        rowStr
      ]);
      if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, res.updatedText, `mech-add-${kind}`);
        setMechPickedNodes([]);
        return true;
      }
      return false;
    },
    [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab, setMechPickedNodes]
  );

  return {
    handleMechHoverItem,
    handleMechSelectItem,
    handleMechFocus3D,
    handleMechJumpToCode,
    handleMechRevealPartInCode,
    handleMechChangeFileText,
    handleMechSaveFilePath,
    handleMechAddDevice,
    handleMechConnectDevice,
    handleMechRemoveDevice,
    handleMechUpdateGearboxRatios,
    handleMechGeneratePowertrainPack,
    handleMechAddAnchor
  };
}
