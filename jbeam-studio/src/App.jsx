import React, { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

// Configure Monaco Environment for local web worker support
if (typeof window !== 'undefined') {
  window.MonacoEnvironment = {
    getWorker() {
      // Fallback worker blob to eliminate CSP and worker resolution warnings
      const blob = new Blob([`self.onmessage = function () {};`], { type: 'application/javascript' });
      return new Worker(URL.createObjectURL(blob));
    }
  };
}

loader.config({ monaco });

// JBeam Language & AST
import { registerJBeamLanguage, JBEAM_LANGUAGE_ID, setSymmetryGetter } from './features/jbeam/monacoJBeam.js';
import { validateJBeamDocument } from './features/jbeam/jbeamValidator.js';
import { updateBeamPropertiesLossless, getPartPrefix } from './features/jbeam/astUpdater.js';
import { resolveHoveredJBeamElement, resolveElementsInLineRange } from './features/jbeam/hoverProvider.js';

// Live BeamNG Simulation Socket Bridge
import {
  initSimConnection,
  toggleSimConnection,
  reloadActiveVehicle,
  selectNodesInSim,
  subscribeSimStatus
} from './features/sim/simConnection.js';

// Components
import Toolbar from './components/Toolbar.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import EditorTabs from './components/EditorTabs.jsx';
import AppBrandName from './components/AppBrandName.jsx';
import StatusBar from './components/StatusBar.jsx';
import ProjectExplorer from './features/explorer/ProjectExplorer.jsx';
import StructureTree from './features/explorer/StructureTree.jsx';
import ElementInspector from './features/inspector/ElementInspector.jsx';
import ProblemsPanel from './features/problems/ProblemsPanel.jsx';
import JBeamViewport from './features/viewport/JBeamViewport.jsx';
import {
  FolderIcon,
  FilePlusIcon,
  AssemblyIcon,
  CubeIcon,
  CloseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InspectorIcon,
  StructureIcon
} from './components/Icons.jsx';

// Vehicle Assembly & Slot Management
import { buildWorkspaceIndex } from './features/assembly/vehicleIndexer.js';
import {
  resolveAssemblyTree,
  getActiveAssembledParts,
  buildCompositeVehicleData
} from './features/assembly/assemblyResolver.js';
import AssemblyManager from './features/assembly/AssemblyManager.jsx';
import NewVehicleModal from './features/templates/NewVehicleModal.jsx';
import { DaeMeshPanel } from './features/meshes/DaeMeshPanel.jsx';

// Studio Tools (Blueprints, OBJ Converter & Dedicated Mechanical Workspace)
import { DEFAULT_BLUEPRINT_CONFIG } from './features/viewport/blueprintManager.js';
import { BlueprintOverlayModal } from './features/viewport/BlueprintOverlayModal.jsx';
import { ObjConverterModal } from './features/jbeam/ObjConverterModal.jsx';
import { MechanicalWorkspace } from './features/mechanical/MechanicalWorkspace.jsx';
import { MechanicalBottomDock } from './features/mechanical/MechanicalBottomDock.jsx';
import { extractMechanicalOverview } from './features/mechanical/mechanicalExtractor.js';
import { DetachedViewportApp } from './features/viewport/DetachedViewportApp.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import BetaCautionModal from './components/BetaCautionModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { loadAppSettings, saveAppSettings, loadLayoutPrefs, saveLayoutPrefs } from './utils/appSettings.js';
import GlobalTooltip from './components/GlobalTooltip.jsx';
import { useJBeamValidation } from './hooks/useJBeamValidation.js';
import { useSelectionState } from './hooks/useSelectionState.js';
import { useTabManagement } from './hooks/useTabManagement.js';
import { useElectronMenu } from './hooks/useElectronMenu.js';
import { useJBeamEditing } from './hooks/useJBeamEditing.js';
import { useViewportSync } from './hooks/useViewportSync.js';
import {
  loadSavedWorkspacePath,
  saveWorkspacePath,
  isBetaCautionSuppressed,
  setBetaCautionSuppressed
} from './infrastructure/sessionStorage.js';

export const APP_VERSION = 'v0.4Beta';

const UNTITLED_JBEAM = `{
  "part_name": {
    "information": {
      "authors": "Modder",
      "name": "Untitled Part"
    },
    "slotType": "main",
    "nodes": [
      ["id", "posX", "posY", "posZ"],
      {"nodeWeight": 5.0},
      {"frictionCoef": 0.5},
      {"nodeMaterial": "|NM_METAL"},
      {"group": "main_body"}
    ],
    "beams": [
      ["id1:", "id2:"],
      {"beamPrecompression": 1, "beamType": "|NORMAL", "beamLongBound": 1, "beamShortBound": 1},
      {"beamSpring": 1501000, "beamDamp": 120},
      {"beamDeform": 35000, "beamStrength": "FLT_MAX"}
    ],
    "triangles": [
      ["id1:", "id2:", "id3:"],
      {"groundModel": "metal"},
      {"dragCoef": 1.0}
    ]
  }
}`;

const DEFAULT_SAMPLE_JBEAM = UNTITLED_JBEAM;

function createUntitledTab() {
  return {
    id: 'tab-untitled',
    title: 'untitled.jbeam',
    filePath: null,
    content: UNTITLED_JBEAM,
    isDirty: false
  };
}

export const EMPTY_ASSEMBLY_MAP = {};

function App() {
  const isDetachedWindowRoute = typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('view') === 'viewport-detached';

  if (isDetachedWindowRoute) {
    return (
      <ErrorBoundary title="3D Viewport Window Error">
        <DetachedViewportApp />
      </ErrorBoundary>
    );
  }

  // Auto-Update Notification State
  const [updateInfo, setUpdateInfo] = useState(null);

  useEffect(() => {
    if (!window.jbeamAPI?.onUpdateAvailable) return;
    const unsub = window.jbeamAPI.onUpdateAvailable((info) => {
      setUpdateInfo(info);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  // Workspace / Filesystem State (with session persistence)
  const [workspacePath, setWorkspacePath] = useState(() => loadSavedWorkspacePath());
  const [workspaceFiles, setWorkspaceFiles] = useState([]);

  // Left Sidebar Tab State
  const [initialLayout] = useState(() => loadLayoutPrefs());
  const [leftTab, setLeftTab] = useState(initialLayout.leftTab); // 'files', 'assembly', 'meshes' ('mechanical' deferred)
  const [mountedLeftTabs, setMountedLeftTabs] = useState(() => new Set([initialLayout.leftTab || 'files', 'files']));
  useEffect(() => {
    setMountedLeftTabs((prev) => {
      if (prev.has(leftTab)) return prev;
      const next = new Set(prev);
      next.add(leftTab);
      return next;
    });
  }, [leftTab]);
  const prevViewportSourceBeforeAssemblyRef = useRef('activeDocument');

  // Vehicle Assembly State (Multi-Config Tabs)
  const [workspaceIndex, setWorkspaceIndex] = useState({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [] });
  const [assemblyTabs, setAssemblyTabs] = useState([]);
  const [activeAssemblyTabId, setActiveAssemblyTabId] = useState(null);
  const [compareAssemblyTabId, setCompareAssemblyTabId] = useState(null);
  const [unsavedAssemblyModal, setUnsavedAssemblyModal] = useState(null);
  const commonPartsContentRef = useRef({});
  const fileTextCacheRef = useRef({});
  const commonCatalogRef = useRef({ partsMap: {} });
  const [commonCatalogVersion, setCommonCatalogVersion] = useState(0);
  const [usedCommonParts, setUsedCommonParts] = useState([]);
  const [commonDaeModels, setCommonDaeModels] = useState([]);
  const [beamngCommonCount, setBeamngCommonCount] = useState(0);
  const [beamngCommonStatus, setBeamngCommonStatus] = useState({ state: 'idle', message: '' });
  const [beamngCommonDeclinedNotice, setBeamngCommonDeclinedNotice] = useState(false);

  const activeAssemblyTab = React.useMemo(
    () => assemblyTabs.find(t => t.id === activeAssemblyTabId) || assemblyTabs[0] || null,
    [assemblyTabs, activeAssemblyTabId]
  );
  const activeConfigName = activeAssemblyTab?.configFileName || '';
  const activeRootPart = activeAssemblyTab?.rootPart || '';
  const activeSlotSelections = activeAssemblyTab?.slotSelections || EMPTY_ASSEMBLY_MAP;
  const activeConfigVars = activeAssemblyTab?.configVars || EMPTY_ASSEMBLY_MAP;
  const partVisibility = activeAssemblyTab?.partVisibility || EMPTY_ASSEMBLY_MAP;
  const [compositeVehicleParts, setCompositeVehicleParts] = useState(null);
  const [viewportSource, setViewportSource] = useState('activeDocument'); // 'activeDocument', 'openTabs' (Multi-Part Linkage), or 'assembly'
  const [nonActiveViewType, setNonActiveViewType] = useState('cadWire'); // 'cadWire', 'mountPoints', 'crossBeams', 'ghost', 'wireframe', 'dimmed'
  const [codeHoveredElement, setCodeHoveredElement] = useState(null);
  const [codeSelectedElements, setCodeSelectedElements] = useState(null);
  const [hoverFocusDimming, setHoverFocusDimming] = useState(true);
  const [mechanicalKinematicsPreview, setMechanicalKinematicsPreview] = useState({ steering: 0, compression: 0 });
  const [focusCameraTrigger, setFocusCameraTrigger] = useState(null);
  const [isAssembling, setIsAssembling] = useState(false);
  const [isNewVehicleModalOpen, setIsNewVehicleModalOpen] = useState(false);

  // Early Beta Safety Caution Dialog (prompts user to backup projects)
  const [showBetaCaution, setShowBetaCaution] = useState(false);

  useEffect(() => {
    if (!isBetaCautionSuppressed(APP_VERSION)) {
      setShowBetaCaution(true);
    }
  }, []);

  const handleAcknowledgeCaution = useCallback((dontShowAgain) => {
    if (dontShowAgain) {
      setBetaCautionSuppressed(APP_VERSION, true);
    }
    setShowBetaCaution(false);
  }, []);

  // UI Layout State (Persisted via versioned appSettings.js layout store)
  const [layoutMode, setLayoutMode] = useState(initialLayout.layoutMode); // 'hybrid', 'code', 'viewport'
  const [splitRatio, setSplitRatio] = useState(initialLayout.splitRatio); // percentage for code editor width
  const [rightTab, setRightTab] = useState(initialLayout.rightTab); // 'structure', 'inspector'
  const [bottomPanelOpen, setBottomPanelOpen] = useState(initialLayout.bottomPanelOpen);
  const [bottomPanelTab, setBottomPanelTab] = useState('problems'); // 'problems' | 'mechanical'
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(initialLayout.leftSidebarOpen);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(initialLayout.rightSidebarOpen);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(initialLayout.leftSidebarWidth);
  const [rightSidebarWidth, setRightSidebarWidth] = useState(initialLayout.rightSidebarWidth);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(initialLayout.bottomPanelHeight);

  useEffect(() => {
    saveLayoutPrefs({
      leftTab: leftTab === 'mechanical' ? initialLayout.leftTab : leftTab,
      rightTab,
      leftSidebarOpen,
      rightSidebarOpen,
      bottomPanelOpen,
      leftSidebarWidth,
      rightSidebarWidth,
      bottomPanelHeight,
      layoutMode,
      splitRatio
    });
  }, [
    leftTab,
    rightTab,
    leftSidebarOpen,
    rightSidebarOpen,
    bottomPanelOpen,
    leftSidebarWidth,
    rightSidebarWidth,
    bottomPanelHeight,
    layoutMode,
    splitRatio,
    initialLayout.leftTab
  ]);
  const [isolateMatchingMesh, setIsolateMatchingMesh] = useState(true);
  const [isViewportDetached, setIsViewportDetached] = useState(false);
  const [detachedWindow, setDetachedWindow] = useState(null);
  const [isResizing, setIsResizing] = useState(false);

  // Smooth Section Resizing Handler (Left Sidebar, Right Sidebar, Bottom Panel, Split Pane)
  const handleStartResize = useCallback((type, startEvent) => {
    startEvent.preventDefault();
    setIsResizing(true);
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    const startLeftW = leftSidebarWidth;
    const startRightW = rightSidebarWidth;
    const startBottomH = bottomPanelHeight;
    const startRatio = splitRatio;

    const onPointerMove = (moveEvent) => {
      if (type === 'left-sidebar') {
        const delta = moveEvent.clientX - startX;
        setLeftSidebarWidth(Math.max(180, Math.min(900, startLeftW + delta)));
      } else if (type === 'right-sidebar') {
        const delta = startX - moveEvent.clientX;
        setRightSidebarWidth(Math.max(200, Math.min(520, startRightW + delta)));
      } else if (type === 'bottom-panel') {
        const delta = startY - moveEvent.clientY;
        setBottomPanelHeight(Math.max(80, Math.min(450, startBottomH + delta)));
      } else if (type === 'split-pane') {
        const deltaX = moveEvent.clientX - startX;
        const availableW = window.innerWidth - (leftSidebarOpen ? leftSidebarWidth : 0) - (rightSidebarOpen ? rightSidebarWidth : 0);
        if (availableW > 100) {
          const newRatio = Math.max(15, Math.min(85, startRatio + (deltaX / availableW) * 100));
          setSplitRatio(newRatio);
        }
      }
    };

    const onPointerUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }, [leftSidebarWidth, rightSidebarWidth, bottomPanelHeight, splitRatio, leftSidebarOpen, rightSidebarOpen]);

  // App Settings & Diagnostics State
  const [appSettings, setAppSettings] = useState(() => loadAppSettings());

  const handleUpdateAppSettings = useCallback((nextSettings) => {
    const saved = saveAppSettings(nextSettings);
    setAppSettings(saved);
    if (saved.defaultSymmetry !== appSettings.defaultSymmetry) {
      setSymmetryEnabled(Boolean(saved.defaultSymmetry));
    }
    if (saved.defaultGridSnap !== appSettings.defaultGridSnap) {
      setGridSnap(Number(saved.defaultGridSnap) || 0.1);
    }
  }, [appSettings.defaultSymmetry, appSettings.defaultGridSnap]);
  const [symmetryEnabled, setSymmetryEnabled] = useState(() => appSettings.defaultSymmetry !== false);
  const [activeTool, setActiveTool] = useState('select'); // 'select', 'addNode', 'addBeam', 'addTri', 'batchRename'
  const [gridSnap, setGridSnap] = useState(() => Number(appSettings.defaultGridSnap) || 0.1);
  const [batchRenamePattern, setBatchRenamePattern] = useState('#fl');
  const [batchRenameIndex, setBatchRenameIndex] = useState(1);
  const [lastRenamedFeedback, setLastRenamedFeedback] = useState(null);
  const [multiPartFeedback, setMultiPartFeedback] = useState(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [gameLogEntries, setGameLogEntries] = useState([]);

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const activeViewportPartsRef = useRef(null);
  const clearSelectionRef = useRef(null);

  const {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    activeTab,
    activeTabRef,
    tabsRef,
    activeTabIdRef,
    unsavedModalTab,
    setUnsavedModalTab,
    openSpecialTab,
    openContentAsTab,
    doCloseTab,
    handleCloseTab,
    handleCloseOtherTabs,
    handleCloseAllTabs,
    handleConfirmSaveAndClose,
    handleDiscardAndClose,
    handleCancelClose,
    handleSelectDocumentTab,
    handleTogglePinTab,
    handleDoubleClickDocumentTab
  } = useTabManagement({
    untitledContent: UNTITLED_JBEAM,
    setLeftTab,
    setLeftSidebarOpen,
    onClearSelectionOnClose: () => clearSelectionRef.current?.(),
    setCodeHoveredElement,
    setCodeSelectedElements,
    setActiveTool,
    isViewportDetached,
    layoutMode,
    setLayoutMode
  });

  // Switch Left Sidebar Tab with automatic Assembly / Mechanical viewport restore
  const handleSwitchLeftTab = useCallback((targetTab) => {
    if (targetTab === 'assembly' || targetTab === 'meshes') {
      setLeftTab(targetTab);
      startTransition(() => {
        openSpecialTab(targetTab);
      });
      return;
    }
    setLeftTab(prevTab => {
      if (prevTab === targetTab) return prevTab;
      if (targetTab === 'mechanical') {
        if (prevTab !== 'assembly' && viewportSource !== 'assembly') {
          prevViewportSourceBeforeAssemblyRef.current = viewportSource;
        }
        startTransition(() => {
          if (compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0) {
            setViewportSource('assembly');
          } else if (tabs.length > 1) {
            setViewportSource('openTabs');
          }
        });
      } else if (prevTab === 'assembly' || prevTab === 'mechanical') {
        const restored = (prevViewportSourceBeforeAssemblyRef.current && prevViewportSourceBeforeAssemblyRef.current !== 'assembly')
          ? prevViewportSourceBeforeAssemblyRef.current
          : 'activeDocument';
        startTransition(() => {
          setViewportSource(restored);
        });
      }
      return targetTab;
    });
  }, [openSpecialTab, viewportSource, compositeVehicleParts, tabs.length]);

  const symmetryEnabledRef = useRef(symmetryEnabled);
  useEffect(() => { symmetryEnabledRef.current = symmetryEnabled; }, [symmetryEnabled]);

  // Auto-clear batch rename feedback toast after 3 seconds
  useEffect(() => {
    if (!lastRenamedFeedback) return;
    const timer = setTimeout(() => {
      setLastRenamedFeedback(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [lastRenamedFeedback]);

  // Clear code selection state when switching active document tabs
  useEffect(() => {
    setCodeSelectedElements(null);
  }, [activeTabId]);

  // Live BeamNG Simulation Socket State
  const [simStatus, setSimStatus] = useState('disconnected');
  const [simInfo, setSimInfo] = useState(null);
  const [playerVehicle, setPlayerVehicle] = useState(null);

  useEffect(() => {
    initSimConnection();
    const unsub = subscribeSimStatus((data) => {
      setSimStatus(data.status);
      setSimInfo(data.simInfo);
      setPlayerVehicle(data.playerVehicle);
    });
    return unsub;
  }, []);

  const handleReloadActiveVehicle = useCallback(async () => {
    const res = await reloadActiveVehicle();
    setLastRenamedFeedback({
      oldId: 'BeamNG',
      newId: res.message || 'Reloaded vehicle',
      timestamp: Date.now()
    });
  }, []);

  // Option 3: Visual Mesh Overlay (.dae Collada) State & Auto-Discovery
  const [visualMeshDaeText, setVisualMeshDaeText] = useState(null);
  const [visualMeshName, setVisualMeshName] = useState(null);
  const [highlightedSubmesh, setHighlightedSubmesh] = useState(null);
  const [visualMeshSubnames, setVisualMeshSubnames] = useState([]);
  const [visualMeshSubmeshDetails, setVisualMeshSubmeshDetails] = useState({});
  const [spawnedMeshNames, setSpawnedMeshNames] = useState(new Set());
  const [selectedDaePath, setSelectedDaePath] = useState('');
  const [meshOpacity, setMeshOpacity] = useState(0.45);
  const [meshWireframe, setMeshWireframe] = useState(false);

  const handleToggleSpawnMesh = useCallback((meshNameOrList) => {
    setSpawnedMeshNames(prev => {
      const next = new Set(prev);
      if (Array.isArray(meshNameOrList)) {
        const allSpawned = meshNameOrList.length > 0 && meshNameOrList.every(n => next.has(n));
        if (allSpawned) {
          meshNameOrList.forEach(n => next.delete(n));
        } else {
          meshNameOrList.forEach(n => next.add(n));
        }
        return next;
      }
      if (next.has(meshNameOrList)) {
        next.delete(meshNameOrList);
      } else {
        next.add(meshNameOrList);
      }
      return next;
    });
  }, []);

  const handleSpawnAllMeshes = useCallback(() => {
    setSpawnedMeshNames(new Set(visualMeshSubnames));
  }, [visualMeshSubnames]);

  const handleDespawnAllMeshes = useCallback(() => {
    setSpawnedMeshNames(new Set());
  }, []);

  const handleUpdateSubmeshNames = useCallback((names) => {
    setVisualMeshSubnames(names);
    // Initialize spawnedMeshNames with all detected submeshes by default
    setSpawnedMeshNames(new Set(names));
  }, []);

  const handleLoadDaeContent = useCallback((daeText, fileName = 'vehicle.dae') => {
    setVisualMeshDaeText(daeText);
    setVisualMeshName(fileName);
    if (layoutMode === 'code') {
      setLayoutMode('hybrid');
    }
  }, [layoutMode]);

  const handleUnloadDae = useCallback(() => {
    setVisualMeshDaeText(null);
    setVisualMeshName(null);
    setHighlightedSubmesh(null);
    setVisualMeshSubnames([]);
    setVisualMeshSubmeshDetails({});
    setSpawnedMeshNames(new Set());
    setSelectedDaePath('__none__');
  }, []);

  const handleHighlightSubmesh = useCallback((meshName) => {
    setHighlightedSubmesh(prev => prev === meshName ? null : meshName);
    if (meshName) {
      setRightTab('inspector');
    }
  }, []);

  const handleUploadDaeFile = useCallback(async (daeText, fileName) => {
    if (!daeText || !fileName) return;

    let fullPath = null;
    if (workspacePath && window.jbeamAPI?.saveDirectFile) {
      const cleanWorkspace = workspacePath.replace(/[\\/]+$/, '');
      const separator = cleanWorkspace.includes('\\') ? '\\' : '/';
      fullPath = `${cleanWorkspace}${separator}${fileName}`;
      try {
        await window.jbeamAPI.saveDirectFile(fullPath, daeText);
        if (window.jbeamAPI?.readWorkspaceTree) {
          const tree = await window.jbeamAPI.readWorkspaceTree(workspacePath);
          if (tree) setWorkspaceFiles(tree);
        }
      } catch (err) {
        console.error('Failed to save uploaded DAE to workspace folder:', err);
      }
    } else {
      fullPath = workspacePath ? `${workspacePath}/${fileName}` : fileName;
      setWorkspaceFiles(prev => [
        ...(prev || []).filter(f => f.name !== fileName),
        {
          name: fileName,
          path: fullPath,
          isDirectory: false,
          isDae: true,
          content: daeText
        }
      ]);
    }

    setSelectedDaePath(fullPath || fileName);
    handleLoadDaeContent(daeText, fileName);
    openSpecialTab('meshes');
  }, [workspacePath, handleLoadDaeContent, openSpecialTab]);

  const handleOpenDaeDialog = useCallback(async () => {
    try {
      if (window.jbeamAPI?.openDaeDialog) {
        const res = await window.jbeamAPI.openDaeDialog();
        if (!res.canceled && res.content) {
          await handleUploadDaeFile(res.content, res.fileName || 'model.dae');
        }
      }
    } catch (err) {
      console.error('Error opening DAE dialog:', err);
    }
  }, [handleUploadDaeFile]);

  // Studio Tools State (Blueprints & Wavefront OBJ Converter)
  const [blueprintConfig, setBlueprintConfig] = useState(DEFAULT_BLUEPRINT_CONFIG);
  const [blueprintModalOpen, setBlueprintModalOpen] = useState(false);
  const [objModalOpen, setObjModalOpen] = useState(false);

  // Recursively extract all .dae Collada files discovered in the active workspace
  const discoveredDaeFiles = useMemo(() => {
    function extractDae(nodes, acc = []) {
      if (!nodes || !Array.isArray(nodes)) return acc;
      for (const n of nodes) {
        if (n.isDirectory && n.children) {
          extractDae(n.children, acc);
        } else if (n.name && n.name.toLowerCase().endsWith('.dae')) {
          acc.push({ name: n.name, path: n.path, content: n.content || n.virtualContent });
        }
      }
      return acc;
    }
    return extractDae(workspaceFiles);
  }, [workspaceFiles]);

  const handleSelectAllDiscoveredDae = useCallback(async () => {
    if (!discoveredDaeFiles || discoveredDaeFiles.length === 0) return;
    try {
      if (window.jbeamAPI?.readFile) {
        const results = await Promise.all(
          discoveredDaeFiles.map(async (d) => {
            try {
              const res = await window.jbeamAPI.readFile(d.path);
              if (res && res.success && res.content) {
                return { fileName: d.name, path: d.path, content: res.content };
              }
            } catch (err) {
              console.warn(`Could not read DAE file ${d.name}:`, err);
            }
            return null;
          })
        );
        const validModels = results.filter(Boolean);
        if (validModels.length > 0) {
          setVisualMeshDaeText(validModels);
          setVisualMeshName(`All Project Models (${validModels.length} files)`);
          if (layoutMode === 'code') {
            setLayoutMode('hybrid');
          }
        }
      }
    } catch (err) {
      console.error('Error loading all discovered DAE files:', err);
    }
  }, [discoveredDaeFiles, layoutMode]);

  const handleSelectDiscoveredDae = useCallback(async (daePath) => {
    if (!daePath || daePath === '__none__') {
      setSelectedDaePath('__none__');
      handleUnloadDae();
      return;
    }
    setSelectedDaePath(daePath);
    if (daePath === '__all__') {
      await handleSelectAllDiscoveredDae();
      return;
    }
    try {
      const fileName = daePath.split(/[\\/]/).pop();
      const matched = (discoveredDaeFiles || []).find(d => d.path === daePath || d.name === daePath || d.name === fileName);
      if (matched?.content) {
        handleLoadDaeContent(matched.content, fileName);
        return;
      }
      const targetPath = matched?.path || daePath;
      if (window.jbeamAPI?.readFile) {
        const res = await window.jbeamAPI.readFile(targetPath);
        if (res && res.success && res.content) {
          handleLoadDaeContent(res.content, fileName);
        }
      }
    } catch (err) {
      console.error('Error loading discovered DAE file:', err);
    }
  }, [discoveredDaeFiles, handleLoadDaeContent, handleUnloadDae, handleSelectAllDiscoveredDae]);

  // Auto-select and load discovered DAE file in workspace on initial load (unless user explicitly selected none)
  useEffect(() => {
    if (selectedDaePath === '__none__') return;
    if (discoveredDaeFiles && discoveredDaeFiles.length > 0 && !visualMeshDaeText && !selectedDaePath) {
      const daePath = discoveredDaeFiles[0].path;
      handleSelectDiscoveredDae(daePath);
    }
  }, [discoveredDaeFiles, visualMeshDaeText, selectedDaePath, handleSelectDiscoveredDae]);

  const {
    validationResult,
    setValidationResult,
    validationResultRef,
    runValidation
  } = useJBeamValidation({
    tabs,
    activeTab,
    activeTabId,
    activeTabRef,
    workspaceIndex,
    compositeVehicleParts,
    visualMeshSubnames,
    visualMeshName,
    strictValidation: appSettings?.strictValidation,
    editorRef,
    monacoRef
  });

  const {
    selectedNodeId,
    setSelectedNodeId,
    selectedBeamInfo,
    setSelectedBeamInfo,
    selectedSurfaceInfo,
    setSelectedSurfaceInfo,
    selectedWheelInfo,
    setSelectedWheelInfo,
    selectedTorsionBarInfo,
    setSelectedTorsionBarInfo,
    selectedSlideNodeInfo,
    setSelectedSlideNodeInfo,
    selectedMechanismInfo,
    setSelectedMechanismInfo,
    multiSelectedNodes,
    setMultiSelectedNodes,
    liveCoords,
    setLiveCoords,
    isSelectingFromViewportRef,
    handleLiveNodeMove,
    handleSelectNode,
    handleSelectBeam,
    handleSelectSurface,
    handleSelectWheel,
    handleSelectTorsionBar,
    handleSelectSlideNode,
    handleSelectMechanism,
    handleClearSelection,
    handleSelectAll
  } = useSelectionState({
    activeTabId,
    validationResult,
    validationResultRef,
    editorRef,
    setRightTab,
    setRightSidebarOpen,
    layoutMode,
    isViewportDetached,
    activeViewportPartsRef
  });
  clearSelectionRef.current = handleClearSelection;

  // Handle Monaco Editor Mount
  const handleEditorWillMount = (monaco) => {
    registerJBeamLanguage(monaco);
  };

  const handleEditorDidMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setSymmetryGetter(() => symmetryEnabledRef.current);

    // Synchronize selection: single cursor click or multi-line range selection selects elements in 3D & Inspector
    editor.onDidChangeCursorSelection((e) => {
      if (isSelectingFromViewportRef.current) return;
      const selection = e.selection;
      const model = editor.getModel();
      if (!model) return;

      if (selection.isEmpty()) {
        setCodeSelectedElements(null);
        const line = selection.positionLineNumber;
        const col = selection.positionColumn;
        setCursorPos({ line, column: col });

        const el = resolveHoveredJBeamElement(model, line, col, validationResultRef.current);
        if (el) {
          if (el.type === 'node' && el.id) {
            setSelectedNodeId(el.id);
            setMultiSelectedNodes([el.id]);
            setSelectedBeamInfo(null);
            setSelectedSurfaceInfo(null);
            setRightSidebarOpen(true);
            setRightTab('inspector');
          } else if (el.type === 'beam') {
            const pName = el.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
            let resolvedBeam = el.beamData;
            if (!resolvedBeam && validationResultRef.current?.parts?.[pName]?.beams) {
              const partBeams = validationResultRef.current.parts[pName].beams;
              if (el.beamKey && partBeams[el.beamKey]) {
                resolvedBeam = partBeams[el.beamKey];
              } else if (el.id1 && el.id2) {
                for (const b of Object.values(partBeams)) {
                  if ((b['id1:'] === el.id1 && b['id2:'] === el.id2) || (b['id1:'] === el.id2 && b['id2:'] === el.id1)) {
                    resolvedBeam = b;
                    break;
                  }
                }
              }
            }
            setSelectedBeamInfo({
              partName: pName,
              beamKey: el.beamKey || `${el.id1}_${el.id2}`,
              beam: resolvedBeam || { 'id1:': el.id1, 'id2:': el.id2 }
            });
            setSelectedNodeId(null);
            setMultiSelectedNodes([]);
            setSelectedSurfaceInfo(null);
            setRightSidebarOpen(true);
            setRightTab('inspector');
          } else if (el.type === 'triangle' || el.type === 'tri' || el.type === 'quad') {
            const pName = el.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
            setSelectedSurfaceInfo({
              ...(el.surfaceData || {}),
              nodes: el.nodes,
              type: el.type,
              partName: pName,
              key: el.key
            });
            setSelectedNodeId(null);
            setMultiSelectedNodes([]);
            setSelectedBeamInfo(null);
            setRightSidebarOpen(true);
            setRightTab('inspector');
          }
        }
        return;
      }

      // Multi-line selection in Monaco: extract all elements within selection range(s)!
      const selections = editor.getSelections() || [selection];
      const mergedResolved = {
        nodes: [],
        beams: [],
        triangles: [],
        quads: [],
        all: []
      };
      const seenNodeIds = new Set();
      const seenBeamKeys = new Set();
      const seenTriKeys = new Set();
      const seenQuadKeys = new Set();

      for (const sel of selections) {
        const startLine = sel.startLineNumber;
        const endLine = sel.endLineNumber;
        const res = resolveElementsInLineRange(model, startLine, endLine, validationResultRef.current);
        if (res) {
          for (const n of res.nodes) {
            if (!seenNodeIds.has(n.id)) {
              seenNodeIds.add(n.id);
              mergedResolved.nodes.push(n);
              mergedResolved.all.push(n);
            }
          }
          for (const b of res.beams) {
            const key = b.beamKey || `${b.id1}_${b.id2}`;
            if (!seenBeamKeys.has(key)) {
              seenBeamKeys.add(key);
              mergedResolved.beams.push(b);
              mergedResolved.all.push(b);
            }
          }
          for (const t of res.triangles) {
            const key = t.key || t.nodes.join('_');
            if (!seenTriKeys.has(key)) {
              seenTriKeys.add(key);
              mergedResolved.triangles.push(t);
              mergedResolved.all.push(t);
            }
          }
          for (const q of res.quads) {
            const key = q.key || q.nodes.join('_');
            if (!seenQuadKeys.has(key)) {
              seenQuadKeys.add(key);
              mergedResolved.quads.push(q);
              mergedResolved.all.push(q);
            }
          }
        }
      }

      if (mergedResolved.all.length > 0) {
        setCodeSelectedElements(mergedResolved);

        if (mergedResolved.nodes.length > 0) {
          const nodeIds = mergedResolved.nodes.map(n => n.id);
          setSelectedNodeId(nodeIds[0]);
          setMultiSelectedNodes(nodeIds);
          setSelectedBeamInfo(null);
          setSelectedSurfaceInfo(null);
        } else if (mergedResolved.beams.length > 0) {
          const b = mergedResolved.beams[0];
          const pName = b.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
          setSelectedBeamInfo({
            partName: pName,
            beamKey: b.beamKey || `${b.id1}_${b.id2}`,
            beam: b.beamData || { 'id1:': b.id1, 'id2:': b.id2 }
          });
          setSelectedNodeId(null);
          setMultiSelectedNodes([]);
          setSelectedSurfaceInfo(null);
        } else if (mergedResolved.triangles.length > 0) {
          const t = mergedResolved.triangles[0];
          const pName = t.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
          setSelectedSurfaceInfo({
            ...(t.surfaceData || {}),
            nodes: t.nodes,
            type: 'triangle',
            partName: pName,
            key: t.key
          });
          setSelectedNodeId(null);
          setMultiSelectedNodes([]);
          setSelectedBeamInfo(null);
        } else if (mergedResolved.quads.length > 0) {
          const q = mergedResolved.quads[0];
          const pName = q.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
          setSelectedSurfaceInfo({
            ...(q.surfaceData || {}),
            nodes: q.nodes,
            type: 'quad',
            partName: pName,
            key: q.key
          });
          setSelectedNodeId(null);
          setMultiSelectedNodes([]);
          setSelectedBeamInfo(null);
        }
      } else {
        setCodeSelectedElements(null);
      }
    });

    // Live Code-Hover Focus (hovering node, beam, tri, quad in Monaco focuses in 3D viewport)
    editor.onMouseMove((e) => {
      if (!e.target || !e.target.position) {
        setCodeHoveredElement(null);
        return;
      }
      const pos = e.target.position;
      const model = editor.getModel();
      if (!model) return;

      const element = resolveHoveredJBeamElement(model, pos.lineNumber, pos.column, validationResultRef.current);
      setCodeHoveredElement(element);
    });

    editor.onMouseLeave(() => {
      setCodeHoveredElement(null);
    });

    if (activeTab) {
      runValidation(activeTab.content, activeTab.filePath || activeTab.title);
    }
  };

  // Editor Content Change Handler (Code -> Viewport sync)
  const handleEditorChange = (newContent) => {
    if (newContent === undefined) return;
    const curId = activeTabIdRef.current || activeTabId;
    setTabs(prev => {
      const target = prev.find(t => t.id === curId);
      if (!target || target.content === newContent) return prev;
      return prev.map(tab =>
        tab.id === curId
          ? { ...tab, content: newContent, isDirty: true }
          : tab
      );
    });
  };

  const {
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
  } = useJBeamEditing({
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
    setMultiPartFeedback
  });

  // Jump to line in editor with optional cross-file resolution
  const handleJumpToCode = (lineNumber, options = {}) => {
    const targetFilePath = options.filePath ||
      (options.partName && workspaceIndex?.partsMap?.[options.partName]?.filePath) ||
      (options.partName && compositeVehicleParts?.[options.partName]?.__filePath);

    if (targetFilePath) {
      const activeFilePath = (activeTabRef.current || activeTab)?.filePath;
      const normTarget = targetFilePath.replace(/\\/g, '/');
      const normActive = activeFilePath ? activeFilePath.replace(/\\/g, '/') : '';
      if (!normActive || normTarget !== normActive) {
        ensureFileOpenAndJump(targetFilePath, lineNumber, options.id || options.name);
        return;
      }
    }

    if (!isViewportDetached) {
      setLayoutMode(prev => (prev === 'viewport' ? 'code' : prev));
    }
    if (editorRef.current && lineNumber) {
      requestAnimationFrame(() => {
        if (!editorRef.current) return;
        editorRef.current.revealLineInCenter(lineNumber);
        editorRef.current.setPosition({ lineNumber, column: 1 });
        editorRef.current.focus();
      });
    }
  };

  // Undo & Redo Action Triggers for Monaco Editor and 3D edits
  const handleUndo = useCallback(() => {
    if (editorRef.current) {
      const undoAction = editorRef.current.getAction('undo');
      if (undoAction) {
        undoAction.run();
      } else {
        editorRef.current.trigger('toolbar', 'undo', null);
      }
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (editorRef.current) {
      const redoAction = editorRef.current.getAction('redo');
      if (redoAction) {
        redoAction.run();
      } else {
        editorRef.current.trigger('toolbar', 'redo', null);
      }
    }
  }, []);

  // Global Undo / Redo Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        if (e.key === 'z' || e.key === 'Z') {
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
        } else if (e.key === 'y' || e.key === 'Y') {
          e.preventDefault();
          e.stopPropagation();
          handleRedo();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, true);
  }, [handleUndo, handleRedo]);

  // Jump to declared powertrain device in active editor or across vehicle files
  const handleJumpToPowertrainDevice = (deviceName, partName = null) => {
    if (!deviceName) return;
    const resolvedFilePath = (partName && workspaceIndex?.partsMap?.[partName]?.filePath) ||
      (partName && compositeVehicleParts?.[partName]?.__filePath);

    if (resolvedFilePath) {
      ensureFileOpenAndJump(resolvedFilePath, null, deviceName);
      return;
    }

    if (!isViewportDetached) {
      setLayoutMode(prev => (prev === 'viewport' ? 'code' : prev));
    }

    const curTab = activeTabRef?.current || activeTab;
    if (curTab?.content && editorRef.current) {
      const lines = curTab.content.split('\n');
      const escaped = deviceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`["']?${escaped}["']?`);
      for (let i = 0; i < lines.length; i++) {
        if (regex.test(lines[i])) {
          handleJumpToCode(i + 1);
          return;
        }
      }
    }
  };

  // Navigate to problem in editor when clicked in Problems panel
  const handleNavigateToProblem = (problem) => {
    if (!isViewportDetached) {
      setLayoutMode(prev => (prev === 'viewport' ? 'code' : prev));
    }
    if (editorRef.current && problem.line) {
      requestAnimationFrame(() => {
        if (!editorRef.current) return;
        editorRef.current.revealLineInCenter(problem.line);
        editorRef.current.setPosition({
          lineNumber: problem.line,
          column: problem.column || 1
        });
        editorRef.current.focus();
      });
    }
  };

  // Helper to build explorer tree from browser file list
  const buildTreeFromBrowserFiles = (fileList) => {
    const root = [];
    for (const file of fileList) {
      const relPath = file.webkitRelativePath || file.name;
      const parts = relPath.split('/');
      let currentLevel = root;
      let curPath = '';

      for (let i = 0; i < parts.length; i++) {
        const partName = parts[i];
        curPath = curPath ? `${curPath}/${partName}` : partName;
        const isFile = i === parts.length - 1;

        if (isFile) {
          const isJBeam = partName.endsWith('.jbeam');
          const isJson = partName.endsWith('.json') || partName.endsWith('.pc');
          currentLevel.push({
            name: partName,
            path: curPath,
            isDirectory: false,
            isJBeam,
            isJson,
            browserFile: file
          });
        } else {
          let folder = currentLevel.find(item => item.isDirectory && item.name === partName);
          if (!folder) {
            folder = {
              name: partName,
              path: curPath,
              isDirectory: true,
              children: []
            };
            currentLevel.push(folder);
          }
          currentLevel = folder.children;
        }
      }
    }
    return root;
  };

  // Find file in workspace tree by path
  const findFileInTree = (items, targetPath) => {
    for (const item of items) {
      if (item.path === targetPath) return item;
      if (item.children) {
        const found = findFileInTree(item.children, targetPath);
        if (found) return found;
      }
    }
    return null;
  };

  // File Operations (Works in Electron and Browser)
  const handleOpenFile = async (filePath, options = {}) => {
    try {
      const fileName = filePath.split(/[\\/]/).pop();

      // Intercept .dae files -> load directly as 3D Visual Mesh Overlay and switch to Meshes tab (unless stayInFiles)
      if (fileName && fileName.toLowerCase().endsWith('.dae')) {
        await handleSelectDiscoveredDae(filePath);
        if (!options.stayInFiles) {
          openSpecialTab('meshes');
        }
        return;
      }

      if (window.jbeamAPI?.readFile) {
        const res = await window.jbeamAPI.readFile(filePath);
        if (res.success) {
          openContentAsTab(fileName, res.filePath || filePath, res.content, options);
        }
      } else {
        // Browser fallback: lookup file in workspaceFiles
        const node = findFileInTree(workspaceFiles, filePath);
        if (node && node.browserFile) {
          if (node.name.toLowerCase().endsWith('.dae')) {
            const text = await node.browserFile.text();
            handleLoadDaeContent(text, node.name);
          } else {
            const text = await node.browserFile.text();
            openContentAsTab(node.name, node.path, text, options);
          }
        } else if (node && node.virtualContent !== undefined) {
          openContentAsTab(node.name, node.path, node.virtualContent, options);
        }
      }
    } catch (err) {
      console.error('Error opening file:', err);
    }
  };

  const handleOpenFileDialog = async () => {
    try {
      if (window.jbeamAPI?.openFileDialog) {
        const res = await window.jbeamAPI.openFileDialog();
        if (!res.canceled && res.filePath) {
          openContentAsTab(res.fileName, res.filePath, res.content);
        }
      } else if (window.showOpenFilePicker) {
        // Modern Browser File System Access API
        const [handle] = await window.showOpenFilePicker({
          types: [{
            description: 'BeamNG JBeam & Vehicle Files',
            accept: { 'text/plain': ['.jbeam', '.json', '.pc'] }
          }]
        });
        const file = await handle.getFile();
        const content = await file.text();
        openContentAsTab(file.name, file.name, content);
      } else {
        // Standard HTML5 File Input Fallback
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.jbeam,.json,.pc';
        input.onchange = async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const content = await file.text();
            openContentAsTab(file.name, file.name, content);
          }
        };
        input.click();
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('Error in open file dialog:', err);
      }
    }
  };

  // Read part file content from open tab, common parts cache, native IPC, or browser workspace
  const readPartFileContent = useCallback(async (filePath) => {
    const openTab = tabs.find(t => t.filePath === filePath);
    if (openTab) return openTab.content;

    if (commonPartsContentRef.current[filePath] !== undefined) {
      return commonPartsContentRef.current[filePath];
    }

    if (fileTextCacheRef.current[filePath] !== undefined) {
      return fileTextCacheRef.current[filePath];
    }

    if (filePath && filePath.startsWith('beamng-common://') && appSettings.beamngGamePath && window.jbeamAPI?.readBeamngCommonFiles) {
      const res = await window.jbeamAPI.readBeamngCommonFiles(appSettings.beamngGamePath, [filePath]);
      const match = res?.files?.[0];
      if (match?.content !== undefined) {
        commonPartsContentRef.current[filePath] = match.content;
        return match.content;
      }
    }

    if (window.jbeamAPI?.readFile) {
      const res = await window.jbeamAPI.readFile(filePath);
      if (res.success) {
        fileTextCacheRef.current[filePath] = res.content;
        return res.content;
      }
    }

    const treeNode = findFileInTree(workspaceFiles, filePath);
    if (treeNode?.browserFile) {
      return await treeNode.browserFile.text();
    }
    if (treeNode?.virtualContent !== undefined) {
      return treeNode.virtualContent;
    }
    return null;
  }, [tabs, workspaceFiles]);

  // Ensure a file is opened as an editor tab and reveal line or search token
  const ensureFileOpenAndJump = useCallback(async (filePath, lineNumber = null, searchToken = null) => {
    if (!isViewportDetached) {
      setLayoutMode(prev => (prev === 'viewport' ? 'code' : prev));
    }

    const jumpInEditor = (line) => {
      setTimeout(() => {
        if (editorRef.current && line) {
          editorRef.current.revealLineInCenter(line);
          editorRef.current.setPosition({ lineNumber: line, column: 1 });
          editorRef.current.focus();
        }
      }, 70);
    };

    if (!filePath) {
      if (lineNumber) jumpInEditor(lineNumber);
      return;
    }

    const normTarget = filePath.replace(/\\/g, '/');
    const existingTab = tabs.find(t => t.filePath && t.filePath.replace(/\\/g, '/') === normTarget);

    if (existingTab) {
      setActiveTabId(existingTab.id);
      let targetLine = lineNumber;
      if ((!targetLine || targetLine <= 0) && searchToken && existingTab.content) {
        const lines = existingTab.content.split('\n');
        const escaped = String(searchToken).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`["']?${escaped}["']?`);
        for (let i = 0; i < lines.length; i++) {
          if (regex.test(lines[i])) {
            targetLine = i + 1;
            break;
          }
        }
      }
      if (targetLine) jumpInEditor(targetLine);
      return;
    }

    try {
      const fileName = filePath.split(/[\\/]/).pop();
      const content = await readPartFileContent(filePath);
      if (content !== null && content !== undefined) {
        openContentAsTab(fileName, filePath, content);
        let targetLine = lineNumber;
        if ((!targetLine || targetLine <= 0) && searchToken) {
          const lines = content.split('\n');
          const escaped = String(searchToken).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp(`["']?${escaped}["']?`);
          for (let i = 0; i < lines.length; i++) {
            if (regex.test(lines[i])) {
              targetLine = i + 1;
              break;
            }
          }
        }
        if (targetLine) jumpInEditor(targetLine);
      }
    } catch (err) {
      console.error('[JBeam Studio] Failed to open file and jump:', err);
    }
  }, [tabs, readPartFileContent, openContentAsTab]);

  // Jump to declared powertrain device or element across vehicle files
  const handleJumpToMechanicalElement = useCallback((el) => {
    if (!el) return;
    const targetPart = el.partName;
    const targetName = el.name || el.item?.name;
    const resolvedFilePath = el.filePath ||
      (targetPart && workspaceIndex?.partsMap?.[targetPart]?.filePath) ||
      (targetPart && compositeVehicleParts?.[targetPart]?.__filePath);

    let targetLine = null;
    if (el.item?.__meta?.range) {
      targetLine = el.item.__meta.range[0] + 1;
    }

    ensureFileOpenAndJump(resolvedFilePath, targetLine, targetName);
  }, [workspaceIndex, compositeVehicleParts, ensureFileOpenAndJump]);

  // Focus mechanical component (device, hydro, mount) in 3D Viewport
  const handleFocusMechanicalIn3D = useCallback((nodeId, options = {}) => {
    // 1. Ensure assembly 3D source is active so all vehicle parts are rendered
    if (compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0) {
      if (viewportSource !== 'assembly') {
        setViewportSource('assembly');
      }
    } else if (options.filePath) {
      // Standalone mode: ensure file is open
      const activeFilePath = (activeTabRef.current || activeTab)?.filePath;
      if (!activeFilePath || activeFilePath.replace(/\\/g, '/') !== options.filePath.replace(/\\/g, '/')) {
        handleOpenFile(options.filePath);
      }
    }

    // 2. Select the bound 3D node(s)
    if (options.allBoundNodes && options.allBoundNodes.length > 1) {
      setSelectedNodeId(options.allBoundNodes[0]);
      setMultiSelectedNodes(options.allBoundNodes);
    } else if (nodeId) {
      setSelectedNodeId(nodeId);
      setMultiSelectedNodes([]);
    } else {
      setSelectedNodeId(null);
      setMultiSelectedNodes([]);
    }

    // 3. Select beam if it's a hydro or mount with 2 anchor nodes
    if (options.otherNodeId && nodeId) {
      setSelectedBeamInfo({
        id1: nodeId,
        id2: options.otherNodeId,
        partName: options.partName
      });
      setSelectedSurfaceInfo(null);
    } else {
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
    }

    // 4. Highlight correlated submesh if available
    if (options.boundMeshes && options.boundMeshes.length > 0) {
      setHighlightedSubmesh(options.boundMeshes[0]);
    }

    // 5. Trigger smooth 3D camera centering and framing
    setFocusCameraTrigger({
      targetNodeId: nodeId || (options.allBoundNodes?.[0] || null),
      targetBeam: options.otherNodeId && nodeId ? { id1: nodeId, id2: options.otherNodeId } : null,
      targetSubmesh: options.boundMeshes?.[0] || null,
      timestamp: Date.now()
    });
  }, [compositeVehicleParts, viewportSource, handleOpenFile]);

  const buildAssemblyTabFromConfig = useCallback((cfg, fallbackRootPart = '') => {
    const resolvedRoot = (cfg?.mainPartName && workspaceIndex?.partsMap?.[cfg.mainPartName])
      ? cfg.mainPartName
      : (cfg?.mainPartName || fallbackRootPart || '');
    if (cfg) {
      return {
        id: `pc-${cfg.fileName || cfg.filePath || Date.now()}`,
        configFileName: cfg.fileName || '',
        filePath: cfg.filePath || null,
        title: cfg.configurationName || cfg.fileName?.replace(/\.pc$/i, '') || 'Config',
        model: cfg.model || resolvedRoot,
        rootPart: resolvedRoot,
        slotSelections: { ...(cfg.parts || {}) },
        configVars: { ...(cfg.vars || {}) },
        paints: Array.isArray(cfg.paints) ? cfg.paints.map(p => ({ ...p })) : [],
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
  }, [workspaceIndex?.partsMap]);

  // Scan and Index vehicle mod directory for parts, slots, and .pc configs
  const scanAndIndexWorkspace = useCallback(async (folderPath) => {
    fileTextCacheRef.current = {};
    if (!folderPath) {
      setWorkspaceIndex({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [], nodeToPartMap: {} });
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
      setCompositeVehicleParts(null);
      return;
    }
    try {
      let files = [];
      if (window.jbeamAPI?.scanVehicle) {
        files = await window.jbeamAPI.scanVehicle(folderPath);
      }
      if (files && files.length > 0) {
        const index = buildWorkspaceIndex(files);
        setWorkspaceIndex(index);
        const defaultRoot = index.rootParts.length > 0 ? index.rootParts[0].partName : '';
        if (index.configurations.length > 0) {
          const firstCfg = index.configurations[0];
          const resolvedRoot = (firstCfg.mainPartName && index.partsMap[firstCfg.mainPartName])
            ? firstCfg.mainPartName
            : defaultRoot;
          const initialTab = {
            id: `pc-${firstCfg.fileName || Date.now()}`,
            configFileName: firstCfg.fileName,
            filePath: firstCfg.filePath || null,
            title: firstCfg.configurationName || firstCfg.fileName.replace(/\.pc$/i, ''),
            model: firstCfg.model || resolvedRoot,
            rootPart: resolvedRoot,
            slotSelections: { ...(firstCfg.parts || {}) },
            configVars: { ...(firstCfg.vars || {}) },
            paints: Array.isArray(firstCfg.paints) ? firstCfg.paints.map(p => ({ ...p })) : [],
            licenseName: firstCfg.licenseName || '',
            partVisibility: {},
            filterQuery: '',
            subTab: 'slots',
            isDirty: false
          };
          setAssemblyTabs([initialTab]);
          setActiveAssemblyTabId(initialTab.id);
          setCompareAssemblyTabId(null);
        } else if (defaultRoot) {
          const blankTab = {
            id: `custom-${Date.now()}`,
            configFileName: '',
            filePath: null,
            title: 'Custom Config',
            model: defaultRoot,
            rootPart: defaultRoot,
            slotSelections: {},
            configVars: {},
            partVisibility: {},
            filterQuery: '',
            subTab: 'slots',
            isDirty: false
          };
          setAssemblyTabs([blankTab]);
          setActiveAssemblyTabId(blankTab.id);
          setCompareAssemblyTabId(null);
        } else {
          setAssemblyTabs([]);
          setActiveAssemblyTabId(null);
          setCompareAssemblyTabId(null);
          setCompositeVehicleParts(null);
        }
      } else {
        // No vehicle files found in this directory
        setWorkspaceIndex({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [], nodeToPartMap: {} });
        setAssemblyTabs([]);
        setActiveAssemblyTabId(null);
        setCompareAssemblyTabId(null);
        setCompositeVehicleParts(null);
      }
    } catch (err) {
      console.error('Error scanning workspace vehicle:', err);
      setWorkspaceIndex({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [], nodeToPartMap: {} });
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
      setCompositeVehicleParts(null);
    }
  }, []);

  // Restore saved workspace & open file contents from disk on launch
  useEffect(() => {
    let isCancelled = false;

    const restoreSession = async () => {
      const savedWorkspace = localStorage.getItem('jbeam_studio_workspace_path');
      if (savedWorkspace) {
        try {
          const readTreeFn = window.jbeamAPI?.readWorkspaceTree || window.jbeamAPI?.readDirectory;
          if (readTreeFn) {
            const tree = await readTreeFn(savedWorkspace);
            if (!isCancelled && tree && tree.length > 0) {
              setWorkspacePath(savedWorkspace);
              setWorkspaceFiles(tree);
              if (window.jbeamAPI?.scanVehicle) {
                await scanAndIndexWorkspace(savedWorkspace);
              }
            } else if (!isCancelled) {
              // Path is invalid, doesn't exist on disk, or is empty
              setWorkspacePath(null);
              setWorkspaceFiles([]);
              localStorage.removeItem('jbeam_studio_workspace_path');
              await scanAndIndexWorkspace(null);
            }
          } else {
            setWorkspacePath(savedWorkspace);
            if (window.jbeamAPI?.scanVehicle) {
              await scanAndIndexWorkspace(savedWorkspace);
            }
          }
        } catch (err) {
          console.warn('Could not restore previous workspace:', err);
          setWorkspacePath(null);
          setWorkspaceFiles([]);
          localStorage.removeItem('jbeam_studio_workspace_path');
          await scanAndIndexWorkspace(null);
        }
      }

      // Restore open tabs from disk if file paths exist
      const savedTabsRaw = localStorage.getItem('jbeam_studio_open_tabs');
      if (savedTabsRaw) {
        try {
          const parsed = JSON.parse(savedTabsRaw);
          if (Array.isArray(parsed) && parsed.length > 0 && window.jbeamAPI?.readFile) {
            const loadedTabs = [];
            for (const t of parsed) {
              if (t.filePath) {
                const res = await window.jbeamAPI.readFile(t.filePath);
                if (res?.success) {
                  loadedTabs.push({
                    id: t.id || `tab-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                    title: t.title || t.filePath.split(/[\\/]/).pop(),
                    filePath: t.filePath,
                    content: res.content,
                    isDirty: false,
                    pinned: Boolean(t.pinned)
                  });
                }
              }
            }
            if (!isCancelled && loadedTabs.length > 0) {
              setTabs(loadedTabs);
              const savedActiveId = localStorage.getItem('jbeam_studio_active_tab_id');
              const activeExists = loadedTabs.find(t => t.id === savedActiveId);
              setActiveTabId(activeExists ? activeExists.id : loadedTabs[0].id);
            }
          }
        } catch (err) {
          console.warn('Could not restore tabs from localStorage:', err);
        }
      }
    };

    restoreSession();
    return () => { isCancelled = true; };
  }, [scanAndIndexWorkspace]);

  // Persist active workspace folder path via sessionStorage boundary
  useEffect(() => {
    saveWorkspacePath(workspacePath);
  }, [workspacePath]);

  // Compute hierarchical assembly slot tree
  const assemblyTree = React.useMemo(() => {
    if (!activeRootPart || !workspaceIndex.partsMap[activeRootPart]) return null;
    return resolveAssemblyTree(
      activeRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      activeSlotSelections
    );
  }, [activeRootPart, workspaceIndex, activeSlotSelections]);

  // Asynchronously build composite vehicle parts data for 3D viewport
  useEffect(() => {
    if (!assemblyTree) {
      setCompositeVehicleParts(prev => (prev === null ? prev : null));
      return;
    }

    let isMounted = true;
    const buildComposite = async () => {
      setIsAssembling(true);
      try {
        const activeParts = getActiveAssembledParts(assemblyTree, partVisibility);
        const composite = await buildCompositeVehicleData(activeParts, readPartFileContent, activeConfigVars);
        if (isMounted) {
          setCompositeVehicleParts(composite);
        }
      } catch (err) {
        console.error('Error building composite vehicle:', err);
      } finally {
        if (isMounted) setIsAssembling(false);
      }
    };

    buildComposite();
    return () => { isMounted = false; };
  }, [assemblyTree, partVisibility, activeConfigVars, readPartFileContent]);

  // Helper to update the currently active assembly tab
  const updateActiveAssemblyTab = useCallback((updater) => {
    setAssemblyTabs(prev => {
      const targetId = activeAssemblyTabId || prev[0]?.id;
      if (!targetId) return prev;
      return prev.map(tab => tab.id === targetId ? updater(tab) : tab);
    });
  }, [activeAssemblyTabId]);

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

  // Assembly Manager Action Handlers (Multi-Config Tabs)
  const handleSelectAssemblyTab = useCallback((tabId) => {
    setActiveAssemblyTabId(tabId);
    setViewportSource('assembly');
  }, []);

  const doCloseAssemblyTab = useCallback((tabId) => {
    setAssemblyTabs(prev => {
      const next = prev.filter(t => t.id !== tabId);
      if (activeAssemblyTabId === tabId) {
        setActiveAssemblyTabId(next[0]?.id || null);
      }
      if (compareAssemblyTabId === tabId) {
        setCompareAssemblyTabId(null);
      }
      return next;
    });
  }, [activeAssemblyTabId, compareAssemblyTabId]);

  const handleCloseAssemblyTab = useCallback((tabId) => {
    const target = assemblyTabs.find(t => t.id === tabId);
    if (target?.isDirty) {
      setUnsavedAssemblyModal({ type: 'single', tabId, dirtyTabs: [target] });
      return;
    }
    doCloseAssemblyTab(tabId);
  }, [assemblyTabs, doCloseAssemblyTab]);

  const handleCloseOtherAssemblyTabs = useCallback((keepTabId) => {
    const dirtyOthers = assemblyTabs.filter(t => t.id !== keepTabId && t.isDirty);
    if (dirtyOthers.length > 0) {
      setUnsavedAssemblyModal({ type: 'others', tabId: keepTabId, dirtyTabs: dirtyOthers });
      return;
    }
    setAssemblyTabs(prev => prev.filter(t => t.id === keepTabId));
    setActiveAssemblyTabId(keepTabId);
    if (compareAssemblyTabId && compareAssemblyTabId !== keepTabId) {
      setCompareAssemblyTabId(null);
    }
  }, [assemblyTabs, compareAssemblyTabId]);

  const handleCloseAllAssemblyTabs = useCallback(() => {
    const dirtyAll = assemblyTabs.filter(t => t.isDirty);
    if (dirtyAll.length > 0) {
      setUnsavedAssemblyModal({ type: 'all', dirtyTabs: dirtyAll });
      return;
    }
    setAssemblyTabs([]);
    setActiveAssemblyTabId(null);
    setCompareAssemblyTabId(null);
  }, [assemblyTabs]);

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
    setAssemblyTabs(prev => [...prev, newTab]);
    setActiveAssemblyTabId(newTab.id);
    setViewportSource('assembly');
  }, [activeRootPart, workspaceIndex.rootParts, assemblyTabs.length]);

  const handleOpenAllConfigurations = useCallback(() => {
    const cfgs = workspaceIndex.configurations || [];
    if (cfgs.length === 0) return;
    const defaultRoot = workspaceIndex.rootParts[0]?.partName || '';
    setAssemblyTabs(prev => {
      const existingFiles = new Set(prev.map(t => t.configFileName).filter(Boolean));
      const additions = [];
      for (const cfg of cfgs) {
        if (!existingFiles.has(cfg.fileName)) {
          additions.push(buildAssemblyTabFromConfig(cfg, defaultRoot));
        }
      }
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    setViewportSource('assembly');
  }, [workspaceIndex.configurations, workspaceIndex.rootParts, buildAssemblyTabFromConfig]);

  const hasAutoOpenedAssemblyRef = useRef(false);
  useEffect(() => {
    hasAutoOpenedAssemblyRef.current = false;
  }, [workspacePath]);

  // Auto-open initial config tab once per workspace if workspaceIndex has configs/rootParts and no tabs are open (e.g. after HMR)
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
  }, [assemblyTabs.length, workspaceIndex.configurations, workspaceIndex.rootParts, buildAssemblyTabFromConfig]);

  const handleDuplicateAssemblyTab = useCallback((tabId) => {
    const source = assemblyTabs.find(t => t.id === tabId) || activeAssemblyTab;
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
    setAssemblyTabs(prev => [...prev, copyTab]);
    setActiveAssemblyTabId(copyTab.id);
  }, [assemblyTabs, activeAssemblyTab]);

  const handleRevertAssemblyTab = useCallback((tabId) => {
    const target = assemblyTabs.find(t => t.id === tabId) || activeAssemblyTab;
    if (!target || !target.configFileName) return;
    const orig = workspaceIndex.configurations.find(c => c.fileName === target.configFileName);
    if (!orig) return;
    setAssemblyTabs(prev => prev.map(t => t.id === target.id ? {
      ...t,
      title: orig.configurationName || orig.fileName.replace(/\.pc$/i, ''),
      model: orig.model || t.rootPart,
      rootPart: (orig.mainPartName && workspaceIndex.partsMap[orig.mainPartName]) ? orig.mainPartName : t.rootPart,
      slotSelections: { ...(orig.parts || {}) },
      configVars: { ...(orig.vars || {}) },
      paints: Array.isArray(orig.paints) ? orig.paints.map(p => ({ ...p })) : [],
      licenseName: orig.licenseName || '',
      isDirty: false
    } : t));
  }, [assemblyTabs, activeAssemblyTab, workspaceIndex.configurations, workspaceIndex.partsMap]);

  const handleSaveAssemblyTab = useCallback(async (tabId, forceSaveAs = false) => {
    const target = assemblyTabs.find(t => t.id === tabId) || activeAssemblyTab;
    if (!target) return;
    const content = serializeAssemblyTabToPc(target);
    const defaultName = target.configFileName || `${(target.title || 'custom_config').toLowerCase().replace(/[^a-z0-9_-]+/g, '_')}.pc`;

    try {
      let savedPath = target.filePath;
      let savedFileName = target.configFileName || defaultName;

      if (!forceSaveAs && target.filePath && window.jbeamAPI?.saveDirectFile) {
        const res = await window.jbeamAPI.saveDirectFile(target.filePath, content);
        if (!res?.success) return;
      } else if (window.jbeamAPI?.saveFileDialog) {
        const suggestedPath = target.filePath || (workspacePath ? `${workspacePath}/${defaultName}` : defaultName);
        const res = await window.jbeamAPI.saveFileDialog(content, suggestedPath);
        if (!res || res.canceled || !res.filePath) return;
        savedPath = res.filePath;
        savedFileName = res.fileName || res.filePath.split(/[\\/]/).pop();
      } else {
        // Browser download fallback
        const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = defaultName;
        a.click();
        URL.revokeObjectURL(url);
      }

      setAssemblyTabs(prev => prev.map(t => t.id === target.id ? {
        ...t,
        filePath: savedPath,
        configFileName: savedFileName,
        isDirty: false
      } : t));

      // Keep workspaceIndex.configurations in sync so Revert / + Picker stay accurate
      setWorkspaceIndex(prev => {
        const updatedCfg = {
          fileName: savedFileName,
          filePath: savedPath || savedFileName,
          configurationName: target.title || savedFileName.replace(/\.pc$/i, ''),
          model: target.model || target.rootPart || '',
          mainPartName: target.rootPart || '',
          parts: { ...(target.slotSelections || {}) },
          vars: { ...(target.configVars || {}) }
        };
        const exists = prev.configurations.some(c => c.fileName === savedFileName);
        const nextConfigs = exists
          ? prev.configurations.map(c => c.fileName === savedFileName ? updatedCfg : c)
          : [...prev.configurations, updatedCfg].sort((a, b) => a.configurationName.localeCompare(b.configurationName));
        return { ...prev, configurations: nextConfigs };
      });
    } catch (err) {
      console.error('Error saving .pc configuration:', err);
    }
  }, [assemblyTabs, activeAssemblyTab, serializeAssemblyTabToPc, workspacePath]);

  const handleSelectConfiguration = (cfgFileName) => {
    if (!cfgFileName) {
      handleCreateNewAssemblyTab();
      return;
    }
    const cfg = workspaceIndex.configurations.find(c => c.fileName === cfgFileName);
    if (cfg) {
      // If a tab for this .pc is already open, focus it instead of duplicating
      const existing = assemblyTabs.find(t => t.configFileName === cfg.fileName);
      if (existing) {
        setActiveAssemblyTabId(existing.id);
      } else {
        const newTab = buildAssemblyTabFromConfig(cfg, activeRootPart || workspaceIndex.rootParts[0]?.partName || '');
        setAssemblyTabs(prev => [...prev, newTab]);
        setActiveAssemblyTabId(newTab.id);
      }
      setViewportSource('assembly'); // Auto-switch to composite assembly in 3D
      setIsolateMatchingMesh(true); // Automatically isolate submeshes matching active assembled vehicle parts

      // Automatically load and composite all discovered project .dae models so flexbodies across all modules are visible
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
    updateActiveAssemblyTab(tab => ({
      ...tab,
      rootPart: rootName,
      model: tab.model || rootName,
      slotSelections: {},
      isDirty: true
    }));
  };

  const handleSelectPartForSlot = (slotName, chosenPart) => {
    updateActiveAssemblyTab(tab => ({
      ...tab,
      slotSelections: {
        ...(tab.slotSelections || {}),
        [slotName]: chosenPart === 'none' ? '' : chosenPart
      },
      isDirty: true
    }));
  };

  const handleTogglePartVisibility = (partName) => {
    updateActiveAssemblyTab(tab => ({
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
    updateActiveAssemblyTab(tab => ({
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
    updateActiveAssemblyTab(tab => ({
      ...tab,
      partVisibility: updated
    }));
  };

  const handleUpdateAssemblyVar = (varName, value) => {
    updateActiveAssemblyTab(tab => ({
      ...tab,
      configVars: {
        ...(tab.configVars || {}),
        [varName]: value
      },
      isDirty: true
    }));
  };

  const handleResetAssemblyVars = (varNames = null) => {
    updateActiveAssemblyTab(tab => {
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
    const marksDirty = patch.title !== undefined || patch.paints !== undefined || patch.licenseName !== undefined;
    updateActiveAssemblyTab(tab => ({
      ...tab,
      ...patch,
      isDirty: marksDirty ? true : tab.isDirty
    }));
  };

  const handleCopySlotsToTab = useCallback((targetTabId, slotPatch) => {
    if (!targetTabId || !slotPatch) return;
    setAssemblyTabs(prev => prev.map(tab => tab.id === targetTabId ? {
      ...tab,
      slotSelections: {
        ...(tab.slotSelections || {}),
        ...slotPatch
      },
      isDirty: true
    } : tab));
  }, []);

  const handleCopyVarsToTab = useCallback((targetTabId, varsPatch) => {
    if (!targetTabId || !varsPatch) return;
    setAssemblyTabs(prev => prev.map(tab => tab.id === targetTabId ? {
      ...tab,
      configVars: {
        ...(tab.configVars || {}),
        ...varsPatch
      },
      isDirty: true
    } : tab));
  }, []);

  // Scan official BeamNG common parts catalog (on-demand: only parts used by active config are merged)
  const loadAndMergeCommonParts = useCallback(async (gamePath) => {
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
    setBeamngCommonStatus({ state: 'loading', message: 'Indexing BeamNG common parts catalog...' });
    try {
      const res = await window.jbeamAPI.scanBeamngCommon(gamePath);
      if (!res?.success || !Array.isArray(res.files) || res.files.length === 0) {
        setBeamngCommonStatus({
          state: 'error',
          message: res?.error || 'No common .jbeam parts found in the selected folder. Point to your BeamNG.drive install folder or content/vehicles.'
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
          slots: pDesc.slots,
          nodeCount: pDesc.nodeCount,
          beamCount: pDesc.beamCount,
          triCount: pDesc.triCount
        };
      }
      commonCatalogRef.current = { partsMap: slimPartsMap };
      setCommonCatalogVersion(v => v + 1);
      setBeamngCommonStatus({
        state: 'loaded',
        message: `Common catalog ready (${Object.keys(slimPartsMap).length} parts indexed for on-demand load)`
      });
    } catch (err) {
      console.warn('[BeamNGCommon] Failed to load common parts:', err);
      setBeamngCommonStatus({ state: 'error', message: err.message || 'Failed to read BeamNG common parts.' });
    }
  }, []);

  useEffect(() => {
    if (appSettings.beamngCommonAccess === 'granted' && appSettings.beamngGamePath && workspacePath) {
      loadAndMergeCommonParts(appSettings.beamngGamePath);
    } else if (appSettings.beamngCommonAccess !== 'granted') {
      commonPartsContentRef.current = {};
      commonCatalogRef.current = { partsMap: {} };
      setCommonCatalogVersion(v => v + 1);
      setUsedCommonParts([]);
      setBeamngCommonCount(0);
      setBeamngCommonStatus({ state: 'idle', message: '' });
    }
  }, [appSettings.beamngCommonAccess, appSettings.beamngGamePath, workspacePath, loadAndMergeCommonParts]);

  // On-demand merge: only load & merge common parts that are actually used in the active config
  useEffect(() => {
    const catalog = commonCatalogRef.current;
    const catalogParts = catalog?.partsMap || {};
    const hasCatalog = Object.keys(catalogParts).length > 0 && appSettings.beamngCommonAccess === 'granted';

    let computedUsedList = [];

    setWorkspaceIndex(prev => {
      // 1. Start from mod's own parts (strip any previously injected common parts)
      const modPartsMap = {};
      for (const [k, v] of Object.entries(prev.partsMap || {})) {
        if (!v?.isCommonPart) modPartsMap[k] = v;
      }
      const modSlotTypeMap = {};
      for (const [st, list] of Object.entries(prev.slotTypeMap || {})) {
        const filtered = (list || []).filter(x => !x?.isCommonPart);
        if (filtered.length > 0) modSlotTypeMap[st] = filtered;
      }

      if (!hasCatalog || !activeRootPart) {
        commonPartsContentRef.current = {};
        if (Object.keys(modPartsMap).length === Object.keys(prev.partsMap || {}).length) {
          return prev;
        }
        return { ...prev, partsMap: modPartsMap, slotTypeMap: modSlotTypeMap };
      }

      // 2. Walk activeRootPart + activeSlotSelections + defaults to find ONLY used common parts
      const neededCommon = {};
      const usedList = [];
      const visited = new Set();

      function walkSlots(partName) {
        if (!partName || visited.has(partName)) return;
        visited.add(partName);
        const partInfo = modPartsMap[partName] || catalogParts[partName];
        if (!partInfo) return;

        for (const slot of partInfo.slots || []) {
          let chosen = activeSlotSelections?.[slot.name];
          if (chosen === undefined) chosen = slot.default;
          if (!chosen || chosen === 'none') continue;

          if (!modPartsMap[chosen] && catalogParts[chosen]) {
            if (!neededCommon[chosen]) {
              neededCommon[chosen] = { ...catalogParts[chosen], isCommonPart: true };
              usedList.push({
                partName: chosen,
                slotName: slot.name,
                slotType: catalogParts[chosen].slotType || '',
                filePath: catalogParts[chosen].filePath
              });
            }
          }
          walkSlots(chosen);
        }
      }

      walkSlots(activeRootPart);
      computedUsedList = usedList;

      // 3. Keep only used common parts in cache (evict unused ones to keep memory low)
      const neededPaths = new Set(usedList.map(item => item.filePath).filter(Boolean));
      for (const cachedPath of Object.keys(commonPartsContentRef.current)) {
        if (!neededPaths.has(cachedPath)) {
          delete commonPartsContentRef.current[cachedPath];
        }
      }

      // 4. Merge ONLY used common parts into workspaceIndex
      const mergedParts = { ...modPartsMap, ...neededCommon };
      const mergedSlotTypes = { ...modSlotTypeMap };
      for (const pDesc of Object.values(neededCommon)) {
        const st = pDesc.slotType || 'main';
        if (!mergedSlotTypes[st]) mergedSlotTypes[st] = [];
        if (!mergedSlotTypes[st].some(x => x.partName === pDesc.partName)) {
          mergedSlotTypes[st] = [...mergedSlotTypes[st], pDesc];
        }
      }

      return { ...prev, partsMap: mergedParts, slotTypeMap: mergedSlotTypes };
    });

    setUsedCommonParts(prev => {
      if (
        prev.length === computedUsedList.length &&
        prev.every((p, i) => p.partName === computedUsedList[i].partName && p.slotName === computedUsedList[i].slotName)
      ) {
        return prev;
      }
      return computedUsedList;
    });
    setBeamngCommonCount(computedUsedList.length);
  }, [activeRootPart, activeSlotSelections, commonCatalogVersion, appSettings.beamngCommonAccess]);

  // On-demand exact-folder DAE loader keyed by stable directory signature so swapping unrelated slots never re-parses DAE XML
  const usedCommonDaeDirsKey = React.useMemo(() => {
    if (!usedCommonParts || usedCommonParts.length === 0) return '';
    const dirs = Array.from(new Set(
      usedCommonParts
        .map(p => {
          const fp = String(p.filePath || '').replace(/\\/g, '/');
          const idx = fp.lastIndexOf('/');
          return idx > 0 ? fp.slice(0, idx) : '';
        })
        .filter(Boolean)
    )).sort();
    return dirs.join('|');
  }, [usedCommonParts]);

  useEffect(() => {
    if (
      appSettings.beamngCommonAccess !== 'granted' ||
      !appSettings.beamngGamePath ||
      !usedCommonDaeDirsKey ||
      !window.jbeamAPI?.readBeamngCommonDaesExact
    ) {
      setCommonDaeModels(prev => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    const dirs = usedCommonDaeDirsKey.split('|').filter(Boolean);

    window.jbeamAPI.readBeamngCommonDaesExact(appSettings.beamngGamePath, dirs)
      .then((res) => {
        if (!cancelled && res?.success && Array.isArray(res.files)) {
          setCommonDaeModels(res.files);
        }
      })
      .catch(() => {
        if (!cancelled) setCommonDaeModels(prev => (prev.length === 0 ? prev : []));
      });

    return () => { cancelled = true; };
  }, [usedCommonDaeDirsKey, appSettings.beamngCommonAccess, appSettings.beamngGamePath]);

  const effectiveVisualMeshDaeText = React.useMemo(() => {
    if (!commonDaeModels || commonDaeModels.length === 0) {
      return visualMeshDaeText;
    }
    const baseList = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText
      : (typeof visualMeshDaeText === 'string' && visualMeshDaeText.length > 0
          ? [{ fileName: visualMeshName || 'vehicle.dae', path: selectedDaePath || 'vehicle.dae', content: visualMeshDaeText }]
          : (viewportSource === 'assembly' ? [] : null));

    if (!baseList) return visualMeshDaeText;
    const seen = new Set(baseList.map(m => m.path || m.fileName));
    const extras = commonDaeModels.filter(m => !seen.has(m.path || m.fileName));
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
      setBeamngCommonStatus({ state: 'error', message: err.message || 'Error selecting BeamNG folder.' });
    }
  }, [appSettings, handleUpdateAppSettings]);

  const handleDenyBeamngCommonAccess = useCallback(() => {
    handleUpdateAppSettings({
      ...appSettings,
      beamngCommonAccess: 'denied'
    });
    setBeamngCommonDeclinedNotice(true);
  }, [appSettings, handleUpdateAppSettings]);

  const handleOpenPartInEditor = (filePath) => {
    if (filePath) {
      handleOpenFile(filePath);
    }
  };

  const handleSaveAllAssemblyTabs = useCallback(async () => {
    const dirty = assemblyTabs.filter(t => t.isDirty);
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
      setAssemblyTabs(prev => prev.filter(t => t.id === modal.tabId));
      setActiveAssemblyTabId(modal.tabId);
      if (compareAssemblyTabId && compareAssemblyTabId !== modal.tabId) setCompareAssemblyTabId(null);
    } else if (modal.type === 'all') {
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
    }
  }, [unsavedAssemblyModal, handleSaveAssemblyTab, doCloseAssemblyTab, compareAssemblyTabId]);

  const handleDiscardAssemblyClose = useCallback(() => {
    if (!unsavedAssemblyModal) return;
    const modal = unsavedAssemblyModal;
    setUnsavedAssemblyModal(null);
    if (modal.type === 'single') {
      doCloseAssemblyTab(modal.tabId);
    } else if (modal.type === 'others') {
      setAssemblyTabs(prev => prev.filter(t => t.id === modal.tabId));
      setActiveAssemblyTabId(modal.tabId);
      if (compareAssemblyTabId && compareAssemblyTabId !== modal.tabId) setCompareAssemblyTabId(null);
    } else if (modal.type === 'all') {
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
    }
  }, [unsavedAssemblyModal, doCloseAssemblyTab, compareAssemblyTabId]);

  const handlePruneDefaultSlots = useCallback(() => {
    if (!assemblyTree) return;
    const defaultMatches = new Set();
    function walk(node) {
      if (!node) return;
      for (const s of node.slots || []) {
        const chosen = s.isNone ? '' : (s.chosenPart || '');
        if (s.slotName && chosen && chosen === (s.defaultPart || '')) {
          defaultMatches.add(s.slotName);
        }
        if (s.child) walk(s.child);
      }
    }
    walk(assemblyTree);
    if (defaultMatches.size === 0) return;

    updateActiveAssemblyTab(tab => {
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

  const handleJumpToSlotDeclaration = useCallback((parentFilePath, slotName) => {
    if (!parentFilePath || !slotName) return;
    ensureFileOpenAndJump(parentFilePath, null, `"${slotName}"`);
  }, [ensureFileOpenAndJump]);

  const handleHoverAssemblyPart = useCallback((partName) => {
    if (!partName || !compositeVehicleParts?.[partName]) {
      setHighlightedSubmesh(null);
      return;
    }
    const pData = compositeVehicleParts[partName];
    const fbs = Array.isArray(pData.flexbodies) ? pData.flexbodies : [];
    const firstFb = fbs[0];
    const fbName = typeof firstFb === 'string' ? firstFb : (firstFb?.mesh || firstFb?.name || null);
    setHighlightedSubmesh(fbName || null);
  }, [compositeVehicleParts]);

  const handleSelectAssemblyPartIn3D = useCallback((partName) => {
    if (!partName || !compositeVehicleParts?.[partName]) return;
    const pData = compositeVehicleParts[partName];
    const nodeIds = pData.nodes ? Object.keys(pData.nodes).filter(k => k !== '__meta') : [];
    if (nodeIds.length > 0) {
      setMultiSelectedNodes(nodeIds);
      setSelectedNodeId(nodeIds[0]);
      setSelectedBeamInfo(null);
      setSelectedSurfaceInfo(null);
    }
    setViewportSource('assembly');
  }, [compositeVehicleParts]);

  const selectedPartIn3D = React.useMemo(() => {
    if (viewportSource !== 'assembly' || !compositeVehicleParts) return null;
    if (selectedBeamInfo?.__partName) return selectedBeamInfo.__partName;
    if (selectedSurfaceInfo?.__partName) return selectedSurfaceInfo.__partName;
    if (selectedNodeId) {
      for (const [pName, pData] of Object.entries(compositeVehicleParts)) {
        if (pData?.nodes?.[selectedNodeId]) return pName;
      }
    }
    return null;
  }, [viewportSource, compositeVehicleParts, selectedNodeId, selectedBeamInfo, selectedSurfaceInfo]);

  const commonPartsBySlotType = React.useMemo(() => {
    if (appSettings.beamngCommonAccess !== 'granted') return {};
    const catalogParts = commonCatalogRef.current?.partsMap || {};
    const map = {};
    for (const pDesc of Object.values(catalogParts)) {
      const st = pDesc.slotType || 'main';
      if (!map[st]) map[st] = [];
      map[st].push(pDesc.partName);
    }
    return map;
  }, [commonCatalogVersion, appSettings.beamngCommonAccess]);

  const handleOpenFolderDialog = async () => {
    try {
      if (window.jbeamAPI?.openFolderDialog) {
        const res = await window.jbeamAPI.openFolderDialog();
        if (!res.canceled && res.folderPath) {
          // If caution notice not permanently acknowledged for this version, prompt on folder open
          try {
            const suppressed = localStorage.getItem('jbeam_beta_caution_suppressed_version');
            if (suppressed !== APP_VERSION) {
              setShowBetaCaution(true);
            }
          } catch (e) {}

          setWorkspacePath(res.folderPath);
          setWorkspaceFiles(res.files || []);
          scanAndIndexWorkspace(res.folderPath);
          setTabs(prev => {
            const realTabs = prev.filter(t => !(t.id === 'tab-untitled' && !t.isDirty && !t.filePath));
            return realTabs.length > 0 ? realTabs : prev;
          });
        }
      } else {
        // Browser WebkitDirectory input fallback
        const input = document.createElement('input');
        input.type = 'file';
        input.webkitdirectory = true;
        input.directory = true;
        input.multiple = true;
        input.onchange = async (e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) {
            try {
              const suppressed = localStorage.getItem('jbeam_beta_caution_suppressed_version');
              if (suppressed !== APP_VERSION) {
                setShowBetaCaution(true);
              }
            } catch (err) {}
            const tree = buildTreeFromBrowserFiles(files);
            const folderName = files[0].webkitRelativePath?.split('/')[0] || 'Mod Workspace';
            setWorkspacePath(folderName);
            setWorkspaceFiles(tree);

            // Read .jbeam & .pc files for browser indexing
            const jbeamAndPc = files.filter(f => f.name.endsWith('.jbeam') || f.name.endsWith('.pc'));
            const payload = [];
            for (const f of jbeamAndPc) {
              const content = await f.text();
              payload.push({ path: f.webkitRelativePath || f.name, content });
            }
            if (payload.length > 0) {
              const index = buildWorkspaceIndex(payload);
              setWorkspaceIndex(index);
              const defaultRoot = index.rootParts.length > 0 ? index.rootParts[0].partName : '';
              if (index.configurations.length > 0) {
                const firstCfg = index.configurations[0];
                const resolvedRoot = (firstCfg.mainPartName && index.partsMap[firstCfg.mainPartName])
                  ? firstCfg.mainPartName
                  : defaultRoot;
                const initialTab = {
                  id: `pc-${firstCfg.fileName || Date.now()}`,
                  configFileName: firstCfg.fileName,
                  filePath: firstCfg.filePath || null,
                  title: firstCfg.configurationName || firstCfg.fileName.replace(/\.pc$/i, ''),
                  model: firstCfg.model || resolvedRoot,
                  rootPart: resolvedRoot,
                  slotSelections: { ...(firstCfg.parts || {}) },
                  configVars: { ...(firstCfg.vars || {}) },
                  partVisibility: {},
                  filterQuery: '',
                  subTab: 'slots',
                  isDirty: false
                };
                setAssemblyTabs([initialTab]);
                setActiveAssemblyTabId(initialTab.id);
              } else if (defaultRoot) {
                const blankTab = {
                  id: `custom-${Date.now()}`,
                  configFileName: '',
                  filePath: null,
                  title: 'Custom Config',
                  model: defaultRoot,
                  rootPart: defaultRoot,
                  slotSelections: {},
                  configVars: {},
                  partVisibility: {},
                  filterQuery: '',
                  subTab: 'slots',
                  isDirty: false
                };
                setAssemblyTabs([blankTab]);
                setActiveAssemblyTabId(blankTab.id);
              }
            }
          }
        };
        input.click();
      }
    } catch (err) {
      console.error('Error in open folder dialog:', err);
    }
  };

  const handleCloseWorkspaceFolder = useCallback(() => {
    // If any open tab has unsaved modifications, prompt user before closing workspace
    const dirtyTab = tabs.find(t => t.isDirty);
    if (dirtyTab) {
      setUnsavedModalTab(dirtyTab);
      return;
    }
    setWorkspacePath(null);
    setWorkspaceFiles([]);
    localStorage.removeItem('jbeam_studio_workspace_path');
    localStorage.removeItem('jbeam_studio_open_tabs');
    localStorage.removeItem('jbeam_studio_active_tab_id');
    setTabs([]);
    setActiveTabId(null);
    handleUnloadDae();
    scanAndIndexWorkspace(null);
    setWorkspaceIndex({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [], nodeToPartMap: {} });
    setCompositeVehicleParts(null);
    setAssemblyTabs([]);
    setActiveAssemblyTabId(null);
    setCompareAssemblyTabId(null);
    setValidationResult({ isValid: true, problems: [], parts: {} });
    setSelectedNodeId(null);
    setSelectedBeamInfo(null);
    setSelectedSurfaceInfo(null);
  }, [tabs, scanAndIndexWorkspace, handleUnloadDae]);

  const handleVehicleProjectCreated = useCallback(({ folderPath, files, vehicleId, mainJBeamContent, mainJBeamPath, daeContent, daeFileName }) => {
    setWorkspacePath(folderPath);
    setWorkspaceFiles(files || []);
    scanAndIndexWorkspace(folderPath);
    if (daeContent && daeFileName) {
      handleLoadDaeContent(daeContent, daeFileName);
    }
    if (mainJBeamContent) {
      openContentAsTab(`${vehicleId}.jbeam`, mainJBeamPath, mainJBeamContent);
    }
    openSpecialTab('assembly');
    setViewportSource('assembly');
  }, [scanAndIndexWorkspace, openContentAsTab, handleLoadDaeContent, openSpecialTab]);

  const handleSave = async () => {
    if (!activeTab) return;
    try {
      if (activeTab.filePath && window.jbeamAPI?.saveDirectFile) {
        const res = await window.jbeamAPI.saveDirectFile(activeTab.filePath, activeTab.content);
        if (res.success) {
          setTabs(prev =>
            prev.map(t => t.id === activeTab.id ? { ...t, isDirty: false } : t)
          );
        }
      } else if (window.jbeamAPI?.saveFileDialog) {
        handleSaveAs();
      } else {
        // Browser fallback: download file blob
        const blob = new Blob([activeTab.content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = activeTab.title || 'vehicle_part.jbeam';
        a.click();
        URL.revokeObjectURL(url);
        setTabs(prev =>
          prev.map(t => t.id === activeTab.id ? { ...t, isDirty: false } : t)
        );
      }
    } catch (err) {
      console.error('Error saving file:', err);
    }
  };

  const handleSaveAs = async () => {
    if (!activeTab) return;
    try {
      if (window.jbeamAPI?.saveFileDialog) {
        const res = await window.jbeamAPI.saveFileDialog(activeTab.content, activeTab.filePath || activeTab.title);
        if (!res.canceled && res.filePath) {
          setTabs(prev =>
            prev.map(t =>
              t.id === activeTab.id
                ? { ...t, filePath: res.filePath, title: res.fileName, isDirty: false }
                : t
            )
          );
        }
      } else {
        // Browser download fallback
        const blob = new Blob([activeTab.content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = activeTab.title || 'vehicle_part.jbeam';
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Error in save as dialog:', err);
    }
  };

  useEffect(() => {
    setCodeHoveredElement(null);
    setCodeSelectedElements(null);
  }, [activeTabId]);

  // Toggle Settings tab on Ctrl+,
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        if (activeTab?.tabType === 'settings') {
          handleCloseTab(activeTab.id);
        } else {
          openSpecialTab('settings');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, openSpecialTab, handleCloseTab]);

  // Sync viewportSource and left sidebar controls when switching into/out of Assembly or Meshes editor tabs
  const prevActiveTabTypeRef = useRef(activeTab?.tabType || 'file');
  useEffect(() => {
    const nextType = activeTab?.tabType || 'file';
    const prevType = prevActiveTabTypeRef.current;
    prevActiveTabTypeRef.current = nextType;
    if (nextType === prevType) return;

    if (nextType === 'assembly') {
      setLeftTab('assembly');
      setLeftSidebarOpen(true);
      if (viewportSource !== 'assembly') {
        prevViewportSourceBeforeAssemblyRef.current = viewportSource;
      }
      setViewportSource('assembly');
      setIsolateMatchingMesh(true);
    } else if (nextType === 'meshes') {
      setLeftTab('meshes');
      setLeftSidebarOpen(true);
      if (prevType === 'assembly') {
        const restored = (prevViewportSourceBeforeAssemblyRef.current && prevViewportSourceBeforeAssemblyRef.current !== 'assembly')
          ? prevViewportSourceBeforeAssemblyRef.current
          : 'activeDocument';
        setViewportSource(restored);
      }
    } else {
      setLeftTab(prev => (prev === 'assembly' || prev === 'meshes' ? 'files' : prev));
      if (prevType === 'assembly') {
        const restored = (prevViewportSourceBeforeAssemblyRef.current && prevViewportSourceBeforeAssemblyRef.current !== 'assembly')
          ? prevViewportSourceBeforeAssemblyRef.current
          : 'activeDocument';
        setViewportSource(restored);
      }
    }
  }, [activeTab?.tabType, viewportSource]);

  const handleCreateWorkspaceFile = useCallback(async (fileName, customContent = null, targetDir = null) => {
    if (!fileName || !fileName.trim()) return;
    let cleanName = fileName.trim();
    if (!cleanName.includes('.')) {
      cleanName += '.jbeam';
    }

    let defaultContent = customContent !== null ? customContent : '';
    if (customContent === null && cleanName.endsWith('.jbeam')) {
      const partKey = cleanName.replace(/\.jbeam$/, '').toLowerCase().replace(/[^a-z0-9_]/g, '_');
      defaultContent = `{\n  "${partKey}": {\n    "information": {\n      "authors": "Modder",\n      "name": "${cleanName.replace(/\.jbeam$/, '')}"\n    },\n    "slotType": "${partKey}",\n    "nodes": [\n      ["id", "posX", "posY", "posZ"],\n      {"nodeWeight": 5.0},\n      {"frictionCoef": 0.5},\n      {"group": "${partKey}"}\n    ],\n    "beams": [\n      ["id1:", "id2:"],\n      {"beamSpring": 1501000, "beamDamp": 120}\n    ]\n  }\n}\n`;
    }

    const baseDir = targetDir || workspacePath;
    let fullPath = null;
    if (baseDir && window.jbeamAPI?.saveDirectFile) {
      fullPath = `${baseDir}\\${cleanName}`;
      await window.jbeamAPI.saveDirectFile(fullPath, defaultContent);
      if (workspacePath && window.jbeamAPI?.readWorkspaceTree) {
        const tree = await window.jbeamAPI.readWorkspaceTree(workspacePath);
        if (tree) setWorkspaceFiles(tree);
      }
      if (workspacePath) await scanAndIndexWorkspace(workspacePath);
    } else {
      fullPath = baseDir ? `${baseDir}/${cleanName}` : cleanName;
      setWorkspaceFiles(prev => [
        ...(prev || []),
        {
          name: cleanName,
          path: fullPath,
          isDirectory: false,
          isJBeam: cleanName.endsWith('.jbeam'),
          virtualContent: defaultContent
        }
      ]);
    }

    openContentAsTab(cleanName, fullPath, defaultContent);
  }, [workspacePath, scanAndIndexWorkspace, openContentAsTab]);

  const handleCreateWorkspaceFolder = useCallback(async (folderName, targetDir = null) => {
    if (!folderName || !folderName.trim()) return;
    const cleanName = folderName.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '');
    if (!cleanName) return;

    const baseDir = targetDir || workspacePath;
    if (baseDir && window.jbeamAPI?.createDirectFolder) {
      const fullPath = `${baseDir}\\${cleanName}`;
      await window.jbeamAPI.createDirectFolder(fullPath);
      if (workspacePath && window.jbeamAPI?.readWorkspaceTree) {
        const tree = await window.jbeamAPI.readWorkspaceTree(workspacePath);
        if (tree) setWorkspaceFiles(tree);
      }
    } else if (baseDir && window.jbeamAPI?.saveDirectFile) {
      const placeholderPath = `${baseDir}\\${cleanName}\\.gitkeep`;
      await window.jbeamAPI.saveDirectFile(placeholderPath, '');
      if (workspacePath && window.jbeamAPI?.readWorkspaceTree) {
        const tree = await window.jbeamAPI.readWorkspaceTree(workspacePath);
        if (tree) setWorkspaceFiles(tree);
      }
    } else {
      setWorkspaceFiles(prev => [
        ...(prev || []),
        {
          name: cleanName,
          path: workspacePath ? `${workspacePath}/${cleanName}` : cleanName,
          isDirectory: true,
          children: []
        }
      ]);
    }
  }, [workspacePath]);

  const handleNewFile = () => {
    const newTab = {
      id: `tab-${Date.now()}`,
      title: `untitled_${Date.now().toString().slice(-4)}.jbeam`,
      filePath: null,
      content: UNTITLED_JBEAM,
      isDirty: false
    };
    setTabs(prev => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  // Keyboard Shortcuts (Ctrl+S, Ctrl+O, Ctrl+B, Ctrl+J, Ctrl+`)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        handleNewFile();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
        e.preventDefault();
        handleOpenFileDialog();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        setLeftSidebarOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        setRightSidebarOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        handleReloadActiveVehicle();
      } else if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setBottomPanelOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setLayoutMode(prev => (prev === 'viewport' ? 'hybrid' : prev === 'hybrid' ? 'code' : 'viewport'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, handleSave, handleOpenFileDialog]);

  // Native Electron Menu Actions Listener
  useElectronMenu({
    handleNewFile,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handleCloseWorkspaceFolder,
    setIsNewVehicleModalOpen,
    handleOpenDaeDialog,
    handleUnloadDae,
    handleSave,
    handleSaveAs,
    setLeftSidebarOpen,
    setRightSidebarOpen,
    setBottomPanelOpen,
    setLayoutMode,
    setViewportSource,
    setIsViewportDetached,
    setDetachedWindow
  });

  const bgValidationCacheRef = useRef(new Map());

  // Determine active parts for 3D Viewport & Inspector (Single Document vs Open Tabs vs Assembled Vehicle)
  const activeViewportParts = useMemo(() => {
    if (viewportSource === 'assembly' && compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0) {
      return compositeVehicleParts;
    }

    if (viewportSource === 'openTabs' && tabs.length > 0) {
      const mergedParts = {};

      // Vibrant CAD Multi-Component Palette (Active Part + Background Components)
      const CAD_PALETTES = [
        '#40c4ff', // Active tab: Electric Cyan
        '#f59e0b', // Component 1: Vibrant Amber
        '#10b981', // Component 2: Emerald Green
        '#a855f7', // Component 3: Vivid Purple
        '#f43f5e', // Component 4: Coral Red
        '#06b6d4', // Component 5: Electric Teal
        '#eab308', // Component 6: Gold
        '#ec4899'  // Component 7: Pink
      ];

      // 1. Process active tab (primary document, full opacity)
      const curParts = validationResult.parts || {};
      for (const pKey of Object.keys(curParts).filter(k => k !== '__meta')) {
        mergedParts[pKey] = {
          ...curParts[pKey],
          __isNonActive: false,
          __tabTitle: activeTab?.title || 'active',
          __componentIndex: 0,
          __componentColor: CAD_PALETTES[0]
        };
      }

      // 2. Process background open tabs with distinct CAD component colors
      let bgIndex = 1;
      for (const tab of tabs) {
        if (tab.id === activeTabId) continue;
        if (!tab.content || typeof tab.content !== 'string') continue;

        const compColor = CAD_PALETTES[bgIndex % CAD_PALETTES.length];
        const compIdx = bgIndex;
        bgIndex++;

        try {
          const cached = bgValidationCacheRef.current.get(tab.id);
          let val = cached && cached.content === tab.content ? cached.val : null;
          if (!val) {
            val = validateJBeamDocument(tab.content, tab.filePath || tab.title);
            bgValidationCacheRef.current.set(tab.id, { content: tab.content, val });
          }
          if (val && val.parts) {
            for (const pKey of Object.keys(val.parts).filter(k => k !== '__meta')) {
              const srcPart = val.parts[pKey];
              if (!srcPart || typeof srcPart !== 'object') continue;

              // Ensure each open tab gets rendered, even if part names are identical (e.g. "part_name")
              const partKeyToUse = mergedParts[pKey] ? `${pKey}__tab_${tab.id || tab.title}` : pKey;

              // Annotate nodes with __isNonActive, component color and index
              const scopedNodes = {};
              if (srcPart.nodes) {
                for (const [nid, nData] of Object.entries(srcPart.nodes)) {
                  if (nid === '__meta') continue;
                  scopedNodes[nid] = {
                    ...nData,
                    __isNonActive: true,
                    __tabTitle: tab.title,
                    __partName: partKeyToUse,
                    __componentIndex: compIdx,
                    __componentColor: compColor
                  };
                }
              }

              // Annotate beams with __isNonActive, component color and index
              const scopedBeams = {};
              if (srcPart.beams) {
                for (const [bid, bData] of Object.entries(srcPart.beams)) {
                  if (bid === '__meta') continue;
                  scopedBeams[bid] = {
                    ...bData,
                    __isNonActive: true,
                    __tabTitle: tab.title,
                    __partName: partKeyToUse,
                    __componentIndex: compIdx,
                    __componentColor: compColor
                  };
                }
              }

              // Annotate triangles with __isNonActive, component color and index
              const scopedTris = {};
              if (srcPart.triangles) {
                for (const [tid, tData] of Object.entries(srcPart.triangles)) {
                  if (tid === '__meta') continue;
                  scopedTris[tid] = {
                    ...tData,
                    __isNonActive: true,
                    __tabTitle: tab.title,
                    __partName: partKeyToUse,
                    __componentIndex: compIdx,
                    __componentColor: compColor
                  };
                }
              }

              mergedParts[partKeyToUse] = {
                ...srcPart,
                nodes: scopedNodes,
                beams: scopedBeams,
                triangles: scopedTris,
                __isNonActive: true,
                __tabTitle: tab.title,
                __componentIndex: compIdx,
                __componentColor: compColor
              };
            }
          }
        } catch (e) {
          console.warn('[App] Multi-part validation error for background tab:', tab.title, e);
        }
      }

      return mergedParts;
    }

    if (!activeTab) return null;
    return validationResult.parts;
  }, [viewportSource, compositeVehicleParts, validationResult, tabs, activeTabId, activeTab]);
  activeViewportPartsRef.current = activeViewportParts;

  // Compute element counts for status bar
  let nodeCount = 0;
  let beamCount = 0;
  let triangleCount = 0;
  let quadCount = 0;
  if (activeViewportParts) {
    for (const pKey of Object.keys(activeViewportParts).filter(k => k !== '__meta')) {
      const p = activeViewportParts[pKey];
      if (p?.nodes) nodeCount += Object.keys(p.nodes).filter(k => k !== '__meta').length;
      if (p?.beams) beamCount += Object.keys(p.beams).filter(k => k !== '__meta').length;
      if (p?.triangles) triangleCount += Object.keys(p.triangles).filter(k => k !== '__meta').length;
      if (p?.quads) quadCount += Object.keys(p.quads).filter(k => k !== '__meta').length;
    }
  }

  const { nodeCollisionCount, collidingNodes, suggestedPrefix, openTabsBackgroundParts } = useMemo(() => {
    const bgParts = {};
    const bgDeclaredNodes = new Map(); // nid -> [{ tabTitle, partName }]

    if (tabs && tabs.length > 1) {
      const curId = activeTab?.id;
      for (const t of tabs) {
        if (t.id === curId || !t.content || typeof t.content !== 'string') continue;
        try {
          const cached = bgValidationCacheRef.current.get(t.id);
          let val = cached && cached.content === t.content ? cached.val : null;
          if (!val) {
            val = validateJBeamDocument(t.content, t.filePath || t.title);
            bgValidationCacheRef.current.set(t.id, { content: t.content, val });
          }
          if (val && val.parts) {
            for (const pKey of Object.keys(val.parts).filter(k => k !== '__meta')) {
              const p = val.parts[pKey];
              if (!p || typeof p !== 'object') continue;
              const scopedPartKey = bgParts[pKey] ? `${pKey}__tab_${t.id || t.title}` : pKey;
              bgParts[scopedPartKey] = p;
              if (p.nodes) {
                for (const nid of Object.keys(p.nodes).filter(k => k !== '__meta')) {
                  if (!bgDeclaredNodes.has(nid)) bgDeclaredNodes.set(nid, []);
                  bgDeclaredNodes.get(nid).push({ tabTitle: t.title, partName: pKey });
                }
              }
            }
          }
        } catch (_) {}
      }
    }

    const curParts = validationResult.parts || {};
    const curPartKeys = Object.keys(curParts).filter(k => k !== '__meta');
    const clashes = [];
    for (const pKey of curPartKeys) {
      const curPart = curParts[pKey];
      if (!curPart?.nodes) continue;
      for (const nid of Object.keys(curPart.nodes).filter(k => k !== '__meta')) {
        if (bgDeclaredNodes.has(nid)) {
          const matches = bgDeclaredNodes.get(nid);
          clashes.push({
            id: nid,
            activePart: pKey,
            counterparts: matches
          });
        }
      }
    }

    const curPartKey = curPartKeys[0] || 'part';
    const prefix = getPartPrefix(curPartKey, activeTab?.title);

    return {
      nodeCollisionCount: clashes.length,
      collidingNodes: clashes,
      suggestedPrefix: prefix,
      openTabsBackgroundParts: bgParts
    };
  }, [tabs, activeTab, validationResult]);

  // Saves generated modular files to disk and opens them in the workspace
  const handleCreateFiles = useCallback(async (files) => {
    if (!files || typeof files !== 'object') return false;
    let targetDir = workspacePath;
    if (!targetDir && activeTab?.filePath) {
      const lastSlash = Math.max(activeTab.filePath.lastIndexOf('/'), activeTab.filePath.lastIndexOf('\\'));
      if (lastSlash > 0) {
        targetDir = activeTab.filePath.substring(0, lastSlash);
      }
    }

    const createdEntries = [];
    for (const [fileName, content] of Object.entries(files)) {
      if (targetDir && window.jbeamAPI?.saveDirectFile) {
        const fullPath = `${targetDir}\\${fileName}`;
        await window.jbeamAPI.saveDirectFile(fullPath, content);
        createdEntries.push({ name: fileName, filePath: fullPath, content });
      } else {
        createdEntries.push({ name: fileName, filePath: null, content });
      }
    }

    // In browser mode: trigger downloads so user actually has the files on disk
    if (!window.jbeamAPI?.saveDirectFile) {
      for (const [fileName, content] of Object.entries(files)) {
        try {
          const blob = new Blob([content], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch (e) {
          console.warn('Browser download error:', e);
        }
      }
    }

    // Refresh workspace file tree in Electron and in-memory React state
    let refreshed = false;
    if (targetDir && window.jbeamAPI?.readWorkspaceTree) {
      const tree = await window.jbeamAPI.readWorkspaceTree(targetDir);
      if (tree && Array.isArray(tree) && tree.length > 0) {
        setWorkspaceFiles(tree);
        refreshed = true;
      }
    }

    if (!refreshed) {
      // In-memory update for browser mode or when tree read is not ready
      setWorkspaceFiles(prev => {
        const updated = JSON.parse(JSON.stringify(prev || []));
        let targetFolder = updated.find(item => item.isDirectory && (item.name === targetDir || item.path === targetDir));
        if (!targetFolder && updated.length === 1 && updated[0].isDirectory) {
          targetFolder = updated[0];
        }
        for (const [fileName, content] of Object.entries(files)) {
          const item = {
            name: fileName,
            path: targetFolder ? `${targetFolder.path}/${fileName}` : (targetDir ? `${targetDir}/${fileName}` : fileName),
            isDirectory: false,
            isJBeam: fileName.endsWith('.jbeam'),
            isJson: fileName.endsWith('.pc') || fileName.endsWith('.json'),
            virtualContent: content
          };
          if (targetFolder) {
            if (!targetFolder.children) targetFolder.children = [];
            const idx = targetFolder.children.findIndex(c => c.name === fileName);
            if (idx !== -1) targetFolder.children[idx] = item;
            else targetFolder.children.push(item);
          } else {
            const idx = updated.findIndex(c => c.name === fileName);
            if (idx !== -1) updated[idx] = item;
            else updated.push(item);
          }
        }
        return updated;
      });
    }

    // Re-index workspace for multi-part assembly
    if (targetDir && window.jbeamAPI?.scanVehicle) {
      await scanAndIndexWorkspace(targetDir);
    } else {
      setWorkspaceIndex(prevIndex => {
        const payload = Object.entries(files).map(([fileName, content]) => ({
          path: targetDir ? `${targetDir}/${fileName}` : fileName,
          content
        }));
        const newIndex = buildWorkspaceIndex(payload);
        if (!prevIndex) return newIndex;
        return {
          ...prevIndex,
          parts: { ...(prevIndex.parts || {}), ...(newIndex.parts || {}) },
          slots: { ...(prevIndex.slots || {}), ...(newIndex.slots || {}) },
          rootParts: [
            ...(prevIndex.rootParts || []),
            ...(newIndex.rootParts || []).filter(np => !prevIndex.rootParts?.some(op => op.partName === np.partName))
          ]
        };
      });
    }

    // Open the primary engine file as a tab so user immediately sees code
    if (createdEntries.length > 0) {
      const first = createdEntries[0];
      setTabs(prev => {
        const existing = prev.find(t => t.fileName === first.name || (first.filePath && t.filePath === first.filePath));
        if (existing) {
          setActiveTabId(existing.id);
          return prev;
        }
        const newTab = {
          id: `tab-${Date.now()}-gen`,
          fileName: first.name,
          filePath: first.filePath,
          content: first.content,
          isModified: false
        };
        setActiveTabId(newTab.id);
        return [...prev, newTab];
      });
    }

    return true;
  }, [workspacePath, activeTab, scanAndIndexWorkspace]);

  const renderViewportContent = () => {
    return (
      <JBeamViewport
        jbeamParts={activeViewportParts}
        selectedNodeId={selectedNodeId}
        selectedBeamKey={selectedBeamInfo?.beamKey}
        selectedBeamInfo={selectedBeamInfo}
        selectedSurfaceInfo={selectedSurfaceInfo}
        selectedWheelInfo={selectedWheelInfo}
        selectedTorsionBarInfo={selectedTorsionBarInfo}
        selectedSlideNodeInfo={selectedSlideNodeInfo}
        onSelectNode={handleSelectNode}
        onSelectBeam={handleSelectBeam}
        onSelectSurface={handleSelectSurface}
        onSelectWheel={handleSelectWheel}
        onSelectTorsionBar={handleSelectTorsionBar}
        onSelectSlideNode={handleSelectSlideNode}
        onSelectMechanism={handleSelectMechanism}
        appSettings={appSettings}
        onUpdateAppSettings={handleUpdateAppSettings}
        onNodeMoved={handleCommitNodeMove}
        onLiveNodeMove={handleLiveNodeMove}
        symmetryEnabled={symmetryEnabled}
        onToggleSymmetry={() => setSymmetryEnabled(prev => !prev)}
        activeTool={activeTool}
        onToolChange={setActiveTool}
        gridSnap={gridSnap}
        onGridSnapChange={setGridSnap}
        onAddNode={handleAddNode}
        onAddBeam={handleAddBeam}
        onAddTriangle={handleAddTriangle}
        onAddQuad={handleAddQuad}
        onSubdivideBeam={handleSubdivideBeam}
        onQuickConnect={handleQuickConnect}
        onExtrudeNodes={handleExtrudeNodes}
        onDeleteSelected={handleDeleteSelected}
        codeHoveredElement={codeHoveredElement}
        codeSelectedElements={codeSelectedElements}
        hoverFocusDimming={hoverFocusDimming}
        mechanicalKinematicsPreview={mechanicalKinematicsPreview}
        nonActiveViewType={nonActiveViewType}
        onChangeNonActiveViewType={setNonActiveViewType}
        multiSelectedNodes={multiSelectedNodes}
        onMultiSelectChange={setMultiSelectedNodes}
        visualMeshDaeText={effectiveVisualMeshDaeText}
        visualMeshName={visualMeshName}
        onLoadVisualMesh={handleLoadDaeContent}
        onUnloadVisualMesh={handleUnloadDae}
        discoveredDaeFiles={discoveredDaeFiles}
        selectedDaePath={selectedDaePath}
        onSelectProjectDae={handleSelectDiscoveredDae}
        onOpenDaeDialog={handleOpenDaeDialog}
        highlightedSubmesh={highlightedSubmesh}
        onHighlightSubmesh={handleHighlightSubmesh}
        onUpdateSubmeshNames={handleUpdateSubmeshNames}
        onUpdateSubmeshDetails={setVisualMeshSubmeshDetails}
        spawnedMeshNames={spawnedMeshNames}
        isMeshesTabActive={!isViewportDetached && activeTab?.tabType === 'meshes'}
        isMechanicalTabActive={leftTab === 'mechanical'}
        focusCameraTrigger={focusCameraTrigger}
        onOpenMechanicalWorkspace={() => {
          setLeftTab('mechanical');
          setBottomPanelTab('mechanical');
          setLeftSidebarOpen(true);
        }}
        meshOpacity={meshOpacity}
        onMeshOpacityChange={setMeshOpacity}
        meshWireframe={meshWireframe}
        onMeshWireframeChange={setMeshWireframe}
        isolateMatchingMesh={isolateMatchingMesh}
        onToggleIsolateMesh={() => setIsolateMatchingMesh(prev => !prev)}
        viewportSource={viewportSource}
      readOnly={viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')}
        hasAssembly={Boolean(compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0)}
        compositeVehicleParts={compositeVehicleParts}
        onChangeViewportSource={(src) => {
          setViewportSource(src);
          setIsolateMatchingMesh(true);
        }}
        batchRenamePattern={batchRenamePattern}
        batchRenameIndex={batchRenameIndex}
        onBatchRenameNode={handleBatchRenameNode}
        onUpdateBatchRenamePattern={setBatchRenamePattern}
        onUpdateBatchRenameIndex={setBatchRenameIndex}
        lastRenamedFeedback={lastRenamedFeedback}
        onChangeBeamType={handleChangeBeamType}
        blueprintConfig={blueprintConfig}
        onPreviewAutoLinkMounts={previewAutoLinkClosestMounts}
        onAutoLinkMounts={handleAutoLinkClosestMounts}
        nodeCollisionCount={nodeCollisionCount}
        collidingNodes={collidingNodes}
        suggestedPrefix={suggestedPrefix}
        onPrefixActiveNodes={handlePrefixAllActiveNodes}
        openTabsBackgroundParts={openTabsBackgroundParts}
        multiPartFeedback={multiPartFeedback}
        onDismissMultiPartFeedback={() => setMultiPartFeedback(null)}
      />
    );
  };

  const {
    handleReattachViewport,
    handleToggleDetachViewport
  } = useViewportSync({
    isViewportDetached,
    setIsViewportDetached,
    detachedWindow,
    setDetachedWindow,
    setLeftSidebarOpen,
    setLeftTab,
    setRightSidebarOpen,
    setRightTab,
    syncState: {
      parts: activeViewportParts,
      compositeVehicleParts,
      activeTabTitle: activeTab?.title || (workspacePath ? workspacePath.split(/[\\/]/).filter(Boolean).pop() : 'untitled.jbeam'),
      selectedNodeId,
      selectedBeamInfo,
      selectedSurfaceInfo,
      symmetryEnabled,
      activeTool,
      partVisibility,
      assemblyTree,
      configurations: workspaceIndex.configurations,
      activeConfigName,
      rootParts: workspaceIndex.rootParts,
      activeRootPart,
      visualMeshName,
      visualMeshSubnames,
      visualMeshSubmeshDetails,
      visualMeshDaeText: effectiveVisualMeshDaeText,
      isolateMatchingMesh,
      highlightedSubmesh,
      viewportSource,
      workspacePath,
      discoveredDaeFiles,
      selectedDaePath,
      spawnedMeshNames: Array.from(spawnedMeshNames),
      meshOpacity,
      meshWireframe,
      appSettings,
      selectedWheelInfo,
      selectedTorsionBarInfo,
      selectedSlideNodeInfo,
      selectedMechanismInfo
    },
    actionHandlers: {
      handleSelectNode,
      handleSelectBeam,
      handleSelectSurface,
      handleSelectWheel,
      handleSelectTorsionBar,
      handleSelectSlideNode,
      handleSelectMechanism,
      handleCommitNodeMove,
      handleAddNode,
      handleAddBeam,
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
      handleFlipSurfaceNormal,
      handleLiveNodeMove,
      handleJumpToCode,
      handleLoadDaeContent,
      handleUnloadDae,
      handleSelectDiscoveredDae,
      handleOpenDaeDialog,
      handleHighlightSubmesh,
      handleUpdateSubmeshNames,
      setVisualMeshSubmeshDetails,
      setSymmetryEnabled,
      setActiveTool,
      setMeshOpacity,
      setMeshWireframe,
      setIsolateMatchingMesh,
      setViewportSource,
      handleSelectConfiguration,
      handleSelectRootPart,
      handleSelectPartForSlot,
      handleTogglePartVisibility,
      handleToggleAllVisibility,
      handleSoloAssemblyPart,
      handleUpdateAppSettings
    }
  });

  // Render Helpers for Modular Layout Panels (Docked & Detached Support)
  const buildEditorOptions = useCallback((isCenter) => ({
    automaticLayout: true,
    fontSize: isCenter ? (appSettings.editorFontSize || 13) : Math.max(11, (appSettings.editorFontSize || 13) - 1),
    lineNumbers: appSettings.editorLineNumbers || 'on',
    minimap: { enabled: isCenter && appSettings.editorMinimap !== false },
    bracketPairColorization: { enabled: appSettings.editorBracketGuides !== false },
    guides: { indentation: appSettings.editorBracketGuides !== false },
    hover: { enabled: appSettings.editorHoverDocs !== false },
    renderWhitespace: appSettings.editorWhitespace || 'none',
    fontLigatures: Boolean(appSettings.editorFontLigatures),
    smoothScrolling: appSettings.editorSmoothScrolling !== false,
    cursorSmoothCaretAnimation: appSettings.editorSmoothScrolling !== false ? 'on' : 'off',
    autoClosingBrackets: appSettings.editorAutoCloseBrackets !== false ? 'always' : 'never',
    autoClosingQuotes: appSettings.editorAutoCloseBrackets !== false ? 'always' : 'never',
    renderLineHighlight: appSettings.editorHighlightActiveLine !== false ? 'line' : 'none',
    scrollBeyondLastLine: false,
    tabSize: appSettings.editorTabSize || 2,
    wordWrap: appSettings.editorWordWrap || 'off',
    scrollbar: {
      vertical: 'auto',
      horizontal: 'auto',
      verticalScrollbarSize: 7,
      horizontalScrollbarSize: 7,
      verticalHasArrows: false,
      horizontalHasArrows: false,
      useShadows: false
    }
  }), [appSettings]);

  const centerEditorOptions = useMemo(() => buildEditorOptions(true), [buildEditorOptions]);
  const sidebarEditorOptions = useMemo(() => buildEditorOptions(false), [buildEditorOptions]);

  const renderCodeEditorPanel = (isCenter = false, showTabs = true) => (
    <div className={isCenter ? 'main-code-panel' : 'sidebar-code-container'}>
      {isCenter && isViewportDetached && (
        <div className="detached-banner">
          <span className="detached-banner-text">
            <img
              src="./icons/detached-logo.png"
              alt="3D Viewport Detached"
              className="detached-banner-logo-img"
            />
            <span>3D Viewport is detached to secondary window</span>
          </span>
          <button
            type="button"
            className="detached-banner-btn"
            onClick={handleReattachViewport}
            title="Dock 3D Viewport back into main window"
          >
            Reattach Viewport
          </button>
        </div>
      )}
      {showTabs && (
        <EditorTabs
          tabs={tabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectDocumentTab}
          onCloseTab={handleCloseTab}
          onCloseOtherTabs={handleCloseOtherTabs}
          onCloseAllTabs={handleCloseAllTabs}
        />
      )}
      <div className={isCenter ? 'main-code-editor' : 'sidebar-code-editor'}>
        {activeTab?.tabType === 'settings' ? (
          <SettingsModal
            variant="tab"
            isOpen={true}
            onClose={() => handleCloseTab(activeTab.id)}
            settings={appSettings}
            onUpdateSettings={handleUpdateAppSettings}
            onResetBetaNotice={() => {
              localStorage.removeItem('jbeam_beta_caution_suppressed_version');
              setShowBetaCaution(true);
            }}
          />
        ) : activeTab ? (
          <Editor
            height="100%"
            path={activeTab.filePath || activeTab.id}
            language={JBEAM_LANGUAGE_ID}
            theme="jbeam-dark"
            value={activeTab.content}
            beforeMount={handleEditorWillMount}
            onMount={handleEditorDidMount}
            onChange={handleEditorChange}
            options={isCenter ? centerEditorOptions : sidebarEditorOptions}
          />
        ) : (
          <div className="editor-empty-state">
            <div className="empty-state-card">
              <div className="empty-state-brand">
                <img
                  src="./icons/logo.png"
                  alt="JBeam.editor Logo"
                  className="empty-state-logo-img"
                />
                <AppBrandName fontSize={15} />
              </div>
              <h4 className="empty-state-heading">No JBeam File Open</h4>
              <p className="empty-state-text">
                Select a file from the Project Explorer, open a mod directory, or create a new JBeam file.
              </p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="bng-btn primary"
                  onClick={handleNewFile}
                  title="Create a new untitled JBeam file"
                >
                  <FilePlusIcon size={14} />
                  <span>+ New JBeam File</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const handleRefreshWorkspace = useCallback(async () => {
    if (!workspacePath) return;
    if (window.jbeamAPI?.readWorkspaceTree) {
      const tree = await window.jbeamAPI.readWorkspaceTree(workspacePath);
      if (tree) setWorkspaceFiles(tree);
    }
    await scanAndIndexWorkspace(workspacePath);
  }, [workspacePath, scanAndIndexWorkspace]);

  const handleRenameWorkspaceItem = useCallback(async (oldPath, newName) => {
    if (!oldPath || !newName?.trim()) return false;
    if (!window.jbeamAPI?.renameFile) {
      alert('Rename is only supported in the desktop app.');
      return false;
    }
    const res = await window.jbeamAPI.renameFile(oldPath, newName.trim());
    if (!res?.success) {
      alert(res?.error || 'Failed to rename item.');
      return false;
    }
    const normOld = String(res.oldPath).replace(/\\/g, '/').toLowerCase();
    setTabs(prev => prev.map(t => {
      if (!t.filePath) return t;
      const normTab = String(t.filePath).replace(/\\/g, '/');
      if (normTab.toLowerCase() === normOld) {
        const title = res.newPath.split(/[\\/]/).pop();
        return { ...t, filePath: res.newPath, title };
      }
      if (normTab.toLowerCase().startsWith(normOld + '/')) {
        const suffix = normTab.slice(normOld.length);
        return { ...t, filePath: `${res.newPath}${suffix}` };
      }
      return t;
    }));
    await handleRefreshWorkspace();
    return true;
  }, [handleRefreshWorkspace]);

  const handleDeleteWorkspaceItem = useCallback(async (targetPath, itemName, isDirectory = false) => {
    if (!targetPath) return false;
    if (!window.jbeamAPI?.deleteFile) {
      alert('Delete is only supported in the desktop app.');
      return false;
    }
    const confirmed = window.confirm(`Move "${itemName}"${isDirectory ? ' (and all contents)' : ''} to Recycle Bin?`);
    if (!confirmed) return false;
    const res = await window.jbeamAPI.deleteFile(targetPath);
    if (!res?.success) {
      alert(res?.error || 'Failed to delete item.');
      return false;
    }
    const normTarget = String(res.deletedPath || targetPath).replace(/\\/g, '/').toLowerCase();
    setTabs(prev => {
      const remaining = prev.filter(t => {
        if (!t.filePath) return true;
        const normTab = String(t.filePath).replace(/\\/g, '/').toLowerCase();
        return normTab !== normTarget && !normTab.startsWith(normTarget + '/');
      });
      if (remaining.length !== prev.length && !remaining.some(t => t.id === activeTabId)) {
        setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : null);
      }
      return remaining;
    });
    await handleRefreshWorkspace();
    return true;
  }, [handleRefreshWorkspace, activeTabId]);

  const handlePasteWorkspaceItem = useCallback(async (clipboardItem, targetDir) => {
    if (!clipboardItem?.path) return false;
    const destDir = targetDir || workspacePath;
    if (!destDir) return false;

    if (clipboardItem.mode === 'copy') {
      if (!window.jbeamAPI?.copyFile) return false;
      const res = await window.jbeamAPI.copyFile(clipboardItem.path, destDir);
      if (!res?.success) {
        alert(res?.error || 'Failed to copy item.');
        return false;
      }
      await handleRefreshWorkspace();
      return true;
    }

    if (clipboardItem.mode === 'cut') {
      if (!window.jbeamAPI?.moveFile) return false;
      const res = await window.jbeamAPI.moveFile(clipboardItem.path, destDir);
      if (!res?.success) {
        alert(res?.error || 'Failed to move item.');
        return false;
      }
      const normOld = String(res.srcPath).replace(/\\/g, '/').toLowerCase();
      setTabs(prev => prev.map(t => {
        if (!t.filePath) return t;
        const normTab = String(t.filePath).replace(/\\/g, '/');
        if (normTab.toLowerCase() === normOld) {
          return { ...t, filePath: res.destPath };
        }
        if (normTab.toLowerCase().startsWith(normOld + '/')) {
          return { ...t, filePath: `${res.destPath}${normTab.slice(normOld.length)}` };
        }
        return t;
      }));
      await handleRefreshWorkspace();
      return true;
    }
    return false;
  }, [workspacePath, handleRefreshWorkspace]);

  const renderProjectFiles = () => (
    <ProjectExplorer
      workspacePath={workspacePath}
      files={workspaceFiles}
      activeFilePath={activeTab?.filePath}
      openFilePaths={tabs.map(t => t.filePath).filter(Boolean)}
      onOpenFile={handleOpenFile}
      onOpenFolderDialog={handleOpenFolderDialog}
      onOpenFileDialog={handleOpenFileDialog}
      onCloseFolder={handleCloseWorkspaceFolder}
      onRefreshWorkspace={handleRefreshWorkspace}
      onNewVehicle={() => setIsNewVehicleModalOpen(true)}
      onCreateFile={handleCreateWorkspaceFile}
      onCreateFolder={handleCreateWorkspaceFolder}
      onRenameItem={handleRenameWorkspaceItem}
      onDeleteItem={handleDeleteWorkspaceItem}
      onPasteItem={handlePasteWorkspaceItem}
    />
  );

  const renderAssemblyManager = () => (
    <AssemblyManager
      configurations={workspaceIndex.configurations}
      partsMap={workspaceIndex.partsMap}
      assemblyTabs={assemblyTabs}
      activeAssemblyTab={activeAssemblyTab}
      compareAssemblyTabId={compareAssemblyTabId}
      onSelectAssemblyTab={handleSelectAssemblyTab}
      onCloseAssemblyTab={handleCloseAssemblyTab}
      onCloseOtherAssemblyTabs={handleCloseOtherAssemblyTabs}
      onCloseAllAssemblyTabs={handleCloseAllAssemblyTabs}
      onCreateNewAssemblyTab={handleCreateNewAssemblyTab}
      onDuplicateAssemblyTab={handleDuplicateAssemblyTab}
      onRevertAssemblyTab={handleRevertAssemblyTab}
      onSaveAssemblyTab={handleSaveAssemblyTab}
      onSaveAllAssemblyTabs={handleSaveAllAssemblyTabs}
      onPruneDefaultSlots={handlePruneDefaultSlots}
      onJumpToSlotDeclaration={handleJumpToSlotDeclaration}
      onHoverAssemblyPart={handleHoverAssemblyPart}
      onSelectAssemblyPartIn3D={handleSelectAssemblyPartIn3D}
      selectedPartIn3D={selectedPartIn3D}
      commonPartsBySlotType={commonPartsBySlotType}
      onSetCompareAssemblyTab={setCompareAssemblyTabId}
      onUpdateAssemblyTabMeta={handleUpdateAssemblyTabMeta}
      onUpdateAssemblyVar={handleUpdateAssemblyVar}
      onResetAssemblyVars={handleResetAssemblyVars}
      onCopySlotsToTab={handleCopySlotsToTab}
      onCopyVarsToTab={handleCopyVarsToTab}
      onOpenAllConfigurations={handleOpenAllConfigurations}
      onSoloPart={handleSoloAssemblyPart}
      beamngCommonAccess={appSettings.beamngCommonAccess}
      beamngCommonCount={beamngCommonCount}
      usedCommonParts={usedCommonParts}
      beamngCommonStatus={beamngCommonStatus}
      beamngCommonDeclinedNotice={beamngCommonDeclinedNotice}
      onDismissCommonDeclinedNotice={() => setBeamngCommonDeclinedNotice(false)}
      onGrantBeamngCommonAccess={handleGrantBeamngCommonAccess}
      onDenyBeamngCommonAccess={handleDenyBeamngCommonAccess}
      onOpenSettings={() => openSpecialTab('settings')}
      activeConfigName={activeConfigName}
      onSelectConfiguration={handleSelectConfiguration}
      rootParts={workspaceIndex.rootParts}
      activeRootPart={activeRootPart}
      onSelectRootPart={handleSelectRootPart}
      assemblyTree={assemblyTree}
      compositeVehicleParts={compositeVehicleParts}
      partVisibility={partVisibility}
      onTogglePartVisibility={handleTogglePartVisibility}
      onToggleAllVisibility={handleToggleAllVisibility}
      onSelectPartForSlot={handleSelectPartForSlot}
      onOpenPartInEditor={handleOpenPartInEditor}
      isAssembling={isAssembling}
      viewportSource={viewportSource}
      readOnly={viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')}
      onChangeViewportSource={setViewportSource}
      totalAssembledStats={{
        parts: compositeVehicleParts ? Object.keys(compositeVehicleParts).length : 0,
        nodes: nodeCount,
        beams: beamCount
      }}
    />
  );

  const renderDaeMeshPanel = () => (
    <DaeMeshPanel
      workspacePath={workspacePath}
      discoveredDaeFiles={discoveredDaeFiles}
      selectedDaePath={selectedDaePath}
      onSelectDaePath={handleSelectDiscoveredDae}
      onLoadDaeContent={handleLoadDaeContent}
      onUploadDaeFile={handleUploadDaeFile}
      onOpenDaeDialog={handleOpenDaeDialog}
      visualMeshName={visualMeshName}
      visualMeshSubnames={visualMeshSubnames}
      visualMeshSubmeshDetails={visualMeshSubmeshDetails}
      spawnedMeshNames={spawnedMeshNames}
      onToggleSpawnMesh={handleToggleSpawnMesh}
      onSpawnAll={handleSpawnAllMeshes}
      onDespawnAll={handleDespawnAllMeshes}
      meshOpacity={meshOpacity}
      onMeshOpacityChange={setMeshOpacity}
      meshWireframe={meshWireframe}
      onMeshWireframeChange={setMeshWireframe}
      onCreateJBeamForMesh={async ({ fileName, content, targetMesh, targetMeshes }) => {
        await handleCreateWorkspaceFile(fileName, content);
        const meshesToAdd = (targetMeshes && targetMeshes.length > 0)
          ? targetMeshes
          : (targetMesh ? [targetMesh] : []);
        if (meshesToAdd.length > 0) {
          setSpawnedMeshNames(prev => new Set([...prev, ...meshesToAdd]));
        }
      }}
    />
  );

  const renderMechanicalWorkspace = () => {
    const activePartKey = Object.keys(activeViewportParts || {}).filter(k => k !== '__meta')[0] || 'main';
    const openTabsMerged = { ...(openTabsBackgroundParts || {}), ...(activeViewportParts || {}) };
    return (
      <MechanicalWorkspace
        jbeamParts={activeViewportParts}
        compositeVehicleParts={compositeVehicleParts}
        openTabsParts={Object.keys(openTabsMerged).filter(k => k !== '__meta').length > 0 ? openTabsMerged : null}
        workspaceIndex={workspaceIndex}
        activeDocumentText={activeTab?.content || ''}
        activePartName={activePartKey}
        workspacePath={workspacePath}
        onNavigateToElement={handleJumpToMechanicalElement}
        onFocusNodeIn3D={handleFocusMechanicalIn3D}
        onHoverElement={setCodeHoveredElement}
        onUpdateBeamProperties={(item, updates) => {
          if (!item?.id1 || !item?.id2) return false;
          const normPath = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
          const targetPart = item.partName || activePartKey;
          const targetPath = item.filePath ||
            workspaceIndex?.partsMap?.[targetPart]?.filePath ||
            compositeVehicleParts?.[targetPart]?.__filePath;

          // Find matching open tab by exact filePath, or fall back to activeTab if part exists there
          const matchingTab = targetPath
            ? tabs.find(t => normPath(t.filePath) === normPath(targetPath))
            : activeTab;

          if (matchingTab) {
            const res = updateBeamPropertiesLossless(matchingTab.content, targetPart, item.id1, item.id2, updates, symmetryEnabled);
            if (!res.error && res.updatedText !== matchingTab.content) {
              setTabs(prev => prev.map(t => t.id === matchingTab.id ? { ...t, content: res.updatedText, isDirty: true } : t));
              return true;
            }
          }
          return false;
        }}
        onSelectSubmesh={(meshName) => {
          setHighlightedSubmesh(meshName);
        }}
        onIsolateMesh={(meshName) => {
          setHighlightedSubmesh(meshName);
          setIsolateMatchingMesh(true);
        }}
      />
    );
  };

  const renderInspector = () => (
    <ElementInspector
      readOnly={viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')}
      selectedNodeId={selectedNodeId}
      selectedBeamInfo={selectedBeamInfo}
      selectedSurfaceInfo={selectedSurfaceInfo}
      selectedWheelInfo={selectedWheelInfo}
      selectedTorsionBarInfo={selectedTorsionBarInfo}
      selectedSlideNodeInfo={selectedSlideNodeInfo}
      selectedMechanismInfo={selectedMechanismInfo}
      multiSelectedNodes={multiSelectedNodes}
      onMultiSelectChange={setMultiSelectedNodes}
      onBatchUpdateNodes={handleBatchUpdateNodes}
      jbeamParts={activeViewportParts}
      onNodeCoordinateChange={handleCommitNodeMove}
      onRenameNode={handleRenameNode}
      onJumpToCode={handleJumpToCode}
      liveCoords={liveCoords}
      symmetryEnabled={symmetryEnabled}
      onToggleSymmetry={() => setSymmetryEnabled(prev => !prev)}
      onSubdivideBeam={handleSubdivideBeam}
      onFlipSurfaceNormal={handleFlipSurfaceNormal}
      visualMeshName={visualMeshName}
      visualMeshSubnames={visualMeshSubnames}
      visualMeshSubmeshDetails={visualMeshSubmeshDetails}
      discoveredDaeFiles={discoveredDaeFiles}
      onSelectProjectDae={handleSelectDiscoveredDae}
      onOpenDaeDialog={handleOpenDaeDialog}
      onUnloadVisualMesh={handleUnloadDae}
      highlightedSubmesh={highlightedSubmesh}
      onHighlightSubmesh={handleHighlightSubmesh}
      onSelectNode={handleSelectNode}
      onSelectBeam={handleSelectBeam}
      onUpdateBeamProperties={handleUpdateBeamProperties}
      onUpdateNodeProperties={handleUpdateNodeProperties}
      isolateMatchingMesh={isolateMatchingMesh}
      onToggleIsolateMesh={() => setIsolateMatchingMesh(prev => !prev)}
      batchRenamePattern={batchRenamePattern}
      batchRenameIndex={batchRenameIndex}
      onUpdateBatchRenamePattern={setBatchRenamePattern}
      onUpdateBatchRenameIndex={setBatchRenameIndex}
      onResetBatchRenameIndex={() => setBatchRenameIndex(1)}
      batchRenameActive={activeTool === 'batchRename'}
      onToggleBatchRename={() => setActiveTool(prev => prev === 'batchRename' ? 'select' : 'batchRename')}
      onChangeBeamType={handleChangeBeamType}
    />
  );

  const renderStructureTree = () => (
    <StructureTree
      jbeamParts={activeViewportParts}
      selectedNodeId={selectedNodeId}
      selectedBeamKey={selectedBeamInfo?.beamKey}
      selectedSurfaceInfo={selectedSurfaceInfo}
      onSelectNode={handleSelectNode}
      onSelectBeam={handleSelectBeam}
      onSelectSurface={handleSelectSurface}
      onHoverElement={setCodeHoveredElement}
      onSelectCodeElements={setCodeSelectedElements}
      hoverFocusDimming={hoverFocusDimming}
      onToggleHoverFocusDimming={() => setHoverFocusDimming(prev => !prev)}
    />
  );

  return (
    <div className="app-container">
      {/* Top Application Header Bar: Unified VS Code Titlebar (Image 2 Alignment) */}
      <Toolbar
        leftSidebarOpen={isViewportDetached ? false : leftSidebarOpen}
        onToggleLeftSidebar={() => {
          if (!isViewportDetached) {
            setLeftSidebarOpen(prev => !prev);
          }
        }}
        bottomPanelOpen={bottomPanelOpen}
        onToggleBottomPanel={() => setBottomPanelOpen(prev => !prev)}
        problemCount={validationResult.problems.length}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => setRightSidebarOpen(prev => !prev)}
        activeTabTitle={activeTab?.title || ''}
        workspacePath={workspacePath}
        onNewFile={handleNewFile}
        onOpenFile={handleOpenFileDialog}
        onOpenFolder={handleOpenFolderDialog}
        onCloseFolder={handleCloseWorkspaceFolder}
        onSaveFile={handleSave}
        onSaveFileAs={handleSaveAs}
        onNewVehicle={() => setIsNewVehicleModalOpen(true)}
        onOpenBlueprintModal={() => setBlueprintModalOpen(true)}
        onOpenObjModal={() => setObjModalOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReloadVehicleInSim={handleReloadActiveVehicle}
        onToggleSimConnection={toggleSimConnection}
        simStatus={simStatus}
        viewportSource={viewportSource}
      readOnly={viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')}
        onChangeViewportSource={(src) => {
          setViewportSource(src);
          setIsolateMatchingMesh(true);
        }}
        onSelectLeftTab={(tab) => {
          setLeftTab(tab);
          if (tab === 'mechanical') setBottomPanelTab('mechanical');
          setLeftSidebarOpen(true);
        }}
        onOpenSettings={() => openSpecialTab('settings')}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
        onSelectAll={handleSelectAll}
        onClearSelection={handleClearSelection}
        isDirty={Boolean(activeTab?.isDirty)}
        isViewportDetached={isViewportDetached}
        onDetachViewport={handleToggleDetachViewport}
        onCheckForUpdates={async () => {
          if (window.jbeamAPI?.checkForUpdates) {
            const res = await window.jbeamAPI.checkForUpdates();
            if (res.updateAvailable) {
              setUpdateInfo(res);
            } else if (res.success) {
              alert(`You are up to date! JBeam.editor v${res.currentVersion} is the latest version.`);
            } else {
              alert(`Update check failed: ${res.error || 'Could not connect to GitHub'}`);
            }
          }
        }}
      />

      {/* BeamNG-Themed In-App Update Notification Banner */}
      <UpdateBanner
        updateInfo={updateInfo}
        onDismiss={() => setUpdateInfo(null)}
      />

      {/* Main Workspace */}
      <div
        className={`workspace-main ${isResizing ? 'is-resizing' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          if (e.dataTransfer?.files?.length > 0) {
            for (const file of e.dataTransfer.files) {
              if (file.name.endsWith('.jbeam') || file.name.endsWith('.json') || file.name.endsWith('.pc')) {
                const text = await file.text();
                openContentAsTab(file.name, file.path || file.name, text);
              }
            }
          }
        }}
      >
        {/* Left Sidebar: Primary Workspace Navigation (Files in Detached, Full Suite in Docked) with Smooth Ease-Out Transition */}
        <aside
          className={`left-sidebar ${leftSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
          style={{ width: leftSidebarOpen ? `${leftSidebarWidth}px` : '46px' }}
        >
          {/* Full Expanded Sidebar Content */}
          <div
            className="sidebar-pane-expanded"
            style={{ width: `${leftSidebarWidth}px` }}
            aria-hidden={!leftSidebarOpen}
          >
            <div className="sidebar-tabs-bar">
              <div className="sidebar-tabs">
                <button
                  onClick={() => handleSwitchLeftTab('files')}
                  className={`sidebar-tab-btn ${leftTab === 'files' ? 'active' : ''}`}
                  title="Project File Explorer"
                >
                  <FolderIcon size={17} />
                  <span>Files</span>
                </button>
                {!isViewportDetached && (
                  <>
                    <button
                      onClick={() => handleSwitchLeftTab('assembly')}
                      className={`sidebar-tab-btn ${leftTab === 'assembly' ? 'active' : ''}`}
                      title="Vehicle Assembly & Slots"
                    >
                      <AssemblyIcon size={17} />
                      <span>Assembly {workspaceIndex.configurations.length > 0 ? `(${workspaceIndex.configurations.length})` : ''}</span>
                    </button>
                    <button
                      onClick={() => handleSwitchLeftTab('meshes')}
                      className={`sidebar-tab-btn ${leftTab === 'meshes' ? 'active' : ''}`}
                      title="3D Models & DAE Submeshes"
                    >
                      <CubeIcon size={17} />
                      <span>Meshes</span>
                    </button>
                  </>
                )}
              </div>
              <button
                onClick={() => setLeftSidebarOpen(false)}
                className="sidebar-toggle-close-btn"
                title="Collapse Left Sidebar (Ctrl+B)"
              >
                <ChevronLeftIcon size={15} />
              </button>
            </div>

            <div className="sidebar-content left-sidebar-content">
              <div
                className="sidebar-tab-pane"
                style={{
                  display:
                    leftTab === 'files' ||
                    ((leftTab === 'assembly' || leftTab === 'meshes') && isViewportDetached)
                      ? 'flex'
                      : 'none'
                }}
              >
                {renderProjectFiles()}
              </div>
              {!isViewportDetached && mountedLeftTabs.has('assembly') && (
                <div
                  className="sidebar-tab-pane"
                  style={{ display: leftTab === 'assembly' ? 'flex' : 'none' }}
                >
                  {renderAssemblyManager()}
                </div>
              )}
              {!isViewportDetached && mountedLeftTabs.has('meshes') && (
                <div
                  className="sidebar-tab-pane"
                  style={{ display: leftTab === 'meshes' ? 'flex' : 'none' }}
                >
                  {renderDaeMeshPanel()}
                </div>
              )}
              {leftTab === 'mechanical' && (
                <div className="sidebar-tab-pane" style={{ display: 'flex' }}>
                  {renderMechanicalWorkspace()}
                </div>
              )}
            </div>
          </div>

          {/* Collapsed Activity Strip */}
          <div
            className="collapsed-sidebar-strip left-collapsed-strip"
            title="Primary Sidebar"
            aria-hidden={leftSidebarOpen}
          >
            <div className="collapsed-strip-items">
              <button
                className={`collapsed-tab-btn ${leftTab === 'files' ? 'active' : ''}`}
                onClick={() => {
                  handleSwitchLeftTab('files');
                  setLeftSidebarOpen(true);
                }}
                title="Project File Explorer"
                aria-label="Files Explorer"
              >
                <FolderIcon size={18} />
              </button>
              {!isViewportDetached && (
                <>
                  <button
                    className={`collapsed-tab-btn ${leftTab === 'assembly' ? 'active' : ''}`}
                    onClick={() => {
                      handleSwitchLeftTab('assembly');
                      setLeftSidebarOpen(true);
                    }}
                    title={`Vehicle Assembly & Slots ${workspaceIndex.configurations.length > 0 ? `(${workspaceIndex.configurations.length})` : ''}`}
                    aria-label="Vehicle Assembly"
                  >
                    <AssemblyIcon size={18} />
                  </button>
                  <button
                    className={`collapsed-tab-btn ${leftTab === 'meshes' ? 'active' : ''}`}
                    onClick={() => {
                      handleSwitchLeftTab('meshes');
                      setLeftSidebarOpen(true);
                    }}
                    title="3D Models & DAE Submeshes"
                    aria-label="3D Meshes"
                  >
                    <CubeIcon size={18} />
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="collapsed-strip-expand-btn"
              onClick={() => setLeftSidebarOpen(true)}
              title="Expand Primary Sidebar (Ctrl+B)"
              aria-label="Expand Primary Sidebar"
            >
              <ChevronRightIcon size={14} />
            </button>
          </div>
        </aside>

        {/* Resizer Handle between Left Sidebar and Center */}
        <div
          className={`resizer-col left-resizer ${leftSidebarOpen ? 'is-open' : 'is-collapsed'}`}
          onPointerDown={leftSidebarOpen ? (e) => handleStartResize('left-sidebar', e) : undefined}
          title={leftSidebarOpen ? "Drag to resize left sidebar" : undefined}
        />

        {/* Center Main Workspace: Central Document Workspace (Document-Centric 3D | Split | Code) */}
        <div className="center-workspace">
          <div className="workspace-surface" style={{ flex: 1, height: '100%', minHeight: 0, minWidth: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
            {isViewportDetached ? (
              renderCodeEditorPanel(true, true)
            ) : (() => {
              const is3DOnlyTab = Boolean(activeTab && (activeTab.tabType === 'assembly' || activeTab.tabType === 'meshes'));
              const isNonGeometryTab = Boolean(
                activeTab &&
                !is3DOnlyTab &&
                !(activeTab.filePath || activeTab.title || '').toLowerCase().endsWith('.jbeam')
              );
              const effectiveLayoutMode = is3DOnlyTab ? 'viewport' : isNonGeometryTab ? 'code' : layoutMode;
              return (
                <>
                  <EditorTabs
                    tabs={tabs}
                    activeTabId={activeTabId}
                    onSelectTab={handleSelectDocumentTab}
                    onCloseTab={handleCloseTab}
                    onCloseOtherTabs={handleCloseOtherTabs}
                    onCloseAllTabs={handleCloseAllTabs}
                    layoutMode={layoutMode}
                    onChangeLayoutMode={setLayoutMode}
                    isNonGeometryTab={isNonGeometryTab}
                    is3DOnlyTab={is3DOnlyTab}
                    onTogglePinTab={handleTogglePinTab}
                    onDoubleClickTab={handleDoubleClickDocumentTab}
                  />
                  <div className="document-workspace-body">
                    {/* Code Editor Document Pane (kept mounted to preserve Monaco state & editorRef) */}
                    <div
                      className="document-code-pane"
                      style={{
                        display: effectiveLayoutMode === 'viewport' ? 'none' : 'flex',
                        flex: effectiveLayoutMode === 'hybrid' ? `0 0 ${splitRatio}%` : '1 1 0%',
                        minWidth: 0,
                        minHeight: 0,
                        height: '100%'
                      }}
                    >
                      {renderCodeEditorPanel(true, false)}
                    </div>

                    {/* Resizable Split Divider */}
                    {effectiveLayoutMode === 'hybrid' && (
                      <div
                        className="resizer-col split-resizer"
                        onPointerDown={(e) => handleStartResize('split-pane', e)}
                        title="Drag to resize Code / 3D Viewport split"
                      />
                    )}

                    {/* Persistent 3D Viewport Document Pane (kept mounted to preserve WebGL context & camera) */}
                    <div
                      className="viewport-container document-viewport-pane"
                      style={{
                        display: effectiveLayoutMode === 'code' ? 'none' : 'flex',
                        flex: '1 1 0%',
                        minWidth: 0,
                        minHeight: 0,
                        height: '100%'
                      }}
                    >
                      {renderViewportContent()}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Bottom Panel Resizer Handle */}
          {bottomPanelOpen && (
            <div
              className="resizer-row bottom-resizer"
              onPointerDown={(e) => handleStartResize('bottom-panel', e)}
              title="Drag to resize problems panel"
            />
          )}

          {/* Bottom Panel: Problems, Validation & Mechanical Instruments */}
          {bottomPanelOpen && (
            <div className="bottom-panel" style={{ height: `${bottomPanelHeight}px` }}>
              <div className="bottom-panel-header">
                <div className="bottom-panel-tabs">
                  <button
                    type="button"
                    className="panel-tab active"
                    onClick={() => setBottomPanelTab('problems')}
                  >
                    <span>Problems</span>
                    <span className="panel-tab-badge">{validationResult.problems.length}</span>
                  </button>
                </div>
                <button
                  onClick={() => setBottomPanelOpen(false)}
                  className="close-panel-btn"
                  title="Close Bottom Panel (Ctrl+`)"
                >
                  <CloseIcon size={13} />
                </button>
              </div>
              <div className="bottom-panel-body">
                <ProblemsPanel
                  problems={validationResult.problems}
                  onNavigateToProblem={handleNavigateToProblem}
                  logEntries={gameLogEntries}
                  onLoadLogContent={setGameLogEntries}
                />
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar & Resizer (Only in Docked Mode: Inspector & Structure for 3D Viewport) */}
        {!isViewportDetached && (
          <div
            className={`resizer-col right-resizer ${rightSidebarOpen ? 'is-open' : 'is-collapsed'}`}
            onPointerDown={rightSidebarOpen ? (e) => handleStartResize('right-sidebar', e) : undefined}
            title={rightSidebarOpen ? "Drag to resize right sidebar" : undefined}
          />
        )}

        {!isViewportDetached && (
          <aside
            className={`right-sidebar ${rightSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
            style={{ width: rightSidebarOpen ? `${rightSidebarWidth}px` : '46px' }}
          >
            {/* Full Expanded Sidebar Content */}
            <div
              className="sidebar-pane-expanded"
              style={{ width: `${rightSidebarWidth}px` }}
              aria-hidden={!rightSidebarOpen}
            >
              <div className="sidebar-tabs-bar">
                <button
                  onClick={() => setRightSidebarOpen(false)}
                  className="sidebar-toggle-close-btn"
                  title="Collapse Right Sidebar (Ctrl+J)"
                >
                  <ChevronRightIcon size={15} />
                </button>
                <div className="sidebar-tabs">
                  <button
                    onClick={() => setRightTab('inspector')}
                    className={`sidebar-tab-btn ${rightTab === 'inspector' ? 'active' : ''}`}
                    title="Element Inspector"
                  >
                    <InspectorIcon size={17} />
                    <span>Inspector</span>
                  </button>
                  <button
                    onClick={() => setRightTab('structure')}
                    className={`sidebar-tab-btn ${rightTab === 'structure' ? 'active' : ''}`}
                    title="Structure Tree"
                  >
                    <StructureIcon size={17} />
                    <span>Structure ({nodeCount})</span>
                  </button>
                </div>
              </div>

              <div className="sidebar-content">
                {rightTab === 'inspector'
                  ? renderInspector()
                  : renderStructureTree()}
              </div>
            </div>

            {/* Collapsed Activity Strip */}
            <div
              className="collapsed-sidebar-strip right-collapsed-strip"
              title="Secondary Sidebar"
              aria-hidden={rightSidebarOpen}
            >
              <div className="collapsed-strip-items">
                <button
                  className={`collapsed-tab-btn ${rightTab === 'inspector' ? 'active' : ''}`}
                  onClick={() => {
                    setRightTab('inspector');
                    setRightSidebarOpen(true);
                  }}
                  title="Element Inspector"
                  aria-label="Element Inspector"
                >
                  <InspectorIcon size={18} />
                </button>
                <button
                  className={`collapsed-tab-btn ${rightTab === 'structure' ? 'active' : ''}`}
                  onClick={() => {
                    setRightTab('structure');
                    setRightSidebarOpen(true);
                  }}
                  title={`Structure Tree (${nodeCount} nodes)`}
                  aria-label="Structure Tree"
                >
                  <StructureIcon size={18} />
                </button>
              </div>

              <button
                type="button"
                className="collapsed-strip-expand-btn"
                onClick={() => setRightSidebarOpen(true)}
                title="Expand Secondary Sidebar (Ctrl+J)"
                aria-label="Expand Secondary Sidebar"
              >
                <ChevronLeftIcon size={14} />
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Status Bar */}
      <StatusBar
        activeFile={activeTab}
        problems={validationResult.problems}
        nodeCount={nodeCount}
        beamCount={beamCount}
        triangleCount={triangleCount}
        quadCount={quadCount}
        cursorPos={cursorPos}
        bottomPanelOpen={bottomPanelOpen}
        onToggleBottomPanel={() => setBottomPanelOpen(prev => !prev)}
        simStatus={simStatus}
        onToggleSimConnection={toggleSimConnection}
        onReloadVehicleInSim={handleReloadActiveVehicle}
      />

      {/* New Vehicle Mod Project Wizard Modal */}
      <NewVehicleModal
        isOpen={isNewVehicleModalOpen}
        onClose={() => setIsNewVehicleModalOpen(false)}
        currentWorkspacePath={workspacePath}
        onVehicleCreated={handleVehicleProjectCreated}
      />

      {/* Blueprint Reference Image Calibration Modal */}
      <BlueprintOverlayModal
        isOpen={blueprintModalOpen}
        onClose={() => setBlueprintModalOpen(false)}
        blueprintConfig={blueprintConfig}
        onChangeBlueprintConfig={setBlueprintConfig}
      />

      {/* Wavefront OBJ <-> JBeam Converter Modal */}
      <ObjConverterModal
        isOpen={objModalOpen}
        onClose={() => setObjModalOpen(false)}
        activePartData={activeViewportParts ? Object.values(activeViewportParts).filter(p => p && typeof p === 'object')[0] : null}
        onImportJBeamText={(importedText, pName) => openContentAsTab(`${pName || 'imported'}.jbeam`, `${pName || 'imported'}.jbeam`, importedText)}
      />

      {/* Early Beta Safety Caution Notice Modal */}
      <BetaCautionModal
        isOpen={showBetaCaution}
        version={APP_VERSION}
        onClose={() => setShowBetaCaution(false)}
        onAcknowledge={handleAcknowledgeCaution}
      />

      {/* Unsaved Assembly Config Changes Confirmation Dialog */}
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
                  <>Save changes to config <strong>{unsavedAssemblyModal.dirtyTabs[0].title}</strong> before closing?</>
                ) : (
                  <>Save changes to <strong>{unsavedAssemblyModal.dirtyTabs.length} unsaved configs</strong> before closing?</>
                )}
              </p>
              <p className="bng-dialog-subtext">
                Your .pc slot and tuning edits will be lost if you close without saving.
              </p>
            </div>
            <div className="bng-dialog-actions">
              <button
                type="button"
                className="bng-btn danger"
                onClick={handleDiscardAssemblyClose}
              >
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

      {/* Unsaved Changes Confirmation Dialog */}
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
                Do you want to save the changes you made to <strong>{unsavedModalTab.title}</strong>?
              </p>
              <p className="bng-dialog-subtext">
                Your changes will be lost if you close this file without saving.
              </p>
            </div>
            <div className="bng-dialog-actions">
              <button
                type="button"
                className="bng-btn danger"
                onClick={handleDiscardAndClose}
              >
                Don't Save
              </button>
              <button
                type="button"
                className="bng-btn secondary"
                onClick={handleCancelClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="bng-btn primary"
                onClick={handleConfirmSaveAndClose}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      <GlobalTooltip />
    </div>
  );
}

export default App;
