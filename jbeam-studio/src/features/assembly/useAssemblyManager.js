import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { buildWorkspaceIndex } from './vehicleIndexer.js';
import {
  resolveAssemblyTree,
  getActiveAssembledParts,
  getAssembledPartsWithVisibility,
  buildCompositeVehicleData,
  computeAssemblyHash
} from './assemblyResolver.js';
import { collectSubtreePartNames } from './assemblyTreeUtils.js';
import { compileVehicleAsync, irToCompositeParts } from '../../domain/compiler/index.js';

/**
 * Manages multi-config vehicle assembly tabs (.pc configs), slot/variable editing,
 * composite vehicle building, and on-demand BeamNG common parts catalog merging.
 */
export function useAssemblyManager({
  workspacePath,
  workspaceIndex,
  setWorkspaceIndex,
  assemblyTabs,
  setAssemblyTabs,
  activeAssemblyTabId,
  setActiveAssemblyTabId,
  compareAssemblyTabId,
  setCompareAssemblyTabId,
  activeAssemblyTab,
  activeRootPart,
  activeSlotSelections,
  activeConfigVars,
  partVisibility,
  compositeVehicleParts,
  setCompositeVehicleParts,
  commonPartsContentRef,
  commonCatalogRef,
  commonCatalogVersion,
  setCommonCatalogVersion,
  usedCommonParts,
  setUsedCommonParts,
  commonDaeModels,
  setBeamngCommonCount,
  setBeamngCommonStatus,
  setBeamngCommonDeclinedNotice,
  unsavedAssemblyModal,
  setUnsavedAssemblyModal,
  mechRootPart,
  mechSlotOverrides,
  sysRootPart,
  sysConfigParts,
  sysPartScope,
  appSettings,
  handleUpdateAppSettings,
  viewportSource,
  setViewportSource,
  setIsolateMatchingMesh,
  visualMeshDaeText,
  visualMeshName,
  selectedDaePath,
  discoveredDaeFiles,
  handleSelectAllDiscoveredDae,
  handleSelectDiscoveredDae,
  setHighlightedSubmesh,
  setMultiSelectedNodes,
  selectedNodeId,
  setSelectedNodeId,
  selectedBeamInfo,
  setSelectedBeamInfo,
  selectedSurfaceInfo,
  setSelectedSurfaceInfo,
  readPartFileContent,
  ensureFileOpenAndJump,
  handleOpenFile
}) {
  const [isAssembling, setIsAssembling] = useState(false);

  const buildAssemblyTabFromConfig = useCallback(
    (cfg, fallbackRootPart = '') => {
      const resolvedRoot =
        cfg?.mainPartName && workspaceIndex?.partsMap?.[cfg.mainPartName]
          ? cfg.mainPartName
          : cfg?.mainPartName || fallbackRootPart || '';
      if (cfg) {
        // Support modern BeamNG .pc partsTree alongside legacy flat parts map
        const flattenedParts = {};
        const walkPartsTree = (node, prefix = '/') => {
          if (!node || typeof node !== 'object' || !node.children) return;
          for (const [slotId, child] of Object.entries(node.children)) {
            if (!child || typeof child !== 'object') continue;
            const slotPath = `${prefix}${slotId}/`;
            if (typeof child.chosenPartName === 'string') {
              flattenedParts[slotPath] = child.chosenPartName;
              if (flattenedParts[slotId] === undefined) {
                flattenedParts[slotId] = child.chosenPartName;
              }
            }
            walkPartsTree(child, slotPath);
          }
        };
        if (cfg.partsTree) walkPartsTree(cfg.partsTree);

        return {
          id: `pc-${cfg.fileName || cfg.filePath || Date.now()}`,
          configFileName: cfg.fileName || '',
          filePath: cfg.filePath || null,
          title: cfg.configurationName || cfg.fileName?.replace(/\.pc$/i, '') || 'Config',
          model: cfg.model || resolvedRoot,
          rootPart: resolvedRoot,
          slotSelections: { ...flattenedParts, ...(cfg.parts || {}) },
          configVars: { ...(cfg.vars || {}) },
          paints: Array.isArray(cfg.paints) ? cfg.paints.map((p) => ({ ...p })) : [],
          licenseName: cfg.licenseName || '',
          partVisibility: {},
          filterQuery: '',
          subTab: 'slots',
          isDirty: false
        };
      }
      return {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        configFileName: '',
        filePath: null,
        title: 'Custom Config',
        model: fallbackRootPart || '',
        rootPart: fallbackRootPart || '',
        slotSelections: {},
        configVars: {},
        paints: [],
        licenseName: '',
        partVisibility: {},
        filterQuery: '',
        subTab: 'slots',
        isDirty: true
      };
    },
    [workspaceIndex?.partsMap]
  );

  // Compute hierarchical assembly slot tree
  const assemblyTree = useMemo(() => {
    if (!activeRootPart || !workspaceIndex.partsMap[activeRootPart]) return null;
    return resolveAssemblyTree(
      activeRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      activeSlotSelections,
      new Set(),
      0,
      null,
      activeConfigVars
    );
  }, [activeRootPart, workspaceIndex, activeSlotSelections, activeConfigVars]);

  // Asynchronously build composite vehicle parts data for 3D viewport
  // Uses computeAssemblyHash fast-path so visibility-only toggles never trigger a full rebuild
  const lastAssemblyHashRef = useRef(null);
  const lastCompositeRef = useRef(null);

  useEffect(() => {
    if (!assemblyTree) {
      lastAssemblyHashRef.current = null;
      lastCompositeRef.current = null;
      setCompositeVehicleParts((prev) => (prev === null ? prev : null));
      return;
    }

    const activeParts = getAssembledPartsWithVisibility(assemblyTree, partVisibility);
    const nextHash = computeAssemblyHash(activeParts, activeConfigVars);

    if (
      lastAssemblyHashRef.current === nextHash &&
      lastCompositeRef.current &&
      typeof lastCompositeRef.current === 'object'
    ) {
      // Visibility-only update: shallow-copy top-level map and update __hidden flags in place
      const prevComposite = lastCompositeRef.current;
      const hiddenByKey = new Map();
      for (const item of activeParts) {
        if (item.partPath)
          hiddenByKey.set(`${item.partName}@${item.partPath}`, Boolean(item.hidden));
        if (!hiddenByKey.has(item.partName)) hiddenByKey.set(item.partName, Boolean(item.hidden));
      }
      const nextComposite = {};
      for (const [k, partObj] of Object.entries(prevComposite)) {
        if (!partObj || typeof partObj !== 'object') {
          nextComposite[k] = partObj;
          continue;
        }
        const byPathKey = partObj.__partPath ? `${partObj.__partName}@${partObj.__partPath}` : null;
        const hiddenVal =
          byPathKey && hiddenByKey.has(byPathKey)
            ? hiddenByKey.get(byPathKey)
            : hiddenByKey.has(partObj.__partName)
              ? hiddenByKey.get(partObj.__partName)
              : Boolean(partObj.__hidden);
        nextComposite[k] =
          partObj.__hidden === hiddenVal ? partObj : { ...partObj, __hidden: hiddenVal };
      }
      if (prevComposite.__ir) {
        Object.defineProperty(nextComposite, '__ir', {
          value: prevComposite.__ir,
          enumerable: false,
          configurable: true
        });
      }
      if (prevComposite.__mergedDicts) {
        Object.defineProperty(nextComposite, '__mergedDicts', {
          value: prevComposite.__mergedDicts,
          enumerable: false,
          configurable: true
        });
      }
      if (prevComposite.__modifierLeaks) {
        Object.defineProperty(nextComposite, '__modifierLeaks', {
          value: prevComposite.__modifierLeaks,
          enumerable: false,
          configurable: true
        });
      }
      lastCompositeRef.current = nextComposite;
      setCompositeVehicleParts(nextComposite);
      return;
    }

    let isMounted = true;
    const buildComposite = async () => {
      setIsAssembling(true);
      try {
        let composite = null;
        // Primary path: canonical EditorNG/BeamNG emit() compiler running off the main thread
        try {
          const uniquePaths = [];
          const seenFp = new Set();
          for (const ap of activeParts) {
            if (ap?.filePath && !seenFp.has(ap.filePath)) {
              seenFp.add(ap.filePath);
              uniquePaths.push(ap.filePath);
            }
          }
          const filesPayload = [];
          await Promise.all(
            uniquePaths.map(async (fp) => {
              const content = await readPartFileContent(fp);
              if (content) filesPayload.push({ path: fp, content });
            })
          );
          if (filesPayload.length > 0 && activeRootPart) {
            const { ir } = await compileVehicleAsync({
              files: filesPayload,
              config: {
                mainPartName: activeRootPart,
                parts: activeSlotSelections || {},
                vars: activeConfigVars || {}
              },
              model: activeRootPart,
              workspaceIndex,
              cacheKey: `${activeRootPart}:${nextHash}`
            });
            if (ir && ir.nodes?.length >= 0) {
              composite = irToCompositeParts(ir, partVisibility);
            }
          }
        } catch (compilerErr) {
          console.warn(
            '[AssemblyManager] Canonical compiler fallback to legacy resolver:',
            compilerErr
          );
        }

        if (!composite) {
          composite = await buildCompositeVehicleData(
            activeParts,
            readPartFileContent,
            activeConfigVars
          );
        }

        if (isMounted) {
          lastAssemblyHashRef.current = nextHash;
          lastCompositeRef.current = composite;
          setCompositeVehicleParts(composite);
        }
      } catch (err) {
        console.error('Error building composite vehicle:', err);
      } finally {
        if (isMounted) setIsAssembling(false);
      }
    };

    buildComposite();
    return () => {
      isMounted = false;
    };
  }, [
    assemblyTree,
    partVisibility,
    activeRootPart,
    activeSlotSelections,
    workspaceIndex,
    activeConfigVars,
    readPartFileContent,
    setCompositeVehicleParts
  ]);

  const updateActiveAssemblyTab = useCallback(
    (updater) => {
      setAssemblyTabs((prev) => {
        const targetId = activeAssemblyTabId || prev[0]?.id;
        if (!targetId) return prev;
        return prev.map((tab) => (tab.id === targetId ? updater(tab) : tab));
      });
    },
    [activeAssemblyTabId, setAssemblyTabs]
  );

  const serializeAssemblyTabToPc = useCallback((tab) => {
    if (!tab) return '{}';
    const payload = {
      format: 2,
      model: tab.model || tab.rootPart || '',
      mainPartName: tab.rootPart || '',
      Configuration: tab.title || 'Custom Config',
      parts: tab.slotSelections || {},
      vars: tab.configVars || {}
    };
    if (Array.isArray(tab.paints) && tab.paints.length > 0) {
      payload.paints = tab.paints;
    }
    if (tab.licenseName) {
      payload.licenseName = tab.licenseName;
    }
    return JSON.stringify(payload, null, 2);
  }, []);

  const handleSelectAssemblyTab = useCallback(
    (tabId) => {
      setActiveAssemblyTabId(tabId);
      setViewportSource('assembly');
    },
    [setActiveAssemblyTabId, setViewportSource]
  );

  const doCloseAssemblyTab = useCallback(
    (tabId) => {
      setAssemblyTabs((prev) => {
        const next = prev.filter((t) => t.id !== tabId);
        if (activeAssemblyTabId === tabId) {
          setActiveAssemblyTabId(next[0]?.id || null);
        }
        if (compareAssemblyTabId === tabId) {
          setCompareAssemblyTabId(null);
        }
        return next;
      });
    },
    [
      activeAssemblyTabId,
      compareAssemblyTabId,
      setAssemblyTabs,
      setActiveAssemblyTabId,
      setCompareAssemblyTabId
    ]
  );

  const handleCloseAssemblyTab = useCallback(
    (tabId) => {
      const target = assemblyTabs.find((t) => t.id === tabId);
      if (target?.isDirty) {
        setUnsavedAssemblyModal({ type: 'single', tabId, dirtyTabs: [target] });
        return;
      }
      doCloseAssemblyTab(tabId);
    },
    [assemblyTabs, doCloseAssemblyTab, setUnsavedAssemblyModal]
  );

  const handleCloseOtherAssemblyTabs = useCallback(
    (keepTabId) => {
      const dirtyOthers = assemblyTabs.filter((t) => t.id !== keepTabId && t.isDirty);
      if (dirtyOthers.length > 0) {
        setUnsavedAssemblyModal({ type: 'others', tabId: keepTabId, dirtyTabs: dirtyOthers });
        return;
      }
      setAssemblyTabs((prev) => prev.filter((t) => t.id === keepTabId));
      setActiveAssemblyTabId(keepTabId);
      if (compareAssemblyTabId && compareAssemblyTabId !== keepTabId) {
        setCompareAssemblyTabId(null);
      }
    },
    [
      assemblyTabs,
      compareAssemblyTabId,
      setAssemblyTabs,
      setActiveAssemblyTabId,
      setCompareAssemblyTabId,
      setUnsavedAssemblyModal
    ]
  );

  const handleCloseAllAssemblyTabs = useCallback(() => {
    const dirtyAll = assemblyTabs.filter((t) => t.isDirty);
    if (dirtyAll.length > 0) {
      setUnsavedAssemblyModal({ type: 'all', dirtyTabs: dirtyAll });
      return;
    }
    setAssemblyTabs([]);
    setActiveAssemblyTabId(null);
    setCompareAssemblyTabId(null);
  }, [
    assemblyTabs,
    setAssemblyTabs,
    setActiveAssemblyTabId,
    setCompareAssemblyTabId,
    setUnsavedAssemblyModal
  ]);

  const handleCreateNewAssemblyTab = useCallback(() => {
    const defaultRoot = activeRootPart || workspaceIndex.rootParts[0]?.partName || '';
    const newTab = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      configFileName: '',
      filePath: null,
      title: `New Config ${assemblyTabs.length + 1}`,
      model: defaultRoot,
      rootPart: defaultRoot,
      slotSelections: {},
      configVars: {},
      paints: [],
      licenseName: '',
      partVisibility: {},
      filterQuery: '',
      subTab: 'slots',
      isDirty: true
    };
    setAssemblyTabs((prev) => [...prev, newTab]);
    setActiveAssemblyTabId(newTab.id);
    setViewportSource('assembly');
  }, [
    activeRootPart,
    workspaceIndex.rootParts,
    assemblyTabs.length,
    setAssemblyTabs,
    setActiveAssemblyTabId,
    setViewportSource
  ]);

  const handleOpenAllConfigurations = useCallback(() => {
    const cfgs = workspaceIndex.configurations || [];
    if (cfgs.length === 0) return;
    const defaultRoot = workspaceIndex.rootParts[0]?.partName || '';
    setAssemblyTabs((prev) => {
      const existingFiles = new Set(prev.map((t) => t.configFileName).filter(Boolean));
      const additions = [];
      for (const cfg of cfgs) {
        if (!existingFiles.has(cfg.fileName)) {
          additions.push(buildAssemblyTabFromConfig(cfg, defaultRoot));
        }
      }
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    setViewportSource('assembly');
  }, [
    workspaceIndex.configurations,
    workspaceIndex.rootParts,
    buildAssemblyTabFromConfig,
    setAssemblyTabs,
    setViewportSource
  ]);

  const hasAutoOpenedAssemblyRef = useRef(false);
  useEffect(() => {
    hasAutoOpenedAssemblyRef.current = false;
  }, [workspacePath]);

  useEffect(() => {
    if (hasAutoOpenedAssemblyRef.current || assemblyTabs.length > 0) return;
    const cfgs = workspaceIndex.configurations || [];
    const defaultRoot = workspaceIndex.rootParts?.[0]?.partName || '';
    if (cfgs.length > 0) {
      hasAutoOpenedAssemblyRef.current = true;
      const tab = buildAssemblyTabFromConfig(cfgs[0], defaultRoot);
      setAssemblyTabs([tab]);
      setActiveAssemblyTabId(tab.id);
    } else if (defaultRoot) {
      hasAutoOpenedAssemblyRef.current = true;
      const tab = {
        ...buildAssemblyTabFromConfig(null, defaultRoot),
        title: 'Custom Config',
        isDirty: false
      };
      setAssemblyTabs([tab]);
      setActiveAssemblyTabId(tab.id);
    }
  }, [
    assemblyTabs.length,
    workspaceIndex.configurations,
    workspaceIndex.rootParts,
    buildAssemblyTabFromConfig,
    setAssemblyTabs,
    setActiveAssemblyTabId
  ]);

  const handleDuplicateAssemblyTab = useCallback(
    (tabId) => {
      const source = assemblyTabs.find((t) => t.id === tabId) || activeAssemblyTab;
      if (!source) return;
      const copyTab = {
        ...source,
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        configFileName: '',
        filePath: null,
        title: `${source.title} (Copy)`,
        slotSelections: { ...(source.slotSelections || {}) },
        configVars: { ...(source.configVars || {}) },
        partVisibility: { ...(source.partVisibility || {}) },
        isDirty: true
      };
      setAssemblyTabs((prev) => [...prev, copyTab]);
      setActiveAssemblyTabId(copyTab.id);
    },
    [assemblyTabs, activeAssemblyTab, setAssemblyTabs, setActiveAssemblyTabId]
  );

  const handleRevertAssemblyTab = useCallback(
    (tabId) => {
      const target = assemblyTabs.find((t) => t.id === tabId) || activeAssemblyTab;
      if (!target || !target.configFileName) return;
      const orig = workspaceIndex.configurations.find((c) => c.fileName === target.configFileName);
      if (!orig) return;
      setAssemblyTabs((prev) =>
        prev.map((t) =>
          t.id === target.id
            ? {
                ...t,
                title: orig.configurationName || orig.fileName.replace(/\.pc$/i, ''),
                model: orig.model || t.rootPart,
                rootPart:
                  orig.mainPartName && workspaceIndex.partsMap[orig.mainPartName]
                    ? orig.mainPartName
                    : t.rootPart,
                slotSelections: { ...(orig.parts || {}) },
                configVars: { ...(orig.vars || {}) },
                paints: Array.isArray(orig.paints) ? orig.paints.map((p) => ({ ...p })) : [],
                licenseName: orig.licenseName || '',
                isDirty: false
              }
            : t
        )
      );
    },
    [
      assemblyTabs,
      activeAssemblyTab,
      workspaceIndex.configurations,
      workspaceIndex.partsMap,
      setAssemblyTabs
    ]
  );

  const handleSaveAssemblyTab = useCallback(
    async (tabId, forceSaveAs = false) => {
      const target = assemblyTabs.find((t) => t.id === tabId) || activeAssemblyTab;
      if (!target) return;
      const content = serializeAssemblyTabToPc(target);
      const defaultName =
        target.configFileName ||
        `${(target.title || 'custom_config').toLowerCase().replace(/[^a-z0-9_-]+/g, '_')}.pc`;

      try {
        let savedPath = target.filePath;
        let savedFileName = target.configFileName || defaultName;

        if (!forceSaveAs && target.filePath && window.jbeamAPI?.saveDirectFile) {
          const res = await window.jbeamAPI.saveDirectFile(target.filePath, content);
          if (!res?.success) return;
        } else if (window.jbeamAPI?.saveFileDialog) {
          const suggestedPath =
            target.filePath || (workspacePath ? `${workspacePath}/${defaultName}` : defaultName);
          const res = await window.jbeamAPI.saveFileDialog(content, suggestedPath);
          if (!res || res.canceled || !res.filePath) return;
          savedPath = res.filePath;
          savedFileName = res.fileName || res.filePath.split(/[\\/]/).pop();
        } else {
          const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = defaultName;
          a.click();
          URL.revokeObjectURL(url);
        }

        setAssemblyTabs((prev) =>
          prev.map((t) =>
            t.id === target.id
              ? {
                  ...t,
                  filePath: savedPath,
                  configFileName: savedFileName,
                  isDirty: false
                }
              : t
          )
        );

        setWorkspaceIndex((prev) => {
          const updatedCfg = {
            fileName: savedFileName,
            filePath: savedPath || savedFileName,
            configurationName: target.title || savedFileName.replace(/\.pc$/i, ''),
            model: target.model || target.rootPart || '',
            mainPartName: target.rootPart || '',
            parts: { ...(target.slotSelections || {}) },
            vars: { ...(target.configVars || {}) }
          };
          const exists = prev.configurations.some((c) => c.fileName === savedFileName);
          const nextConfigs = exists
            ? prev.configurations.map((c) => (c.fileName === savedFileName ? updatedCfg : c))
            : [...prev.configurations, updatedCfg].sort((a, b) =>
                a.configurationName.localeCompare(b.configurationName)
              );
          return { ...prev, configurations: nextConfigs };
        });
      } catch (err) {
        console.error('Error saving .pc configuration:', err);
      }
    },
    [
      assemblyTabs,
      activeAssemblyTab,
      serializeAssemblyTabToPc,
      workspacePath,
      setAssemblyTabs,
      setWorkspaceIndex
    ]
  );

  const handleSelectConfiguration = (cfgFileName) => {
    if (!cfgFileName) {
      handleCreateNewAssemblyTab();
      return;
    }
    const cfg = workspaceIndex.configurations.find((c) => c.fileName === cfgFileName);
    if (cfg) {
      const existing = assemblyTabs.find((t) => t.configFileName === cfg.fileName);
      if (existing) {
        setActiveAssemblyTabId(existing.id);
      } else {
        const newTab = buildAssemblyTabFromConfig(
          cfg,
          activeRootPart || workspaceIndex.rootParts[0]?.partName || ''
        );
        setAssemblyTabs((prev) => [...prev, newTab]);
        setActiveAssemblyTabId(newTab.id);
      }
      setViewportSource('assembly');
      setIsolateMatchingMesh(true);

      if (discoveredDaeFiles && discoveredDaeFiles.length > 1) {
        if (!visualMeshName || !visualMeshName.startsWith('All Project Models')) {
          handleSelectAllDiscoveredDae();
        }
      } else if (discoveredDaeFiles && discoveredDaeFiles.length === 1 && !visualMeshDaeText) {
        handleSelectDiscoveredDae(discoveredDaeFiles[0].path);
      }
    }
  };

  const handleSelectRootPart = (rootName) => {
    if (assemblyTabs.length === 0) {
      const tab = buildAssemblyTabFromConfig(null, rootName);
      setAssemblyTabs([tab]);
      setActiveAssemblyTabId(tab.id);
      return;
    }
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      rootPart: rootName,
      model: tab.model || rootName,
      slotSelections: {},
      isDirty: true
    }));
  };

  const handleSelectPartForSlot = (slotName, chosenPart) => {
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      slotSelections: {
        ...(tab.slotSelections || {}),
        [slotName]: chosenPart === 'none' ? '' : chosenPart
      },
      isDirty: true
    }));
  };

  const handleTogglePartVisibility = (partName) => {
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      partVisibility: {
        ...(tab.partVisibility || {}),
        [partName]: tab.partVisibility?.[partName] === false ? true : false
      }
    }));
  };

  const handleToggleAllVisibility = (visible) => {
    if (!assemblyTree) return;
    const all = getActiveAssembledParts(assemblyTree, {});
    const updated = {};
    for (const p of all) {
      updated[p.partName] = visible;
    }
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      partVisibility: updated
    }));
  };

  const handleSoloAssemblyPart = (targetPartName) => {
    if (!assemblyTree || !targetPartName) return;
    const all = getActiveAssembledParts(assemblyTree, {});
    const updated = {};
    for (const p of all) {
      updated[p.partName] = p.partName === targetPartName;
    }
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      partVisibility: updated
    }));
  };

  const handleUpdateAssemblyVar = (varName, value) => {
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      configVars: {
        ...(tab.configVars || {}),
        [varName]: value
      },
      isDirty: true
    }));
  };

  const handleResetAssemblyVars = (varNames = null) => {
    updateActiveAssemblyTab((tab) => {
      if (!varNames) {
        return { ...tab, configVars: {}, isDirty: true };
      }
      const nextVars = { ...(tab.configVars || {}) };
      for (const vn of varNames) {
        delete nextVars[vn];
      }
      return { ...tab, configVars: nextVars, isDirty: true };
    });
  };

  const handleUpdateAssemblyTabMeta = (patch) => {
    const marksDirty =
      patch.title !== undefined || patch.paints !== undefined || patch.licenseName !== undefined;
    updateActiveAssemblyTab((tab) => ({
      ...tab,
      ...patch,
      isDirty: marksDirty ? true : tab.isDirty
    }));
  };

  const handleCopySlotsToTab = useCallback(
    (targetTabId, slotPatch) => {
      if (!targetTabId || !slotPatch) return;
      setAssemblyTabs((prev) =>
        prev.map((tab) =>
          tab.id === targetTabId
            ? {
                ...tab,
                slotSelections: {
                  ...(tab.slotSelections || {}),
                  ...slotPatch
                },
                isDirty: true
              }
            : tab
        )
      );
    },
    [setAssemblyTabs]
  );

  const handleCopyVarsToTab = useCallback(
    (targetTabId, varsPatch) => {
      if (!targetTabId || !varsPatch) return;
      setAssemblyTabs((prev) =>
        prev.map((tab) =>
          tab.id === targetTabId
            ? {
                ...tab,
                configVars: {
                  ...(tab.configVars || {}),
                  ...varsPatch
                },
                isDirty: true
              }
            : tab
        )
      );
    },
    [setAssemblyTabs]
  );

  const loadAndMergeCommonParts = useCallback(
    async (gamePath) => {
      if (!gamePath) return;
      if (!window.jbeamAPI?.scanBeamngCommon) {
        setBeamngCommonStatus({
          state: 'error',
          message: window.jbeamAPI?.isElectron
            ? 'Please restart JBeam.editor desktop app once to activate the BeamNG Common Parts reader.'
            : 'BeamNG Common Parts access requires the JBeam.editor desktop app.'
        });
        return;
      }
      setBeamngCommonStatus({
        state: 'loading',
        message: 'Indexing BeamNG common parts catalog...'
      });
      try {
        const res = await window.jbeamAPI.scanBeamngCommon(gamePath);
        if (!res?.success || !Array.isArray(res.files) || res.files.length === 0) {
          setBeamngCommonStatus({
            state: 'error',
            message:
              res?.error ||
              'No common .jbeam parts found in the selected folder. Point to your BeamNG.drive install folder or content/vehicles.'
          });
          return;
        }

        const commonIndex = buildWorkspaceIndex(res.files);
        const slimPartsMap = {};
        for (const [pName, pDesc] of Object.entries(commonIndex.partsMap || {})) {
          slimPartsMap[pName] = {
            partName: pDesc.partName,
            filePath: pDesc.filePath,
            slotType: pDesc.slotType,
            slotTypes: pDesc.slotTypes,
            slots: pDesc.slots,
            nodeCount: pDesc.nodeCount,
            beamCount: pDesc.beamCount,
            triCount: pDesc.triCount
          };
        }
        commonCatalogRef.current = { partsMap: slimPartsMap };
        setCommonCatalogVersion((v) => v + 1);
        setBeamngCommonStatus({
          state: 'loaded',
          message: `Common catalog ready (${Object.keys(slimPartsMap).length} parts indexed for on-demand load)`
        });
      } catch (err) {
        console.warn('[BeamNGCommon] Failed to load common parts:', err);
        setBeamngCommonStatus({
          state: 'error',
          message: err.message || 'Failed to read BeamNG common parts.'
        });
      }
    },
    [commonCatalogRef, setCommonCatalogVersion, setBeamngCommonStatus]
  );

  useEffect(() => {
    if (
      appSettings.beamngCommonAccess === 'granted' &&
      appSettings.beamngGamePath &&
      workspacePath
    ) {
      loadAndMergeCommonParts(appSettings.beamngGamePath);
    } else if (appSettings.beamngCommonAccess !== 'granted') {
      commonPartsContentRef.current = {};
      commonCatalogRef.current = { partsMap: {} };
      setCommonCatalogVersion((v) => v + 1);
      setUsedCommonParts([]);
      setBeamngCommonCount(0);
      setBeamngCommonStatus({ state: 'idle', message: '' });
    }
  }, [
    appSettings.beamngCommonAccess,
    appSettings.beamngGamePath,
    workspacePath,
    loadAndMergeCommonParts,
    commonPartsContentRef,
    commonCatalogRef,
    setCommonCatalogVersion,
    setUsedCommonParts,
    setBeamngCommonCount,
    setBeamngCommonStatus
  ]);

  useEffect(() => {
    const catalog = commonCatalogRef.current;
    const catalogParts = catalog?.partsMap || {};
    const hasCatalog =
      Object.keys(catalogParts).length > 0 && appSettings.beamngCommonAccess === 'granted';

    let computedUsedList = [];

    setWorkspaceIndex((prev) => {
      const modPartsMap = {};
      for (const [k, v] of Object.entries(prev.partsMap || {})) {
        if (!v?.isCommonPart) modPartsMap[k] = v;
      }
      const modSlotTypeMap = {};
      for (const [st, list] of Object.entries(prev.slotTypeMap || {})) {
        const filtered = (list || []).filter((x) => !x?.isCommonPart);
        if (filtered.length > 0) modSlotTypeMap[st] = filtered;
      }

      if (
        !hasCatalog ||
        (!activeRootPart && !mechRootPart && Object.keys(modPartsMap).length === 0)
      ) {
        commonPartsContentRef.current = {};
        if (Object.keys(modPartsMap).length === Object.keys(prev.partsMap || {}).length) {
          return prev;
        }
        return { ...prev, partsMap: modPartsMap, slotTypeMap: modSlotTypeMap };
      }

      const neededCommon = {};
      const usedList = [];
      const visited = new Set();

      const recordCommon = (chosen, slotName) => {
        if (!chosen || chosen === 'none' || typeof chosen !== 'string') return;
        if (!modPartsMap[chosen] && catalogParts[chosen] && !neededCommon[chosen]) {
          neededCommon[chosen] = { ...catalogParts[chosen], isCommonPart: true };
          usedList.push({
            partName: chosen,
            slotName: slotName || chosen,
            slotType: catalogParts[chosen].slotType || '',
            filePath: catalogParts[chosen].filePath
          });
        }
      };

      function walkSlots(partName, selections, pathPrefix = '/') {
        if (
          !partName ||
          visited.has(`${partName}::${pathPrefix}::${selections === mechSlotOverrides ? 'm' : 'a'}`)
        )
          return;
        visited.add(`${partName}::${pathPrefix}::${selections === mechSlotOverrides ? 'm' : 'a'}`);
        const partInfo = modPartsMap[partName] || catalogParts[partName];
        if (!partInfo) return;

        for (const slot of partInfo.slots || []) {
          const slotPath = `${pathPrefix}${slot.name}/`;
          let chosen = selections?.[slotPath];
          if (chosen === undefined) chosen = selections?.[slot.name];
          if (chosen === undefined) chosen = slot.default;
          if (
            !chosen ||
            chosen === 'none' ||
            (typeof chosen === 'string' && chosen.startsWith('$='))
          )
            continue;

          recordCommon(chosen, slot.name);
          walkSlots(chosen, selections, slotPath);
        }
      }

      if (activeRootPart) walkSlots(activeRootPart, activeSlotSelections);
      if (mechRootPart) walkSlots(mechRootPart, mechSlotOverrides);
      if (sysRootPart) walkSlots(sysRootPart, sysConfigParts);
      if (!activeRootPart || sysPartScope === 'all') {
        for (const pInfo of Object.values(modPartsMap)) {
          for (const slot of pInfo?.slots || []) {
            if (slot?.default && !slot.default.startsWith('$=')) {
              recordCommon(slot.default, slot.name);
              walkSlots(slot.default, mechSlotOverrides);
            }
          }
        }
      }
      computedUsedList = usedList;

      const neededPaths = new Set(usedList.map((item) => item.filePath).filter(Boolean));
      for (const cachedPath of Object.keys(commonPartsContentRef.current)) {
        if (!neededPaths.has(cachedPath)) {
          delete commonPartsContentRef.current[cachedPath];
        }
      }

      const mergedParts = { ...modPartsMap, ...neededCommon };
      const mergedSlotTypes = { ...modSlotTypeMap };
      for (const pDesc of Object.values(neededCommon)) {
        const types =
          pDesc.slotTypes && pDesc.slotTypes.length > 0
            ? pDesc.slotTypes
            : [pDesc.slotType || 'main'];
        for (const st of types) {
          if (!mergedSlotTypes[st]) mergedSlotTypes[st] = [];
          if (!mergedSlotTypes[st].some((x) => x.partName === pDesc.partName)) {
            mergedSlotTypes[st] = [...mergedSlotTypes[st], pDesc];
          }
        }
      }

      return { ...prev, partsMap: mergedParts, slotTypeMap: mergedSlotTypes };
    });

    setUsedCommonParts((prev) => {
      if (
        prev.length === computedUsedList.length &&
        prev.every(
          (p, i) =>
            p.partName === computedUsedList[i].partName &&
            p.slotName === computedUsedList[i].slotName
        )
      ) {
        return prev;
      }
      return computedUsedList;
    });
    setBeamngCommonCount(computedUsedList.length);
  }, [
    activeRootPart,
    activeSlotSelections,
    mechRootPart,
    mechSlotOverrides,
    sysRootPart,
    sysConfigParts,
    sysPartScope,
    commonCatalogVersion,
    appSettings.beamngCommonAccess,
    commonCatalogRef,
    commonPartsContentRef,
    setWorkspaceIndex,
    setUsedCommonParts,
    setBeamngCommonCount
  ]);

  const usedCommonDaeDirsKey = useMemo(() => {
    if (!usedCommonParts || usedCommonParts.length === 0) return '';
    const dirs = Array.from(
      new Set(
        usedCommonParts
          .map((p) => {
            const fp = String(p.filePath || '').replace(/\\/g, '/');
            const idx = fp.lastIndexOf('/');
            return idx > 0 ? fp.slice(0, idx) : '';
          })
          .filter(Boolean)
      )
    ).sort();
    return dirs.join('|');
  }, [usedCommonParts]);

  const effectiveVisualMeshDaeText = useMemo(() => {
    if (!commonDaeModels || commonDaeModels.length === 0) {
      return visualMeshDaeText;
    }
    const baseList = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText
      : typeof visualMeshDaeText === 'string' && visualMeshDaeText.length > 0
        ? [
            {
              fileName: visualMeshName || 'vehicle.dae',
              path: selectedDaePath || 'vehicle.dae',
              content: visualMeshDaeText
            }
          ]
        : viewportSource === 'assembly'
          ? []
          : null;

    if (!baseList) return visualMeshDaeText;
    const seen = new Set(baseList.map((m) => m.path || m.fileName));
    const extras = commonDaeModels.filter((m) => !seen.has(m.path || m.fileName));
    return extras.length > 0 ? [...baseList, ...extras] : baseList;
  }, [visualMeshDaeText, visualMeshName, selectedDaePath, commonDaeModels, viewportSource]);

  const handleGrantBeamngCommonAccess = useCallback(async () => {
    try {
      let targetPath = '';
      const picker = window.jbeamAPI?.pickBeamngFolder || window.jbeamAPI?.openFolderDialog;
      if (picker) {
        const res = await picker();
        if (!res?.canceled && res?.folderPath) {
          targetPath = res.folderPath;
        }
      }
      if (targetPath) {
        setBeamngCommonDeclinedNotice(false);
        handleUpdateAppSettings({
          ...appSettings,
          beamngCommonAccess: 'granted',
          beamngGamePath: targetPath
        });
      } else if (!window.jbeamAPI?.scanBeamngCommon) {
        setBeamngCommonStatus({
          state: 'error',
          message: window.jbeamAPI?.isElectron
            ? 'Please restart JBeam.editor desktop app once to activate the BeamNG Common Parts reader.'
            : 'BeamNG Common Parts access requires the JBeam.editor desktop app.'
        });
      }
    } catch (err) {
      console.warn('[BeamNGCommon] Error granting access:', err);
      setBeamngCommonStatus({
        state: 'error',
        message: err.message || 'Error selecting BeamNG folder.'
      });
    }
  }, [appSettings, handleUpdateAppSettings, setBeamngCommonDeclinedNotice, setBeamngCommonStatus]);

  const handleDenyBeamngCommonAccess = useCallback(() => {
    handleUpdateAppSettings({
      ...appSettings,
      beamngCommonAccess: 'denied'
    });
    setBeamngCommonDeclinedNotice(true);
  }, [appSettings, handleUpdateAppSettings, setBeamngCommonDeclinedNotice]);

  const handleOpenPartInEditor = (filePath) => {
    if (filePath) {
      handleOpenFile(filePath);
    }
  };

  const handleSaveAllAssemblyTabs = useCallback(async () => {
    const dirty = assemblyTabs.filter((t) => t.isDirty);
    for (const t of dirty) {
      await handleSaveAssemblyTab(t.id, false);
    }
  }, [assemblyTabs, handleSaveAssemblyTab]);

  const handleConfirmSaveAssemblyClose = useCallback(async () => {
    if (!unsavedAssemblyModal) return;
    const modal = unsavedAssemblyModal;
    setUnsavedAssemblyModal(null);
    for (const dt of modal.dirtyTabs) {
      await handleSaveAssemblyTab(dt.id, false);
    }
    if (modal.type === 'single') {
      doCloseAssemblyTab(modal.tabId);
    } else if (modal.type === 'others') {
      setAssemblyTabs((prev) => prev.filter((t) => t.id === modal.tabId));
      setActiveAssemblyTabId(modal.tabId);
      if (compareAssemblyTabId && compareAssemblyTabId !== modal.tabId)
        setCompareAssemblyTabId(null);
    } else if (modal.type === 'all') {
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
    }
  }, [
    unsavedAssemblyModal,
    setUnsavedAssemblyModal,
    handleSaveAssemblyTab,
    doCloseAssemblyTab,
    compareAssemblyTabId,
    setAssemblyTabs,
    setActiveAssemblyTabId,
    setCompareAssemblyTabId
  ]);

  const handleDiscardAssemblyClose = useCallback(() => {
    if (!unsavedAssemblyModal) return;
    const modal = unsavedAssemblyModal;
    setUnsavedAssemblyModal(null);
    if (modal.type === 'single') {
      doCloseAssemblyTab(modal.tabId);
    } else if (modal.type === 'others') {
      setAssemblyTabs((prev) => prev.filter((t) => t.id === modal.tabId));
      setActiveAssemblyTabId(modal.tabId);
      if (compareAssemblyTabId && compareAssemblyTabId !== modal.tabId)
        setCompareAssemblyTabId(null);
    } else if (modal.type === 'all') {
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
    }
  }, [
    unsavedAssemblyModal,
    setUnsavedAssemblyModal,
    doCloseAssemblyTab,
    compareAssemblyTabId,
    setAssemblyTabs,
    setActiveAssemblyTabId,
    setCompareAssemblyTabId
  ]);

  const handlePruneDefaultSlots = useCallback(() => {
    if (!assemblyTree) return;
    const defaultMatches = new Set();
    function walk(node) {
      if (!node) return;
      for (const s of node.slots || []) {
        const chosen = s.isNone ? '' : s.chosenPart || '';
        if (s.slotName && chosen && chosen === (s.defaultPart || '')) {
          defaultMatches.add(s.slotName);
        }
        if (s.child) walk(s.child);
      }
    }
    walk(assemblyTree);
    if (defaultMatches.size === 0) return;

    updateActiveAssemblyTab((tab) => {
      const next = { ...(tab.slotSelections || {}) };
      let changed = false;
      for (const sName of defaultMatches) {
        if (Object.prototype.hasOwnProperty.call(next, sName)) {
          delete next[sName];
          changed = true;
        }
      }
      return changed ? { ...tab, slotSelections: next, isDirty: true } : tab;
    });
  }, [assemblyTree, updateActiveAssemblyTab]);

  const handleJumpToSlotDeclaration = useCallback(
    (parentFilePath, slotName) => {
      if (!parentFilePath || !slotName) return;
      ensureFileOpenAndJump(parentFilePath, null, `"${slotName}"`);
    },
    [ensureFileOpenAndJump]
  );

  const [hoveredAssemblyPart, setHoveredAssemblyPart] = useState(null);

  const handleHoverAssemblyPart = useCallback(
    (partName) => {
      setHoveredAssemblyPart(partName || null);
      if (!partName || !compositeVehicleParts?.[partName]) {
        setHighlightedSubmesh(null);
        return;
      }
      const pData = compositeVehicleParts[partName];
      const fbs = Array.isArray(pData.flexbodies) ? pData.flexbodies : [];
      const firstFb = fbs[0];
      const fbName = typeof firstFb === 'string' ? firstFb : firstFb?.mesh || firstFb?.name || null;
      setHighlightedSubmesh(fbName || null);
    },
    [compositeVehicleParts, setHighlightedSubmesh]
  );

  const handleSelectAssemblyPartIn3D = useCallback(
    (partName) => {
      if (!partName || !compositeVehicleParts?.[partName]) return;
      const pData = compositeVehicleParts[partName];
      const nodeIds = pData.nodes ? Object.keys(pData.nodes).filter((k) => k !== '__meta') : [];
      if (nodeIds.length > 0) {
        setMultiSelectedNodes(nodeIds);
        setSelectedNodeId(nodeIds[0]);
        setSelectedBeamInfo(null);
        setSelectedSurfaceInfo(null);
      }
      setViewportSource('assembly');
    },
    [
      compositeVehicleParts,
      setMultiSelectedNodes,
      setSelectedNodeId,
      setSelectedBeamInfo,
      setSelectedSurfaceInfo,
      setViewportSource
    ]
  );

  const selectedPartIn3D = useMemo(() => {
    if (viewportSource !== 'assembly' || !compositeVehicleParts) return null;
    if (selectedBeamInfo?.__partName) return selectedBeamInfo.__partName;
    if (selectedSurfaceInfo?.__partName) return selectedSurfaceInfo.__partName;
    if (selectedNodeId) {
      for (const [pName, pData] of Object.entries(compositeVehicleParts)) {
        if (pData?.nodes?.[selectedNodeId]) return pName;
      }
    }
    return null;
  }, [
    viewportSource,
    compositeVehicleParts,
    selectedNodeId,
    selectedBeamInfo,
    selectedSurfaceInfo
  ]);

  const focusedSubtreeMeshes = useMemo(() => {
    const focusPart = hoveredAssemblyPart || selectedPartIn3D;
    if (viewportSource !== 'assembly' || !focusPart || !compositeVehicleParts) return null;
    const subtreePartNames = collectSubtreePartNames(assemblyTree, focusPart);
    const meshes = new Set();
    for (const pName of subtreePartNames) {
      const pData = compositeVehicleParts[pName];
      if (!pData || !Array.isArray(pData.flexbodies)) continue;
      for (const fb of pData.flexbodies) {
        const mName = typeof fb === 'string' ? fb : fb?.mesh || fb?.name || '';
        if (mName && typeof mName === 'string') meshes.add(mName.trim());
      }
    }
    return meshes.size > 0 ? [...meshes] : null;
  }, [viewportSource, hoveredAssemblyPart, selectedPartIn3D, assemblyTree, compositeVehicleParts]);

  const commonPartsBySlotType = useMemo(() => {
    if (appSettings.beamngCommonAccess !== 'granted') return {};
    const catalogParts = commonCatalogRef.current?.partsMap || {};
    const map = {};
    for (const pDesc of Object.values(catalogParts)) {
      const st = pDesc.slotType || 'main';
      if (!map[st]) map[st] = [];
      map[st].push(pDesc.partName);
    }
    return map;
  }, [commonCatalogVersion, appSettings.beamngCommonAccess, commonCatalogRef]);

  return {
    isAssembling,
    buildAssemblyTabFromConfig,
    serializeAssemblyTabToPc,
    assemblyTree,
    updateActiveAssemblyTab,
    handleSelectAssemblyTab,
    handleCloseAssemblyTab,
    handleCloseOtherAssemblyTabs,
    handleCloseAllAssemblyTabs,
    handleCreateNewAssemblyTab,
    handleOpenAllConfigurations,
    handleDuplicateAssemblyTab,
    handleRevertAssemblyTab,
    handleSaveAssemblyTab,
    handleSelectConfiguration,
    handleSelectRootPart,
    handleSelectPartForSlot,
    handleTogglePartVisibility,
    handleToggleAllVisibility,
    handleSoloAssemblyPart,
    handleUpdateAssemblyVar,
    handleResetAssemblyVars,
    handleUpdateAssemblyTabMeta,
    handleCopySlotsToTab,
    handleCopyVarsToTab,
    usedCommonDaeDirsKey,
    effectiveVisualMeshDaeText,
    handleGrantBeamngCommonAccess,
    handleDenyBeamngCommonAccess,
    handleOpenPartInEditor,
    handleSaveAllAssemblyTabs,
    handleConfirmSaveAssemblyClose,
    handleDiscardAssemblyClose,
    handlePruneDefaultSlots,
    handleJumpToSlotDeclaration,
    handleHoverAssemblyPart,
    handleSelectAssemblyPartIn3D,
    selectedPartIn3D,
    focusedSubtreeMeshes,
    commonPartsBySlotType
  };
}
