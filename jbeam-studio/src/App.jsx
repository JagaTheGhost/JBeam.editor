import React, { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

// Configure Monaco Environment for local web worker support
if (typeof window !== 'undefined') {
  let cachedFallbackWorkerUrl = null;
  window.MonacoEnvironment = {
    getWorker() {
      // Reuse a single fallback worker blob URL to eliminate repeated Blob allocations
      if (!cachedFallbackWorkerUrl) {
        const blob = new Blob([`self.onmessage = function () {};`], { type: 'application/javascript' });
        cachedFallbackWorkerUrl = URL.createObjectURL(blob);
      }
      return new Worker(cachedFallbackWorkerUrl);
    }
  };
}

loader.config({ monaco });

// JBeam Language & AST
import { registerJBeamLanguage, JBEAM_LANGUAGE_ID, setSymmetryGetter } from './features/jbeam/monacoJBeam.js';
import { validateJBeamDocument } from './features/jbeam/jbeamValidator.js';
import {
  updateBeamPropertiesLossless,
  getPartPrefix,
  insertRowsIntoSectionLossless,
  updateTorqueTablePointLossless,
  scaleTorqueTableLossless,
  updateSectionPropertyLossless
} from './features/jbeam/astUpdater.js';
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
  getAssembledPartsWithVisibility,
  buildCompositeVehicleData
} from './features/assembly/assemblyResolver.js';
import NewVehicleModal from './features/templates/NewVehicleModal.jsx';
import { DaeMeshPanel } from './features/meshes/DaeMeshPanel.jsx';

// Studio Tools (Blueprints, OBJ Converter & Dedicated Mechanical Workspace)
import { DEFAULT_BLUEPRINT_CONFIG } from './features/viewport/blueprintManager.js';
import { BlueprintOverlayModal } from './features/viewport/BlueprintOverlayModal.jsx';
import { ObjConverterModal } from './features/jbeam/ObjConverterModal.jsx';
import { SystemPlacerModal } from './features/templates/SystemPlacerModal.jsx';
import { extractMechanicalOverview } from './features/mechanical/mechanicalExtractor.js';
import {
  AssemblyWorkspaceHeader,
  AssemblySlotsPane,
  AssemblyStudioPane
} from './features/assembly/AssemblyWorkspaceView.jsx';
import {
  MechanicalWorkspaceHeader,
  MechanicalLeftPane,
  MechanicalCenterCanvas,
  MechanicalCompanionHeader,
  MechanicalRightInspector
} from './features/mechanical/MechanicalWorkspaceView.jsx';
import { MechanicalViewport3D } from './features/mechanical/MechanicalViewport3D.jsx';
import { MechanicalCodeViewer } from './features/mechanical/MechanicalCodeViewer.jsx';
import {
  addPowertrainDeviceInText,
  connectPowertrainDeviceInText,
  removePowertrainDeviceInText,
  updateGearboxRatiosInText,
  generateModularPowertrainFiles,
  generateSingleMechanicalPart
} from './features/powertrain/powertrainParser.js';
import {
  loadWorkspacePrefs,
  saveWorkspacePrefs,
  VALID_WORKSPACE_IDS
} from './features/workspaces/workspaceRegistry.js';
import { extractSystemsOverview } from './features/systems/systemsExtractor.js';
import {
  insertTriggerLossless,
  insertPropLossless,
  insertBulbSlotLossless,
  insertCameraLossless,
  updateSystemItemInText,
  deleteSystemItemInText
} from './features/systems/systemsAstUpdater.js';
import { SystemsViewport3D } from './features/systems/SystemsViewport3D.jsx';
import {
  SystemsWorkspaceHeader,
  SystemsLeftPane,
  SystemsRightInspector
} from './features/systems/SystemsWorkspaceView.jsx';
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
import { HistoryManager } from './features/jbeam/historyManager.js';
import {
  loadSavedWorkspacePath,
  saveWorkspacePath,
  isBetaCautionSuppressed,
  setBetaCautionSuppressed
} from './infrastructure/sessionStorage.js';

export const APP_VERSION = 'v0.5';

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

  // Left Sidebar Tab State & Active Workspace State
  const [initialLayout] = useState(() => loadLayoutPrefs());
  const [workspacePrefs, setWorkspacePrefs] = useState(() => loadWorkspacePrefs());
  const activeWorkspace = workspacePrefs.activeWorkspace || 'jbeam';
  useEffect(() => {
    saveWorkspacePrefs(workspacePrefs);
  }, [workspacePrefs]);
  const prevJbeamViewportSourceRef = useRef('activeDocument');
  const [leftTab, setLeftTab] = useState(() =>
    (initialLayout.leftTab === 'assembly' || initialLayout.leftTab === 'mechanical')
      ? 'files'
      : (initialLayout.leftTab || 'files')
  ); // 'files' | 'meshes'
  const [mountedLeftTabs, setMountedLeftTabs] = useState(() => new Set([
    (initialLayout.leftTab === 'assembly' || initialLayout.leftTab === 'mechanical')
      ? 'files'
      : (initialLayout.leftTab || 'files'),
    'files'
  ]));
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
  const compositeVehiclePartsRef = useRef(compositeVehicleParts);
  compositeVehiclePartsRef.current = compositeVehicleParts;

  // Dedicated Mechanical & Systems Composite States (declared before common-part resolvers)
  const [mechSlotOverrides, setMechSlotOverrides] = useState({});
  const [mechCompositeParts, setMechCompositeParts] = useState(null);
  const [sysPartScope, setSysPartScope] = useState('default'); // 'default' | 'systems' | 'all'
  const [sysConfigFile, setSysConfigFile] = useState(null); // null = auto (.pc or default), '__default_slots__', or .pc fileName
  const [sysAssembledCompositeParts, setSysAssembledCompositeParts] = useState(null);
  const [sysAllCompositeParts, setSysAllCompositeParts] = useState(null);
  const sysResolvedConfigFile = useMemo(() => {
    if (sysConfigFile) return sysConfigFile;
    if (activeConfigName) return activeConfigName;
    if (workspaceIndex.defaultPc) return workspaceIndex.defaultPc;
    const firstPc = workspaceIndex.configurations?.[0]?.fileName;
    return firstPc || '__default_slots__';
  }, [sysConfigFile, activeConfigName, workspaceIndex.defaultPc, workspaceIndex.configurations]);

  const sysActiveConfig = useMemo(() => {
    if (!sysResolvedConfigFile || sysResolvedConfigFile === '__default_slots__') return null;
    return (workspaceIndex.configurations || []).find(c => c.fileName === sysResolvedConfigFile) || null;
  }, [sysResolvedConfigFile, workspaceIndex.configurations]);

  const sysRootPart = useMemo(() => {
    if (sysActiveConfig?.mainPartName && workspaceIndex.partsMap?.[sysActiveConfig.mainPartName]) {
      return sysActiveConfig.mainPartName;
    }
    return activeRootPart || workspaceIndex.rootParts?.[0]?.partName || '';
  }, [sysActiveConfig, activeRootPart, workspaceIndex.partsMap, workspaceIndex.rootParts]);

  const sysConfigParts = sysActiveConfig?.parts || EMPTY_ASSEMBLY_MAP;
  const sysConfigVars = sysActiveConfig?.vars || activeConfigVars || EMPTY_ASSEMBLY_MAP;
  const sysConfigPaints = (sysActiveConfig?.paints?.length ? sysActiveConfig.paints : activeAssemblyTab?.paints) || null;

  const sysTree = useMemo(() => {
    if (!sysRootPart || !workspaceIndex.partsMap?.[sysRootPart]) return null;
    return resolveAssemblyTree(
      sysRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      sysConfigParts
    );
  }, [sysRootPart, workspaceIndex, sysConfigParts]);
  const mechRootPart = useMemo(
    () => workspaceIndex.rootParts?.[0]?.partName || '',
    [workspaceIndex.rootParts]
  );

  // Global Multi-File Undo / Redo History
  const historyManagerRef = useRef(null);
  if (!historyManagerRef.current) {
    historyManagerRef.current = new HistoryManager(200);
  }
  const isApplyingHistoryRef = useRef(false);
  const [, setHistoryVersion] = useState(0);
  const bumpHistoryVersion = useCallback(() => setHistoryVersion(v => v + 1), []);
  const [viewportSource, setViewportSource] = useState('activeDocument'); // 'activeDocument', 'openTabs' (Multi-Part Linkage), or 'assembly'
  const handleSelectWorkspace = useCallback((nextWorkspaceId) => {
    if (!VALID_WORKSPACE_IDS.includes(nextWorkspaceId)) return;
    setWorkspacePrefs(prev => {
      const current = prev.activeWorkspace || 'jbeam';
      if (current === nextWorkspaceId) return prev;
      if (current === 'jbeam') {
        prevJbeamViewportSourceRef.current = viewportSource;
      }
      if (nextWorkspaceId === 'assembly' && compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0) {
        setViewportSource('assembly');
      } else if (nextWorkspaceId === 'jbeam' && prevJbeamViewportSourceRef.current) {
        setViewportSource(prevJbeamViewportSourceRef.current);
      }
      return { ...prev, activeWorkspace: nextWorkspaceId };
    });
  }, [viewportSource, compositeVehicleParts]);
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
    const startWsAsmLeft = workspacePrefs.assembly.leftWidth;
    const startWsAsmRight = workspacePrefs.assembly.rightWidth;
    const startWsMechLeft = workspacePrefs.mechanical.leftWidth;
    const startWsMechRight = workspacePrefs.mechanical.rightWidth;
    const startWsSysLeft = workspacePrefs.systems?.leftWidth ?? 280;
    const startWsSysRight = workspacePrefs.systems?.rightWidth ?? 335;

    const onPointerMove = (moveEvent) => {
      if (type === 'left-sidebar') {
        const delta = moveEvent.clientX - startX;
        setLeftSidebarWidth(Math.max(180, Math.min(900, startLeftW + delta)));
      } else if (type === 'right-sidebar') {
        const delta = startX - moveEvent.clientX;
        setRightSidebarWidth(Math.max(200, Math.min(520, startRightW + delta)));
      } else if (type === 'ws-assembly-left') {
        const delta = moveEvent.clientX - startX;
        setWorkspacePrefs(prev => ({
          ...prev,
          assembly: { ...prev.assembly, leftWidth: Math.max(260, Math.min(560, startWsAsmLeft + delta)) }
        }));
      } else if (type === 'ws-assembly-right') {
        const delta = startX - moveEvent.clientX;
        setWorkspacePrefs(prev => ({
          ...prev,
          assembly: { ...prev.assembly, rightWidth: Math.max(260, Math.min(520, startWsAsmRight + delta)) }
        }));
      } else if (type === 'ws-mechanical-left') {
        const delta = moveEvent.clientX - startX;
        setWorkspacePrefs(prev => ({
          ...prev,
          mechanical: { ...prev.mechanical, leftWidth: Math.max(220, Math.min(440, startWsMechLeft + delta)) }
        }));
      } else if (type === 'ws-mechanical-right') {
        const delta = startX - moveEvent.clientX;
        setWorkspacePrefs(prev => ({
          ...prev,
          mechanical: { ...prev.mechanical, rightWidth: Math.max(280, Math.min(820, startWsMechRight + delta)) }
        }));
      } else if (type === 'ws-systems-left') {
        const delta = moveEvent.clientX - startX;
        setWorkspacePrefs(prev => ({
          ...prev,
          systems: { ...prev.systems, leftWidth: Math.max(220, Math.min(440, startWsSysLeft + delta)) }
        }));
      } else if (type === 'ws-systems-right') {
        const delta = startX - moveEvent.clientX;
        setWorkspacePrefs(prev => ({
          ...prev,
          systems: { ...prev.systems, rightWidth: Math.max(260, Math.min(520, startWsSysRight + delta)) }
        }));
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
  }, [leftSidebarWidth, rightSidebarWidth, bottomPanelHeight, splitRatio, leftSidebarOpen, rightSidebarOpen, workspacePrefs]);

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

  // Auto-detect BeamNG.drive installation on startup
  useEffect(() => {
    if (appSettings.beamngCommonAccess === 'denied' || appSettings.beamngGamePath) return;
    if (!window.jbeamAPI?.detectBeamngInstall) return;
    let cancelled = false;
    window.jbeamAPI.detectBeamngInstall()
      .then((res) => {
        if (!cancelled && res?.found && res.gamePath) {
          handleUpdateAppSettings({
            ...appSettings,
            beamngCommonAccess: 'granted',
            beamngGamePath: res.gamePath
          });
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [appSettings.beamngCommonAccess, appSettings.beamngGamePath]);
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
  const monacoDisposablesRef = useRef([]);
  const monacoHoverRafRef = useRef(0);
  const activeViewportPartsRef = useRef(null);
  const clearSelectionRef = useRef(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    return () => {
      if (monacoHoverRafRef.current) {
        cancelAnimationFrame(monacoHoverRafRef.current);
        monacoHoverRafRef.current = 0;
      }
      for (const d of monacoDisposablesRef.current) {
        try { d?.dispose?.(); } catch (_) {}
      }
      monacoDisposablesRef.current = [];
    };
  }, []);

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

  // Switch Left Sidebar Tab (Files / Meshes; Assembly & Mechanical route to their dedicated Workspaces)
  const handleSwitchLeftTab = useCallback((targetTab) => {
    if (targetTab === 'assembly' || targetTab === 'mechanical') {
      handleSelectWorkspace(targetTab);
      return;
    }
    if (targetTab === 'meshes') {
      setLeftTab('meshes');
      startTransition(() => {
        openSpecialTab('meshes');
      });
      return;
    }
    setLeftTab(prevTab => {
      if (prevTab === targetTab) return prevTab;
      if (prevTab === 'assembly' || prevTab === 'mechanical') {
        const restored = (prevViewportSourceBeforeAssemblyRef.current && prevViewportSourceBeforeAssemblyRef.current !== 'assembly')
          ? prevViewportSourceBeforeAssemblyRef.current
          : 'activeDocument';
        startTransition(() => {
          setViewportSource(restored);
        });
      }
      return targetTab;
    });
  }, [handleSelectWorkspace, openSpecialTab]);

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

  // Studio Tools State (Blueprints, Wavefront OBJ Converter, & 0.40 Placers)
  const [blueprintConfig, setBlueprintConfig] = useState(DEFAULT_BLUEPRINT_CONFIG);
  const [blueprintModalOpen, setBlueprintModalOpen] = useState(false);
  const [objModalOpen, setObjModalOpen] = useState(false);
  const [systemPlacerModalOpen, setSystemPlacerModalOpen] = useState(false);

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

  // Auto-select and load discovered DAE files in workspace on initial load (all models if multiple exist)
  useEffect(() => {
    if (selectedDaePath === '__none__') return;
    if (discoveredDaeFiles && discoveredDaeFiles.length > 0 && !visualMeshDaeText && !selectedDaePath) {
      if (discoveredDaeFiles.length > 1 && window.jbeamAPI?.readFile) {
        setSelectedDaePath('__all__');
        handleSelectAllDiscoveredDae();
      } else {
        const daePath = discoveredDaeFiles[0].path;
        handleSelectDiscoveredDae(daePath);
      }
    }
  }, [discoveredDaeFiles, visualMeshDaeText, selectedDaePath, handleSelectDiscoveredDae, handleSelectAllDiscoveredDae]);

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

    for (const d of monacoDisposablesRef.current) {
      try { d?.dispose?.(); } catch (_) {}
    }
    monacoDisposablesRef.current = [];

    // Synchronize selection: single cursor click or multi-line range selection selects elements in 3D & Inspector
    const selDisposable = editor.onDidChangeCursorSelection((e) => {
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
    const moveDisposable = editor.onMouseMove((e) => {
      if (monacoHoverRafRef.current) {
        cancelAnimationFrame(monacoHoverRafRef.current);
        monacoHoverRafRef.current = 0;
      }
      if (!e.target || !e.target.position) {
        setCodeHoveredElement(null);
        return;
      }
      const pos = e.target.position;
      monacoHoverRafRef.current = requestAnimationFrame(() => {
        monacoHoverRafRef.current = 0;
        const model = editor.getModel();
        if (!model) return;
        const element = resolveHoveredJBeamElement(model, pos.lineNumber, pos.column, validationResultRef.current);
        setCodeHoveredElement(element);
      });
    });

    const leaveDisposable = editor.onMouseLeave(() => {
      if (monacoHoverRafRef.current) {
        cancelAnimationFrame(monacoHoverRafRef.current);
        monacoHoverRafRef.current = 0;
      }
      setCodeHoveredElement(null);
    });

    monacoDisposablesRef.current = [selDisposable, moveDisposable, leaveDisposable].filter(Boolean);

    if (activeTab) {
      runValidation(activeTab.content, activeTab.filePath || activeTab.title);
    }
  };

  // Editor Content Change Handler (Code -> Viewport sync + Global Typing History)
  const handleEditorChange = (newContent) => {
    if (newContent === undefined) return;
    const curId = activeTabIdRef.current || activeTabId;
    const curTabs = tabsRef.current || tabs || [];
    const target = curTabs.find(t => t.id === curId);
    if (!target || target.content === newContent) return;

    if (!isApplyingHistoryRef.current && historyManagerRef.current) {
      historyManagerRef.current.recordEdit({
        tabId: curId,
        filePath: target.filePath || null,
        beforeText: target.content ?? '',
        afterText: newContent,
        label: 'Typing',
        typing: true
      });
      bumpHistoryVersion();
    }

    const updatedTabs = curTabs.map(tab =>
      tab.id === curId
        ? { ...tab, content: newContent, isDirty: true }
        : tab
    );
    if (tabsRef.current) tabsRef.current = updatedTabs;
    setTabs(updatedTabs);
  };

  const {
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
    compositeVehiclePartsRef,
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
    historyManagerRef,
    isApplyingHistoryRef,
    onHistoryStateChange: bumpHistoryVersion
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

  // Global Multi-File Undo & Redo Actions (works across JBeam, Assembly & Mechanical workspaces)
  const applyHistoryGroup = useCallback((group, isUndo) => {
    if (!group || !Array.isArray(group.entries) || group.entries.length === 0) return false;
    const allTabs = tabsRef.current || tabs || [];
    const curActiveId = activeTabIdRef.current || activeTabId;
    const patchMap = new Map();

    for (const en of group.entries) {
      const targetText = isUndo ? en.beforeText : en.afterText;
      if (en.tabId && targetText !== undefined) {
        patchMap.set(en.tabId, targetText);
      }
    }
    if (patchMap.size === 0) return false;

    isApplyingHistoryRef.current = true;
    try {
      const nextTabs = allTabs.map(t => (
        patchMap.has(t.id)
          ? { ...t, content: patchMap.get(t.id), isDirty: true }
          : t
      ));
      if (tabsRef.current) tabsRef.current = nextTabs;
      setTabs(nextTabs);

      if (patchMap.has(curActiveId)) {
        const activeNextText = patchMap.get(curActiveId);
        const curTab = nextTabs.find(t => t.id === curActiveId);
        if (activeTabRef.current && curTab) {
          activeTabRef.current = curTab;
        }
        if (editorRef.current) {
          const model = editorRef.current.getModel();
          if (model && model.getValue() !== activeNextText) {
            editorRef.current.executeEdits(isUndo ? 'global-undo' : 'global-redo', [
              { range: model.getFullModelRange(), text: activeNextText }
            ]);
            editorRef.current.pushUndoStop();
          }
        }
        if (curTab) {
          runValidation(activeNextText, curTab.filePath || curTab.title);
        }
      }
    } finally {
      isApplyingHistoryRef.current = false;
      bumpHistoryVersion();
    }
    return true;
  }, [activeTabId, tabs, runValidation, bumpHistoryVersion]);

  const handleUndo = useCallback(() => {
    const hm = historyManagerRef.current;
    if (hm && hm.canUndo) {
      const group = hm.undo();
      if (group && applyHistoryGroup(group, true)) {
        return;
      }
    }
    if (editorRef.current) {
      const undoAction = editorRef.current.getAction('undo');
      if (undoAction) undoAction.run();
      else editorRef.current.trigger('toolbar', 'undo', null);
    }
  }, [applyHistoryGroup]);

  const handleRedo = useCallback(() => {
    const hm = historyManagerRef.current;
    if (hm && hm.canRedo) {
      const group = hm.redo();
      if (group && applyHistoryGroup(group, false)) {
        return;
      }
    }
    if (editorRef.current) {
      const redoAction = editorRef.current.getAction('redo');
      if (redoAction) redoAction.run();
      else editorRef.current.trigger('toolbar', 'redo', null);
    }
  }, [applyHistoryGroup]);

  // Global Undo / Redo Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z) & Workspace Switch (Ctrl+Alt+1/2/3)
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.altKey) {
        if (e.code === 'Digit1' || e.key === '1') {
          e.preventDefault();
          handleSelectWorkspace('jbeam');
          return;
        }
        if (e.code === 'Digit2' || e.key === '2') {
          e.preventDefault();
          handleSelectWorkspace('assembly');
          return;
        }
        if (e.code === 'Digit3' || e.key === '3') {
          e.preventDefault();
          handleSelectWorkspace('mechanical');
          return;
        }
        if (e.code === 'Digit4' || e.key === '4') {
          e.preventDefault();
          handleSelectWorkspace('systems');
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const activeEl = document.activeElement;
        const tag = activeEl?.tagName;
        const isMonacoInput = Boolean(activeEl?.closest?.('.monaco-editor'));
        if (tag === 'INPUT' || (tag === 'TEXTAREA' && !isMonacoInput)) return;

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
  }, [handleUndo, handleRedo, handleSelectWorkspace]);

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

  // Read part file content from open tab (slash/case-normalized), common parts cache, native IPC, or browser workspace
  const readPartFileContent = useCallback(async (filePath) => {
    if (!filePath) return null;
    const normTarget = String(filePath).replace(/\\/g, '/').toLowerCase();
    const curTabs = tabsRef.current || tabs || [];
    const openTab = curTabs.find(t => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === normTarget);
    if (openTab && openTab.content !== undefined) return openTab.content;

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
    setMechSlotOverrides({});
    if (!folderPath) {
      setWorkspaceIndex({ partsMap: {}, slotTypeMap: {}, configurations: [], rootParts: [], nodeToPartMap: {} });
      setMechCompositeParts(null);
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
          const defaultPcNorm = (index.defaultPc || '').toLowerCase().replace(/\.pc$/i, '');
          const firstCfg = (defaultPcNorm
            ? index.configurations.find(c =>
                (c.fileName || '').toLowerCase().replace(/\.pc$/i, '') === defaultPcNorm ||
                (c.configurationName || '').toLowerCase() === defaultPcNorm
              )
            : null) || index.configurations[0];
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
      activeSlotSelections,
      new Set(),
      0,
      null,
      activeConfigVars
    );
  }, [activeRootPart, workspaceIndex, activeSlotSelections, activeConfigVars]);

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
        const activeParts = getAssembledPartsWithVisibility(assemblyTree, partVisibility);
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
          slotTypes: pDesc.slotTypes,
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

      if (!hasCatalog || (!activeRootPart && !mechRootPart && Object.keys(modPartsMap).length === 0)) {
        commonPartsContentRef.current = {};
        if (Object.keys(modPartsMap).length === Object.keys(prev.partsMap || {}).length) {
          return prev;
        }
        return { ...prev, partsMap: modPartsMap, slotTypeMap: modSlotTypeMap };
      }

      // 2. Walk Assembly, Mechanical, and loose/default mod slots to find used common parts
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

      function walkSlots(partName, selections) {
        if (!partName || visited.has(`${partName}::${selections === mechSlotOverrides ? 'm' : 'a'}`)) return;
        visited.add(`${partName}::${selections === mechSlotOverrides ? 'm' : 'a'}`);
        const partInfo = modPartsMap[partName] || catalogParts[partName];
        if (!partInfo) return;

        for (const slot of partInfo.slots || []) {
          let chosen = selections?.[slot.name];
          if (chosen === undefined) chosen = slot.default;
          if (!chosen || chosen === 'none' || (typeof chosen === 'string' && chosen.startsWith('$='))) continue;

          recordCommon(chosen, slot.name);
          walkSlots(chosen, selections);
        }
      }

      if (activeRootPart) walkSlots(activeRootPart, activeSlotSelections);
      if (mechRootPart) walkSlots(mechRootPart, mechSlotOverrides);
      if (sysRootPart) walkSlots(sysRootPart, sysConfigParts);
      // Also resolve common defaults referenced anywhere in modPartsMap when loose-mod or Systems 'all' scope is active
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
        const types = pDesc.slotTypes && pDesc.slotTypes.length > 0 ? pDesc.slotTypes : [pDesc.slotType || 'main'];
        for (const st of types) {
          if (!mergedSlotTypes[st]) mergedSlotTypes[st] = [];
          if (!mergedSlotTypes[st].some(x => x.partName === pDesc.partName)) {
            mergedSlotTypes[st] = [...mergedSlotTypes[st], pDesc];
          }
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
  }, [activeRootPart, activeSlotSelections, mechRootPart, mechSlotOverrides, sysRootPart, sysConfigParts, sysPartScope, commonCatalogVersion, appSettings.beamngCommonAccess]);

  // On-demand exact-folder & mesh-indexed DAE loader (loads wheel/tire/common DAEs needed by active flexbodies)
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
                const defaultPcNorm = (index.defaultPc || '').toLowerCase().replace(/\.pc$/i, '');
                const firstCfg = (defaultPcNorm
                  ? index.configurations.find(c =>
                      (c.fileName || '').toLowerCase().replace(/\.pc$/i, '') === defaultPcNorm ||
                      (c.configurationName || '').toLowerCase() === defaultPcNorm
                    )
                  : null) || index.configurations[0];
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
    setMechCompositeParts(null);
    setSysAllCompositeParts(null);
    setAssemblyTabs([]);
    setActiveAssemblyTabId(null);
    setCompareAssemblyTabId(null);
    setValidationResult({ isValid: true, problems: [], parts: {} });
    bgValidationCacheRef.current.clear();
    historyManagerRef.current?.clear();
    commonPartsContentRef.current = {};
    fileTextCacheRef.current = {};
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
    handleSelectWorkspace('assembly');
    setViewportSource('assembly');
  }, [scanAndIndexWorkspace, openContentAsTab, handleLoadDaeContent, handleSelectWorkspace]);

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

  // Toggle App-Wide Settings Overlay on Ctrl+,
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setIsSettingsOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync viewportSource and left sidebar controls when switching into/out of Assembly or Meshes editor tabs
  const prevActiveTabTypeRef = useRef(activeTab?.tabType || 'file');
  useEffect(() => {
    const nextType = activeTab?.tabType || 'file';
    const prevType = prevActiveTabTypeRef.current;
    prevActiveTabTypeRef.current = nextType;
    if (nextType === prevType) return;

    if (nextType === 'assembly') {
      handleSelectWorkspace('assembly');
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
  }, [activeTab?.tabType, viewportSource, handleSelectWorkspace]);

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
  useEffect(() => {
    const openIds = new Set((tabs || []).map(t => t.id));
    for (const key of bgValidationCacheRef.current.keys()) {
      if (!openIds.has(key)) {
        bgValidationCacheRef.current.delete(key);
      }
    }
  }, [tabs]);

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

  const neededCommonMeshNamesKey = React.useMemo(() => {
    const sources = [compositeVehicleParts, mechCompositeParts, sysAllCompositeParts, activeViewportParts].filter(Boolean);
    const names = new Set();
    for (const partsObj of sources) {
      if (typeof partsObj !== 'object') continue;
      for (const [k, part] of Object.entries(partsObj)) {
        if (k === '__meta' || !part || typeof part !== 'object') continue;
        if (part.flexbodies && typeof part.flexbodies === 'object') {
          for (const fb of Object.values(part.flexbodies)) {
            if (fb && typeof fb === 'object' && typeof fb.mesh === 'string' && fb.mesh.trim()) {
              names.add(fb.mesh.trim());
            }
          }
        }
        if (part.props && typeof part.props === 'object') {
          for (const pr of Object.values(part.props)) {
            if (!pr || typeof pr !== 'object') continue;
            const m = typeof pr.mesh === 'string' ? pr.mesh.trim() : '';
            if (m && m !== 'SPOTLIGHT' && m !== 'POINTLIGHT') names.add(m);
            if (typeof pr.flareName === 'string' && pr.flareName.trim()) names.add(pr.flareName.trim());
          }
        }
      }
    }
    return Array.from(names).sort().join('|');
  }, [compositeVehicleParts, mechCompositeParts, sysAllCompositeParts, activeViewportParts]);

  useEffect(() => {
    if (
      appSettings.beamngCommonAccess !== 'granted' ||
      !appSettings.beamngGamePath ||
      (!usedCommonDaeDirsKey && !neededCommonMeshNamesKey) ||
      !window.jbeamAPI?.readBeamngCommonDaesExact
    ) {
      setCommonDaeModels(prev => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    const dirs = usedCommonDaeDirsKey ? usedCommonDaeDirsKey.split('|').filter(Boolean) : [];
    const meshNames = neededCommonMeshNamesKey ? neededCommonMeshNamesKey.split('|').filter(Boolean) : [];

    window.jbeamAPI.readBeamngCommonDaesExact(appSettings.beamngGamePath, dirs, meshNames)
      .then((res) => {
        if (!cancelled && res?.success && Array.isArray(res.files)) {
          setCommonDaeModels(res.files);
        }
      })
      .catch(() => {
        if (!cancelled) setCommonDaeModels(prev => (prev.length === 0 ? prev : []));
      });

    return () => { cancelled = true; };
  }, [usedCommonDaeDirsKey, neededCommonMeshNamesKey, appSettings.beamngCommonAccess, appSettings.beamngGamePath]);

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

  const handleInsertPlacerSections = useCallback((batches) => {
    if (!Array.isArray(batches) || batches.length === 0) return;
    const partEntries = Object.entries(activeViewportParts || {}).filter(([k, p]) => k !== '__meta' && p && typeof p === 'object');
    const targetPartKey = partEntries[0]?.[0] || 'main';
    const targetTab = resolveTabForPartOrNode?.({ partName: targetPartKey }) || activeTab;
    if (!targetTab || targetTab.tabType !== 'code') return;

    let text = targetTab.content || '';
    for (const batch of batches) {
      if (!batch?.sectionName || !Array.isArray(batch.rows) || batch.rows.length === 0) continue;
      const res = insertRowsIntoSectionLossless(text, targetPartKey, batch.sectionName, batch.rows, batch.defaultHeader);
      if (res && !res.error && res.updatedText) {
        text = res.updatedText;
      }
    }
    if (text !== targetTab.content) {
      applyEditToTab(targetTab.id, text, 'system-placer');
      if (targetTab.id === activeTab?.id) {
        runValidation(text, targetTab.id);
      }
    }
  }, [activeViewportParts, resolveTabForPartOrNode, activeTab, applyEditToTab, runValidation]);

  // Dedicated Mechanical Workspace State (100% independent of Assembly .pc configs)
  const [mechSelectedCategory, setMechSelectedCategory] = useState(null);
  const [mechSelectedItemId, setMechSelectedItemId] = useState(null);
  const [mechSelectedItemData, setMechSelectedItemData] = useState(null);
  const [mechCodeFilePath, setMechCodeFilePath] = useState(null);
  const [mechCodeRevealTarget, setMechCodeRevealTarget] = useState(null);
  const [mechFocusTrigger, setMechFocusTrigger] = useState(null);
  const [mechPickMode, setMechPickMode] = useState(false);
  const [mechPickedNodes, setMechPickedNodes] = useState([]);

  // Open or look up a JBeam tab silently WITHOUT hijacking JBeam workspace's activeTabId
  const resolveOrOpenTabForPart = useCallback(async (targetPartKey, preferredPath = null) => {
    const normPath = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
    const curTabs = tabsRef.current || tabs || [];

    if (preferredPath) {
      const normPref = normPath(preferredPath);
      const byPref = curTabs.find(t => t.filePath && normPath(t.filePath) === normPref);
      if (byPref) return byPref;
    }

    const resolved = resolveTabForPartOrNode?.({ partName: targetPartKey });
    if (resolved?.tab && !resolved.isFallback && (resolved.tab.tabType === 'code' || !resolved.tab.tabType)) {
      return resolved.tab;
    }

    const filePath = preferredPath ||
      workspaceIndex?.partsMap?.[targetPartKey]?.filePath ||
      compositeVehicleParts?.[targetPartKey]?.__filePath;

    if (filePath) {
      const norm = normPath(filePath);
      const byPath = curTabs.find(t => t.filePath && normPath(t.filePath) === norm);
      if (byPath) return byPath;

      const content = await readPartFileContent(filePath);
      if (content !== null && content !== undefined) {
        const fileName = filePath.split(/[\\/]/).pop();
        const newTab = {
          id: `tab-mech-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: fileName,
          filePath,
          content,
          tabType: 'code',
          isDirty: false
        };
        if (tabsRef.current && !tabsRef.current.some(t => t.filePath && normPath(t.filePath) === norm)) {
          tabsRef.current = [...tabsRef.current, newTab];
        }
        setTabs(prev => {
          if (prev.some(t => t.filePath && normPath(t.filePath) === norm)) return prev;
          return [...prev, newTab];
        });
        return newTab;
      }
    }

    return resolved?.tab || (activeTab && (activeTab.tabType === 'code' || !activeTab.tabType) ? activeTab : null);
  }, [resolveTabForPartOrNode, workspaceIndex, compositeVehicleParts, tabs, readPartFileContent, activeTab]);

  const handleCommitTorquePoint = useCallback(async (partName, secName, tableKey, idx, rpm, torque) => {
    const refParts = activeWorkspace === 'mechanical' ? compositeVehicleParts || activeViewportParts : activeViewportParts;
    const partEntries = Object.entries(refParts || {}).filter(([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object');
    const targetPartKey = partName || partEntries[0]?.[0] || 'main';
    const targetTab = await resolveOrOpenTabForPart(targetPartKey);
    if (!targetTab) return;

    const res = updateTorqueTablePointLossless(targetTab.content || '', targetPartKey, secName || 'mainEngine', tableKey || 'torque', idx, rpm, torque);
    if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, res.updatedText, 'dyno-curve-drag');
      if (targetTab.id === activeTab?.id) {
        runValidation(res.updatedText, targetTab.id);
      }
    }
  }, [activeWorkspace, compositeVehicleParts, activeViewportParts, resolveOrOpenTabForPart, applyEditToTab, activeTab, runValidation]);

  const handleScaleTorqueLayer = useCallback(async (partName, secName, tableKey, scale) => {
    const refParts = activeWorkspace === 'mechanical' ? compositeVehicleParts || activeViewportParts : activeViewportParts;
    const partEntries = Object.entries(refParts || {}).filter(([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object');
    let targetPartKey = partName || partEntries[0]?.[0] || 'main';
    for (const [k, partObj] of partEntries) {
      if (partObj?.[secName || 'mainEngine']?.[tableKey]) {
        targetPartKey = k;
        break;
      }
    }
    const targetTab = await resolveOrOpenTabForPart(targetPartKey);
    if (!targetTab) return;

    const res = scaleTorqueTableLossless(targetTab.content || '', targetPartKey, secName || 'mainEngine', tableKey || 'torque', scale);
    if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, res.updatedText, 'dyno-layer-scale');
      if (targetTab.id === activeTab?.id) {
        runValidation(res.updatedText, targetTab.id);
      }
    }
  }, [activeWorkspace, compositeVehicleParts, activeViewportParts, resolveOrOpenTabForPart, applyEditToTab, activeTab, runValidation]);

  const handleCommitMechanicalSectionProp = useCallback(async (partName, sectionName, propKey, newValue) => {
    if (!partName || !sectionName || !propKey) return false;
    const targetTab = await resolveOrOpenTabForPart(partName);
    if (!targetTab) return false;
    const res = updateSectionPropertyLossless(targetTab.content || '', partName, sectionName, propKey, newValue);
    if (res && res.modified && res.updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, res.updatedText, `mech-${sectionName}-${propKey}`);
      if (targetTab.id === activeTab?.id) {
        runValidation(res.updatedText, targetTab.id);
      }
      return true;
    }
    return false;
  }, [resolveOrOpenTabForPart, applyEditToTab, activeTab, runValidation]);

  // Dedicated Mechanical Workspace Assembly & Overview (with loose-mod fallback when no "main" root exists, e.g. props like piano)
  const mechTree = useMemo(() => {
    if (!mechRootPart || !workspaceIndex.partsMap?.[mechRootPart]) return null;
    return resolveAssemblyTree(
      mechRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      mechSlotOverrides
    );
  }, [mechRootPart, workspaceIndex, mechSlotOverrides]);

  useEffect(() => {
    if (activeWorkspace !== 'mechanical' && activeWorkspace !== 'systems') return;
    const looseList = !mechTree && workspaceIndex?.partsMap
      ? Object.values(workspaceIndex.partsMap)
          .filter(p => p && p.partName && !p.isCommonPart)
          .map(p => ({ partName: p.partName, filePath: p.filePath }))
      : null;

    if (!mechTree && (!looseList || looseList.length === 0)) {
      setMechCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const activeParts = mechTree ? getActiveAssembledParts(mechTree, {}) : looseList;
        const composite = await buildCompositeVehicleData(activeParts, readPartFileContent, activeConfigVars || {});
        if (alive) setMechCompositeParts(composite);
      } catch (err) {
        console.warn('[MechanicalWorkspace] Error building independent mechanical parts:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [activeWorkspace, mechTree, workspaceIndex.partsMap, readPartFileContent, activeConfigVars, tabs]);

  // Systems Workspace independent .pc / Root Part assembled composite builder
  useEffect(() => {
    if (activeWorkspace !== 'systems' || sysPartScope === 'all') {
      if (sysPartScope === 'all') setSysAssembledCompositeParts(null);
      return;
    }
    const looseList = !sysTree && workspaceIndex?.partsMap
      ? Object.values(workspaceIndex.partsMap)
          .filter(p => p && p.partName && !p.isCommonPart)
          .map(p => ({ partName: p.partName, filePath: p.filePath }))
      : null;

    if (!sysTree && (!looseList || looseList.length === 0)) {
      setSysAssembledCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const activeParts = sysTree ? getActiveAssembledParts(sysTree, {}) : looseList;
        const composite = await buildCompositeVehicleData(activeParts, readPartFileContent, sysConfigVars || {});
        if (alive) setSysAssembledCompositeParts(composite);
      } catch (err) {
        console.warn('[SystemsWorkspace] Error building assembled systems parts:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [activeWorkspace, sysPartScope, sysTree, workspaceIndex.partsMap, readPartFileContent, sysConfigVars, tabs]);

  // Auto-load project .dae meshes when entering Systems workspace
  useEffect(() => {
    if (activeWorkspace !== 'systems') return;
    if (!discoveredDaeFiles || discoveredDaeFiles.length === 0) return;
    const hasLoadedDae = Array.isArray(visualMeshDaeText) ? visualMeshDaeText.length > 0 : Boolean(visualMeshDaeText);
    if (discoveredDaeFiles.length > 1) {
      if (!hasLoadedDae || !visualMeshName || !visualMeshName.startsWith('All Project Models')) {
        handleSelectAllDiscoveredDae();
      }
    } else if (!hasLoadedDae) {
      handleSelectDiscoveredDae(discoveredDaeFiles[0].path);
    }
  }, [activeWorkspace, visualMeshDaeText, visualMeshName, discoveredDaeFiles]);

  // Systems Workspace 'All Workspace Parts (+Upfits)' composite builder
  useEffect(() => {
    if (activeWorkspace !== 'systems') return;
    if (sysPartScope !== 'all' || !workspaceIndex?.partsMap) {
      setSysAllCompositeParts(null);
      return;
    }
    const allList = Object.values(workspaceIndex.partsMap)
      .filter(p => p && p.partName)
      .map(p => ({ partName: p.partName, filePath: p.filePath }));
    if (allList.length === 0) {
      setSysAllCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const composite = await buildCompositeVehicleData(allList, readPartFileContent, activeConfigVars || {});
        if (alive) setSysAllCompositeParts(composite);
      } catch (err) {
        console.warn('[SystemsWorkspace] Error building all-parts composite:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [activeWorkspace, sysPartScope, workspaceIndex.partsMap, readPartFileContent, activeConfigVars, tabs]);

  const mechVariantSlots = useMemo(() => {
    if (!mechTree || !workspaceIndex?.slotTypeMap) return [];
    const mechSlotRe = /(engine|transmission|gearbox|transfer|diff|intake|turbo|supercharger|exhaust|suspension|coilover|spring|shock|swaybar|brake|steering|axle|radiator|fueltank)/i;
    const list = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || !Array.isArray(node.slots)) return;
      for (const s of node.slots) {
        if (!s?.slotName || seen.has(s.slotName)) continue;
        const allow = Array.isArray(s.allowTypes) ? s.allowTypes : [s.slotName];
        if (mechSlotRe.test(s.slotName) || allow.some(t => mechSlotRe.test(t))) {
          const opts = new Set();
          for (const t of allow) {
            for (const p of (workspaceIndex.slotTypeMap[t] || [])) {
              if (p?.partName) opts.add(p.partName);
            }
          }
          if (opts.size >= 2) {
            seen.add(s.slotName);
            list.push({
              slotName: s.slotName,
              slotType: allow[0] || s.slotName,
              description: s.description || s.slotName,
              currentPart: s.chosenPart || '',
              options: Array.from(opts).sort()
            });
          }
        }
        if (s.child) walk(s.child);
      }
    };
    walk(mechTree);
    return list;
  }, [mechTree, workspaceIndex?.slotTypeMap]);

  const openTabsMergedForMech = useMemo(() => ({
    ...(openTabsBackgroundParts || {}),
    ...(activeViewportParts || {})
  }), [openTabsBackgroundParts, activeViewportParts]);
  const hasOpenTabsForMech = Object.keys(openTabsMergedForMech).filter(k => k !== '__meta').length > 0;

  const mechWorkspaceTargetParts = useMemo(() => {
    if (mechCompositeParts && Object.keys(mechCompositeParts).filter(k => k !== '__meta').length > 0) {
      return mechCompositeParts;
    }
    if (hasOpenTabsForMech) return openTabsMergedForMech;
    return activeViewportParts || {};
  }, [mechCompositeParts, hasOpenTabsForMech, openTabsMergedForMech, activeViewportParts]);

  const mechWorkspaceActivePartKey = useMemo(
    () => Object.keys(mechWorkspaceTargetParts || {}).filter(k => k !== '__meta')[0] || 'main',
    [mechWorkspaceTargetParts]
  );

  const mechWorkspaceOverview = useMemo(
    () => extractMechanicalOverview(mechWorkspaceTargetParts || {}, mechWorkspaceActivePartKey),
    [mechWorkspaceTargetParts, mechWorkspaceActivePartKey]
  );

  const handleMechSelectSlotVariant = useCallback((slotName, partName) => {
    if (!slotName) return;
    setMechSlotOverrides(prev => ({ ...prev, [slotName]: partName }));
  }, []);

  const handleMechCreatePart = useCallback(async (cfg) => {
    try {
      const created = generateSingleMechanicalPart(cfg);
      await handleCreateWorkspaceFile(created.fileName, created.content);
      if (created.slotType) {
        setMechSlotOverrides(prev => ({ ...prev, [created.slotType]: created.partName }));
      }
      const baseDir = workspacePath;
      const expectedPath = baseDir ? `${baseDir}\\${created.fileName}` : created.fileName;
      setMechCodeFilePath(expectedPath);
      setMechCodeRevealTarget({ filePath: expectedPath, lineNumber: 1, searchToken: created.partName, seq: Date.now() });
      return true;
    } catch (err) {
      console.warn('[MechanicalWorkspace] Failed to create part:', err);
      return false;
    }
  }, [handleCreateWorkspaceFile, workspacePath]);

  // Dedicated Systems Workspace (Triggers, Lights/Cones, GlowMaps, Props, Cameras & Openables)
  const [sysSelectedItem, setSysSelectedItem] = useState(null);
  const [sysToolMode, setSysToolMode] = useState('select');
  const [sysGizmoMode, setSysGizmoMode] = useState('translate');
  const [sysLayerVis, setSysLayerVis] = useState({
    triggers: true,
    lights: true,
    props: true,
    cameras: true,
    meshes: true
  });
  const [sysMeshRenderMode, setSysMeshRenderMode] = useState('shaded');
  const [sysLightSwitches, setSysLightSwitches] = useState({
    ignition: false,
    drl: false,
    lowbeam: false,
    highbeam: false,
    fog: false,
    brakelights: false,
    reverse: false,
    signal_L: false,
    signal_R: false,
    hazard: false,
    lightbar: false,
    interior: false
  });
  const [sysPendingPlacement, setSysPendingPlacement] = useState(null);
  const [sysBlinkOn, setSysBlinkOn] = useState(true);
  const [sysOpenablesProgress, setSysOpenablesProgress] = useState({});
  const [sysPropSim, setSysPropSim] = useState({
    steering: 0,
    rpm: 0,
    wheelspeed: 0,
    throttle: 0,
    brake: 0,
    turnsignal: 0,
    sunvisor: 0
  });
  const [sysSuspensionSim, setSysSuspensionSim] = useState({
    mode: 'bounce', // 'bounce' | 'steer' | 'roll' | 'bump'
    playing: false,
    steering: 0,
    compression: 0
  });
  const sysOpenablesProgressRef = useRef(sysOpenablesProgress);
  sysOpenablesProgressRef.current = sysOpenablesProgress;
  const sysOpenablesAnimRef = useRef(new Map());
  const [sysHiddenParts, setSysHiddenParts] = useState(() => new Set());
  const [sysSoloPart, setSysSoloPart] = useState(null);
  const [sysFocusTrigger, setSysFocusTrigger] = useState(null);
  const [sysCodeFilePath, setSysCodeFilePath] = useState(null);
  const [sysCodeRevealTarget, setSysCodeRevealTarget] = useState(null);

  useEffect(() => {
    const anyBlinking = sysLightSwitches.signal_L || sysLightSwitches.signal_R || sysLightSwitches.hazard;
    if (activeWorkspace !== 'systems' || !anyBlinking) {
      setSysBlinkOn(true);
      return;
    }
    const id = setInterval(() => setSysBlinkOn(prev => !prev), 500);
    return () => clearInterval(id);
  }, [activeWorkspace, sysLightSwitches.signal_L, sysLightSwitches.signal_R, sysLightSwitches.hazard]);

  const effectiveSysLightSwitches = useMemo(
    () => ({ ...sysLightSwitches, blinkOn: sysBlinkOn }),
    [sysLightSwitches, sysBlinkOn]
  );

  const systemsTargetParts = useMemo(() => {
    if (sysPartScope === 'all' && sysAllCompositeParts && Object.keys(sysAllCompositeParts).filter(k => k !== '__meta').length > 0) {
      return sysAllCompositeParts;
    }
    const base = (sysAssembledCompositeParts && Object.keys(sysAssembledCompositeParts).filter(k => k !== '__meta').length > 0)
      ? sysAssembledCompositeParts
      : mechWorkspaceTargetParts;
    if (sysPartScope === 'systems' && base && typeof base === 'object') {
      const filtered = {};
      for (const [k, v] of Object.entries(base)) {
        if (k === '__meta' || k === '__mergedDicts') {
          filtered[k] = v;
          continue;
        }
        if (v && typeof v === 'object' && (
          v.triggers || v.triggers2 || v.props || v.camerasInternal || v.mirrors || v.glowMap || v.spotLights || v.pointLights
        )) {
          filtered[k] = v;
        }
      }
      if (Object.keys(filtered).filter(k => k !== '__meta' && k !== '__mergedDicts').length > 0) {
        return filtered;
      }
    }
    return base;
  }, [sysPartScope, sysAllCompositeParts, sysAssembledCompositeParts, mechWorkspaceTargetParts]);

  const systemsOverview = useMemo(
    () => extractSystemsOverview(systemsTargetParts || {}),
    [systemsTargetParts]
  );

  const sysVisiblePartsSet = useMemo(() => {
    if (sysSoloPart) return new Set([sysSoloPart]);
    if (sysHiddenParts.size === 0) return null;
    const allNames = (systemsOverview.partSummaries || []).map(p => p.partName);
    const pool = allNames.length > 0 ? allNames : (systemsOverview.partNames || []);
    return new Set(pool.filter(pn => !sysHiddenParts.has(pn)));
  }, [sysSoloPart, sysHiddenParts, systemsOverview]);

  const handleToggleSysPartVisible = useCallback((partName) => {
    setSysSoloPart(null);
    setSysHiddenParts(prev => {
      const next = new Set(prev);
      if (next.has(partName)) next.delete(partName);
      else next.add(partName);
      return next;
    });
  }, []);

  const handleShowOnlySysSystemParts = useCallback(() => {
    setSysSoloPart(null);
    const hidden = new Set();
    for (const ps of systemsOverview.partSummaries || []) {
      if (ps.systemCount === 0) hidden.add(ps.partName);
    }
    setSysHiddenParts(hidden);
  }, [systemsOverview]);

  // Keep selected Systems item fresh across edits
  const activeSysSelectedItem = useMemo(() => {
    if (!sysSelectedItem) return null;
    const all = [
      ...(systemsOverview.triggers || []),
      ...(systemsOverview.lights || []),
      ...(systemsOverview.props || []),
      ...(systemsOverview.cameras || []),
      ...(systemsOverview.mirrors || []),
      ...(systemsOverview.glowMaps || [])
    ];
    return all.find(x => x.uid === sysSelectedItem.uid) || sysSelectedItem;
  }, [sysSelectedItem, systemsOverview]);

  const handleSysSelectItem = useCallback((item) => {
    setSysSelectedItem(item || null);
    if (!item) return;
    const fp = item.filePath || workspaceIndex?.partsMap?.[item.partName]?.filePath;
    if (fp) {
      setSysCodeFilePath(fp);
      setSysCodeRevealTarget({
        filePath: fp,
        lineNumber: item.__meta?.range ? item.__meta.range[0] + 1 : null,
        searchToken: item.id || item.mesh || item.name || item.materialKey,
        seq: Date.now()
      });
    }
    // Live SimConnection: highlight reference nodes in BeamNG when connected
    if (simStatus === 'connected') {
      const refIds = [
        item.idRef,
        item.idX,
        item.idY,
        ...(Array.isArray(item.refNodes) ? item.refNodes : [])
      ].filter(Boolean);
      if (refIds.length > 0) {
        selectNodesInSim(refIds);
      }
    }
  }, [workspaceIndex, simStatus]);

  const handleSysFocus3D = useCallback((item) => {
    if (!item) return;
    setSysSelectedItem(item);
    setSysFocusTrigger({
      pos: item.origin || item.pos || item.center || [0, 0, 0.7],
      seq: Date.now()
    });
  }, []);

  const handleSysJumpToCode = useCallback((item) => {
    if (!item) return;
    setSysSelectedItem(item);
    const fp = item.filePath || workspaceIndex?.partsMap?.[item.partName]?.filePath;
    if (fp) {
      setSysCodeFilePath(fp);
      setSysCodeRevealTarget({
        filePath: fp,
        lineNumber: item.__meta?.range ? item.__meta.range[0] + 1 : null,
        searchToken: item.id || item.name || item.materialKey,
        seq: Date.now()
      });
    }
    setWorkspacePrefs(prev => ({
      ...prev,
      systems: { ...prev.systems, viewMode: 'split' }
    }));
  }, [workspaceIndex]);

  const animateSysOpenables = useCallback((targetsMap) => {
    if (!targetsMap || typeof targetsMap !== 'object') return;
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    for (const [opId, targetVal] of Object.entries(targetsMap)) {
      const existingRaf = sysOpenablesAnimRef.current.get(opId);
      if (existingRaf) cancelAnimationFrame(existingRaf);

      const startVal = Number(sysOpenablesProgressRef.current?.[opId]) || 0;
      const endVal = Math.max(0, Math.min(1, Number(targetVal) || 0));
      if (Math.abs(endVal - startVal) < 0.005) {
        setSysOpenablesProgress(prev => ({ ...prev, [opId]: endVal }));
        continue;
      }

      const opInfo = (systemsOverview?.openables || []).find(o => o.id === opId);
      const baseDur = opInfo?.animDurationMs || 800;
      const duration = Math.max(180, Math.round(baseDur * Math.abs(endVal - startVal)));
      const startTime = performance.now();

      const step = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / duration);
        const eased = easeInOutCubic(t);
        const cur = startVal + (endVal - startVal) * eased;
        setSysOpenablesProgress(prev => ({ ...prev, [opId]: cur }));
        if (t < 1) {
          sysOpenablesAnimRef.current.set(opId, requestAnimationFrame(step));
        } else {
          sysOpenablesAnimRef.current.delete(opId);
        }
      };
      sysOpenablesAnimRef.current.set(opId, requestAnimationFrame(step));
    }
  }, [systemsOverview?.openables]);

  useEffect(() => {
    if (activeWorkspace !== 'systems' || !sysSuspensionSim.playing) return;
    let rafId = null;
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) * 0.001;
      let steering = 0;
      let compression = 0;
      if (sysSuspensionSim.mode === 'bounce') {
        compression = Math.sin(t * 2.6) * 0.65;
      } else if (sysSuspensionSim.mode === 'steer') {
        steering = Math.sin(t * 2.0);
      } else if (sysSuspensionSim.mode === 'roll') {
        steering = Math.sin(t * 1.8) * 0.65;
        compression = Math.cos(t * 1.8) * 0.4;
      } else {
        compression = Math.abs(Math.sin(t * 3.1)) * 0.85;
      }
      setSysSuspensionSim(prev => (prev.playing ? { ...prev, steering, compression } : prev));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }, [activeWorkspace, sysSuspensionSim.playing, sysSuspensionSim.mode]);

  const handleSysToggleOpenable = useCallback((openableId) => {
    if (!openableId) return;
    const cur = Number(sysOpenablesProgressRef.current?.[openableId]) || 0;
    animateSysOpenables({ [openableId]: cur > 0.1 ? 0 : 1 });
  }, [animateSysOpenables]);

  const handleSysUpdateItemTransform = useCallback(async (item, updates = {}) => {
    if (!item) return false;
    const tab = await resolveOrOpenTabForPart(item.partName, item.filePath);
    if (!tab) return false;

    const astUpdates = { ...updates };
    if (updates.absBng && (item.kind === 'trigger' || item.kind === 'light' || item.kind === 'prop')) {
      const origin = item.origin || item.center || [0, 0, 0];
      const delta = updates.deltaBng || [
        updates.absBng[0] - origin[0],
        updates.absBng[1] - origin[1],
        updates.absBng[2] - origin[2]
      ];
      if (item.usesGlobal || !item.idRef) {
        astUpdates.baseTranslationGlobal = updates.absBng;
      } else if (item.kind === 'trigger' && item.frame) {
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const bt = item.baseTranslation || [0, 0, 0];
        astUpdates.baseTranslation = [
          bt[0] + dot(delta, item.frame.nx),
          bt[1] + dot(delta, item.frame.camUp),
          bt[2] + dot(delta, item.frame.nz)
        ];
      } else if (item.kind === 'light' || item.kind === 'prop') {
        const bt = item.baseTranslation || [0, 0, 0];
        const ax = item.axes;
        if (ax) {
          const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
          astUpdates.baseTranslation = [
            bt[0] + dot(delta, ax.X),
            bt[1] + dot(delta, ax.Y),
            bt[2] + dot(delta, ax.Z)
          ];
        } else {
          astUpdates.baseTranslationGlobal = updates.absBng;
        }
      }
    } else if (updates.absBng && item.kind === 'bulb') {
      astUpdates.origin = updates.absBng;
    } else if (updates.absBng && item.kind === 'camera') {
      astUpdates.pos = updates.absBng;
    }

    if (updates.rotDeltaDeg && (item.kind === 'light' || item.kind === 'prop' || item.kind === 'trigger' || item.kind === 'bulb')) {
      const curRot = item.rot || item.baseRotationGlobal || item.baseRotation || [0, 0, 0];
      const nextRot = [
        curRot[0] + updates.rotDeltaDeg[0],
        curRot[1] + updates.rotDeltaDeg[1],
        curRot[2] + updates.rotDeltaDeg[2]
      ];
      if (item.kind === 'bulb') astUpdates.rot = nextRot;
      else if (item.baseRotationGlobal) astUpdates.baseRotationGlobal = nextRot;
      else astUpdates.baseRotation = nextRot;
    }

    const res = updateSystemItemInText(tab.content || '', item, astUpdates);
    if (res && !res.error && res.modified && res.updatedText !== tab.content) {
      applyEditToTab(tab.id, res.updatedText, `sys-edit-${item.kind}`);
      return true;
    }
    return false;
  }, [resolveOrOpenTabForPart, applyEditToTab]);

  const handleSysPlaceNewItem = useCallback(async ({ toolMode, posBng, nearestNodes, ownerPart, immediate = false }) => {
    const defaultPart =
      ownerPart ||
      systemsOverview.partNames.find(n => /body|cab|dash|headlight|main/i.test(n)) ||
      systemsOverview.partNames[0] ||
      'main';
    if (!immediate) {
      setSysPendingPlacement({ toolMode, posBng, nearestNodes, ownerPart: defaultPart });
      return true;
    }
    const tab = await resolveOrOpenTabForPart(defaultPart);
    if (!tab) return false;
    const refs = nearestNodes || ['main', 'main', 'main'];
    let res = null;
    let searchToken = '';

    if (toolMode === 'place_trigger') {
      const uidNum = (systemsOverview.triggers?.length || 0) + 1;
      searchToken = `custom_trigger_${uidNum}`;
      res = insertTriggerLossless(tab.content || '', defaultPart, {
        id: searchToken,
        idRef: refs[0],
        idX: refs[1],
        idY: refs[2],
        type: 'box',
        pos: { x: posBng[0], y: posBng[1], z: posBng[2] },
        size: { x: 0.14, y: 0.04, z: 0.09 }
      });
    } else if (toolMode === 'place_light') {
      searchToken = 'SPOTLIGHT';
      res = insertPropLossless(tab.content || '', defaultPart, {
        mesh: 'SPOTLIGHT',
        func: 'lowhighbeam',
        idRef: refs[0],
        idX: refs[1],
        idY: refs[2],
        pos: { x: posBng[0], y: posBng[1], z: posBng[2] },
        rot: { x: 0, y: 0, z: posBng[1] > 0 ? 0 : 180 },
        outerAngle: 55,
        range: 65
      });
    } else if (toolMode === 'place_prop') {
      searchToken = 'custom_prop';
      res = insertPropLossless(tab.content || '', defaultPart, {
        mesh: searchToken,
        func: 'steering',
        idRef: refs[0],
        idX: refs[1],
        idY: refs[2],
        pos: { x: posBng[0], y: posBng[1], z: posBng[2] }
      });
    } else if (toolMode === 'place_camera') {
      searchToken = `cam_${(systemsOverview.cameras?.length || 0) + 1}`;
      res = insertCameraLossless(tab.content || '', defaultPart, {
        camType: searchToken,
        x: posBng[0],
        y: posBng[1],
        z: posBng[2],
        fov: 65,
        refNodes: [refs[0], refs[1], refs[2], refs[0], refs[1], refs[2]]
      });
    }

    if (res && !res.error && res.updatedText && res.updatedText !== tab.content) {
      applyEditToTab(tab.id, res.updatedText, `sys-place-${toolMode}`);
      if (tab.filePath) {
        setSysCodeFilePath(tab.filePath);
        setSysCodeRevealTarget({ filePath: tab.filePath, searchToken, seq: Date.now() });
      }
      setSysPendingPlacement(null);
      setSysToolMode('select');
      return true;
    }
    return false;
  }, [systemsOverview, resolveOrOpenTabForPart, applyEditToTab]);

  const handleSysCreateFromForm = useCallback(async (def) => {
    const partName = def?.partName || systemsOverview.partNames?.[0] || 'main';
    const tab = await resolveOrOpenTabForPart(partName);
    if (!tab) return false;

    // Compute dynamic vehicle bounding box fallback when no 3D pick was made (works on any vehicle/prop, never hardcoded Bastion)
    let fallbackPos = [0, 0, 0.8];
    const allNodes = Object.values(systemsOverview.mergedNodesMap || {});
    if (allNodes.length > 0) {
      let sx = 0, sy = 0, sz = 0;
      for (const n of allNodes) {
        sx += Number(n.posX ?? n.pos?.[0]) || 0;
        sy += Number(n.posY ?? n.pos?.[1]) || 0;
        sz += Number(n.posZ ?? n.pos?.[2]) || 0;
      }
      fallbackPos = [sx / allNodes.length, sy / allNodes.length, sz / allNodes.length];
    }
    const posArr = Array.isArray(def.posBng) && def.posBng.length >= 3 ? def.posBng : fallbackPos;
    const nodeKeys = Array.isArray(def.nearestNodes) && def.nearestNodes.length >= 3
      ? def.nearestNodes
      : Object.keys(systemsTargetParts?.[partName]?.nodes || systemsOverview.mergedNodesMap || {}).filter(k => k !== '__meta');
    const r0 = nodeKeys[0] || 'main';
    const r1 = nodeKeys[1] || r0;
    const r2 = nodeKeys[2] || r1;
    let res = null;
    if (def.kind === 'trigger') {
      res = insertTriggerLossless(tab.content || '', partName, {
        id: def.id,
        idRef: r0,
        idX: r1,
        idY: r2,
        action: def.action,
        pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
        size: { x: 0.14, y: 0.04, z: 0.08 }
      });
    } else if (def.kind === 'spotlight' || def.kind === 'prop') {
      res = insertPropLossless(tab.content || '', partName, {
        mesh: def.kind === 'spotlight' ? 'SPOTLIGHT' : def.id,
        func: def.kind === 'spotlight' ? def.electric : 'steering',
        idRef: r0,
        idX: r1,
        idY: r2,
        pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
        ...(def.kind === 'spotlight' ? { rot: { x: 0, y: 0, z: posArr[1] > 0 ? 0 : 180 } } : {})
      });
    } else if (def.kind === 'bulb') {
      res = insertBulbSlotLossless(tab.content || '', partName, {
        slotName: def.id,
        bulb: def.bulb,
        description: def.id,
        electric: def.electric,
        nodeRef: r0,
        nodeX: r1,
        nodeY: r2,
        deformGroup: '',
        pos: { x: posArr[0], y: posArr[1], z: posArr[2] },
        rot: { x: 0, y: 0, z: posArr[1] > 0 ? 0 : 180 },
        shadow: true
      });
    } else if (def.kind === 'camera') {
      res = insertCameraLossless(tab.content || '', partName, {
        camType: def.id,
        x: posArr[0],
        y: posArr[1],
        z: posArr[2],
        fov: 65,
        refNodes: [r0, r1, r2, r0, r1, r2]
      });
    }
    if (res && !res.error && res.updatedText && res.updatedText !== tab.content) {
      applyEditToTab(tab.id, res.updatedText, `sys-new-${def.kind}`);
      if (tab.filePath) {
        setSysCodeFilePath(tab.filePath);
        setSysCodeRevealTarget({ filePath: tab.filePath, searchToken: def.id, seq: Date.now() });
      }
      setSysPendingPlacement(null);
      return true;
    }
    return false;
  }, [systemsOverview, systemsTargetParts, resolveOrOpenTabForPart, applyEditToTab]);

  const handleSysDeleteItem = useCallback(async (item) => {
    if (!item) return false;
    const tab = await resolveOrOpenTabForPart(item.partName, item.filePath);
    if (!tab) return false;
    const res = deleteSystemItemInText(tab.content || '', item);
    if (res && !res.error && res.modified && res.updatedText !== tab.content) {
      applyEditToTab(tab.id, res.updatedText, `sys-del-${item.kind}`);
      setSysSelectedItem(null);
      return true;
    }
    return false;
  }, [resolveOrOpenTabForPart, applyEditToTab]);

  const handleMechHoverItem = useCallback((item) => {
    if (!item) {
      setCodeHoveredElement(null);
      return;
    }
    if (item.id1 && item.id2) {
      setCodeHoveredElement({ type: 'beam', id1: item.id1, id2: item.id2, partName: item.partName });
    } else if (item.boundNodes && item.boundNodes.length > 0) {
      setCodeHoveredElement({
        nodes: item.boundNodes.map(id => ({ type: 'node', id, partName: item.partName }))
      });
    } else if (item.id1) {
      setCodeHoveredElement({ type: 'node', id: item.id1, partName: item.partName });
    } else {
      setCodeHoveredElement(null);
    }
  }, []);

  const handleMechSelectItem = useCallback((category, id, data) => {
    setMechSelectedCategory(category);
    setMechSelectedItemId(id);
    setMechSelectedItemData(data);
    if (!data) return;
    const targetPart = data.partName || mechWorkspaceActivePartKey;
    const resolvedFilePath = data.filePath || workspaceIndex?.partsMap?.[targetPart]?.filePath || compositeVehicleParts?.[targetPart]?.__filePath;
    if (resolvedFilePath) {
      setMechCodeFilePath(resolvedFilePath);
    }
    // Highlight inside dedicated MechanicalViewport3D without switching away from user's current view
    setMechFocusTrigger({
      boundNodes: data.boundNodes || null,
      id1: data.id1 || null,
      id2: data.id2 || null,
      boundMeshes: data.boundMeshes || null,
      seq: Date.now()
    });
  }, [mechWorkspaceActivePartKey, workspaceIndex, compositeVehicleParts]);

  const handleMechFocus3D = useCallback((category, item) => {
    if (!item) return;
    setMechSelectedCategory(category);
    setMechSelectedItemData(item);
    setWorkspacePrefs(prev => ({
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
  }, []);

  const handleMechJumpToCode = useCallback((category, item) => {
    if (!item) return;
    const targetName =
      category === 'device' ? item.name :
      category === 'part' ? item.partName :
      category === 'hydro' ? (item.beamName || item.id1) :
      category === 'variable' ? item.name :
      category === 'brakes' ? item.name :
      (item.breakGroup || item.id1 || item.name);

    const targetPart = item.partName || mechWorkspaceActivePartKey;
    const resolvedFilePath = item.filePath || workspaceIndex?.partsMap?.[targetPart]?.filePath || compositeVehicleParts?.[targetPart]?.__filePath;
    const targetLine = item.__meta?.range ? item.__meta.range[0] + 1 : null;

    setWorkspacePrefs(prev => ({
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
  }, [mechWorkspaceActivePartKey, workspaceIndex, compositeVehicleParts]);

  const handleMechRevealPartInCode = useCallback((partName, sectionName = null, propKey = null) => {
    if (!partName) return;
    const resolvedFilePath =
      workspaceIndex?.partsMap?.[partName]?.filePath ||
      compositeVehicleParts?.[partName]?.__filePath;
    setWorkspacePrefs(prev => ({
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
  }, [workspaceIndex, compositeVehicleParts]);

  const handleMechChangeFileText = useCallback(async (filePath, newText) => {
    if (!filePath || newText === undefined) return;
    const norm = String(filePath).replace(/\\/g, '/').toLowerCase();
    const curTabs = tabsRef.current || tabs || [];
    const existing = curTabs.find(t => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm);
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
    const newTab = { id: newId, title: fileName, filePath, content: newText, tabType: 'code', isDirty: true };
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
    if (tabsRef.current && !tabsRef.current.some(t => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm)) {
      tabsRef.current = [...tabsRef.current, newTab];
    }
    setTabs(prev => {
      if (prev.some(t => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm)) {
        return prev.map(t => (t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm) ? { ...t, content: newText, isDirty: true } : t);
      }
      return [...prev, newTab];
    });
  }, [tabs, applyEditToTab, readPartFileContent, bumpHistoryVersion]);

  const handleMechSaveFilePath = useCallback(async (filePath, currentText) => {
    if (!filePath) return false;
    const norm = String(filePath).replace(/\\/g, '/').toLowerCase();
    if (window.jbeamAPI?.saveDirectFile) {
      const res = await window.jbeamAPI.saveDirectFile(filePath, currentText);
      if (res?.success) {
        setTabs(prev => prev.map(t => (t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === norm) ? { ...t, content: currentText, isDirty: false } : t));
        return true;
      }
    }
    return false;
  }, []);

  // Mechanical Powertrain & Suspension Authoring Callbacks
  const handleMechAddDevice = useCallback(async ({ type, name, inputName, inputIndex, targetPartName }) => {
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
        setMechCodeRevealTarget({ filePath: targetTab.filePath, searchToken: name, seq: Date.now() });
      }
      return true;
    }
    return false;
  }, [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]);

  const handleMechConnectDevice = useCallback(async (deviceItem, nextInput, nextPort) => {
    if (!deviceItem?.name) return false;
    const targetPart = deviceItem.partName || mechWorkspaceActivePartKey;
    const targetTab = await resolveOrOpenTabForPart(targetPart, deviceItem.filePath);
    if (!targetTab) return false;
    const updatedText = connectPowertrainDeviceInText(targetTab.content || '', deviceItem.name, nextInput || 'dummy', nextPort ?? 1);
    if (updatedText && updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, updatedText, 'mech-connect-device');
      return true;
    }
    return false;
  }, [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]);

  const handleMechRemoveDevice = useCallback(async (deviceItem) => {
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
  }, [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]);

  const handleMechUpdateGearboxRatios = useCallback(async ({ gearboxName, partName, ratios, finalDrive }) => {
    const targetPart = partName || mechWorkspaceActivePartKey;
    const targetTab = await resolveOrOpenTabForPart(targetPart);
    if (!targetTab) return false;
    const primaryDiffName = (mechWorkspaceOverview?.diffSpecs || []).find(d => d.gearRatio > 0)?.name || mechWorkspaceOverview?.diffSpecs?.[0]?.name || 'differential_R';
    const updatedText = updateGearboxRatiosInText(targetTab.content || '', gearboxName || 'gearbox', ratios, finalDrive, primaryDiffName);
    if (updatedText && updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, updatedText, 'mech-gearbox-ratios');
      return true;
    }
    return false;
  }, [mechWorkspaceActivePartKey, mechWorkspaceOverview, resolveOrOpenTabForPart, applyEditToTab]);

  const handleMechGeneratePowertrainPack = useCallback(async (cfg) => {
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
  }, [handleCreateWorkspaceFile]);

  const handleMechAddAnchor = useCallback(async ({ kind, id1, id2, beamSpring, beamDamp, factor }) => {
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
    const res = insertRowsIntoSectionLossless(targetTab.content || '', targetPart, sectionName, [rowStr]);
    if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
      applyEditToTab(targetTab.id, res.updatedText, `mech-add-${kind}`);
      setMechPickedNodes([]);
      return true;
    }
    return false;
  }, [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab]);

  // Compute element counts for status bar dynamically matching active workspace target parts
  const statusBarParts = activeWorkspace === 'mechanical' ? mechWorkspaceTargetParts : activeViewportParts;
  let partCount = 0;
  let nodeCount = 0;
  let beamCount = 0;
  let triangleCount = 0;
  let quadCount = 0;
  if (statusBarParts) {
    const partKeys = Object.keys(statusBarParts).filter(k => k !== '__meta' && k !== '__mergedDicts');
    partCount = partKeys.length;
    for (const pKey of partKeys) {
      const p = statusBarParts[pKey];
      if (!p || typeof p !== 'object') continue;
      if (p.nodes) nodeCount += Object.keys(p.nodes).filter(k => k !== '__meta').length;
      if (p.beams) beamCount += Object.keys(p.beams).filter(k => k !== '__meta').length;
      if (p.triangles) triangleCount += Object.keys(p.triangles).filter(k => k !== '__meta').length;
      if (p.quads) quadCount += Object.keys(p.quads).filter(k => k !== '__meta').length;
    }
  }

  const handleUpdateMechanicalBeam = useCallback(async (item, updates) => {
    if (!item?.id1 || !item?.id2) return false;
    const targetPart = item.partName || mechWorkspaceActivePartKey;
    const matchingTab = await resolveOrOpenTabForPart(targetPart, item.filePath);
    if (matchingTab) {
      const res = updateBeamPropertiesLossless(matchingTab.content || '', targetPart, item.id1, item.id2, updates, symmetryEnabled);
      if (!res.error && res.updatedText && res.updatedText !== matchingTab.content) {
        applyEditToTab(matchingTab.id, res.updatedText, `mech-beam-${item.id1}-${item.id2}`);
        if (matchingTab.id === activeTab?.id) {
          runValidation(res.updatedText, matchingTab.id);
        }
        return true;
      }
    }
    return false;
  }, [mechWorkspaceActivePartKey, resolveOrOpenTabForPart, applyEditToTab, symmetryEnabled, activeTab, runValidation]);

  const renderViewportContent = () => {
    return (
      <JBeamViewport
        jbeamParts={activeWorkspace === 'mechanical' ? mechWorkspaceTargetParts : activeViewportParts}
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
        isMechanicalTabActive={activeWorkspace === 'mechanical'}
        activeWorkspace={activeWorkspace}
        focusCameraTrigger={focusCameraTrigger}
        onOpenMechanicalWorkspace={() => handleSelectWorkspace('mechanical')}
        meshOpacity={meshOpacity}
        onMeshOpacityChange={setMeshOpacity}
        meshWireframe={meshWireframe}
        onMeshWireframeChange={setMeshWireframe}
        isolateMatchingMesh={isolateMatchingMesh}
        onToggleIsolateMesh={() => setIsolateMatchingMesh(prev => !prev)}
        viewportSource={viewportSource}
        readOnly={activeWorkspace !== 'jbeam' || viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')}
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
        workspacePath={workspacePath}
        beamngFolder={appSettings?.beamngGamePath || ''}
        activeConfigPaints={activeAssemblyTab?.paints || null}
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
      beamngFolder: appSettings?.beamngGamePath || '',
      activeConfigPaints: activeAssemblyTab?.paints || null,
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
        {activeTab ? (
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

  const a11yClasses = [
    'app-container',
    appSettings.highContrastUi ? 'a11y-high-contrast' : '',
    appSettings.reducedMotion ? 'a11y-reduced-motion' : '',
    appSettings.alwaysShowFocusRings ? 'a11y-focus-rings' : '',
    appSettings.largeHitTargets ? 'a11y-large-targets' : ''
  ].filter(Boolean).join(' ');

  return (
    <div
      className={a11yClasses}
      style={appSettings.uiScale && appSettings.uiScale !== 1 ? { zoom: appSettings.uiScale } : undefined}
    >
      {/* Top Application Header Bar */}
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
        activeTabTitle={
          activeWorkspace === 'assembly'
            ? (activeAssemblyTab?.configFileName || activeAssemblyTab?.title || 'Assembly')
            : activeWorkspace === 'mechanical'
            ? 'Mechanical Studio'
            : activeWorkspace === 'systems'
            ? 'Systems & Lighting Studio'
            : (activeTab?.title || '')
        }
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
        onOpenSystemPlacerModal={() => setSystemPlacerModalOpen(true)}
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
          if (tab === 'assembly' || tab === 'mechanical') {
            handleSelectWorkspace(tab);
            return;
          }
          setLeftTab(tab);
          setLeftSidebarOpen(true);
        }}
        onOpenSettings={() => setIsSettingsOpen(true)}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
        onSelectAll={handleSelectAll}
        onClearSelection={handleClearSelection}
        isDirty={Boolean(activeTab?.isDirty)}
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={handleSelectWorkspace}
        activeConfigName={activeConfigName}
        configurations={workspaceIndex.configurations}
        onSelectConfiguration={handleSelectConfiguration}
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
        {/* Left Sidebar: Primary JBeam Workspace Navigation */}
        <aside
          className={`left-sidebar ${leftSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
          style={{
            display: activeWorkspace === 'jbeam' ? undefined : 'none',
            width: leftSidebarOpen ? `${leftSidebarWidth}px` : '46px'
          }}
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
                  <button
                    onClick={() => handleSwitchLeftTab('meshes')}
                    className={`sidebar-tab-btn ${leftTab === 'meshes' ? 'active' : ''}`}
                    title="3D Models & DAE Submeshes"
                  >
                    <CubeIcon size={17} />
                    <span>Meshes</span>
                  </button>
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
                    (leftTab === 'meshes' && isViewportDetached)
                      ? 'flex'
                      : 'none'
                }}
              >
                {renderProjectFiles()}
              </div>
              {!isViewportDetached && mountedLeftTabs.has('meshes') && (
                <div
                  className="sidebar-tab-pane"
                  style={{ display: leftTab === 'meshes' ? 'flex' : 'none' }}
                >
                  {renderDaeMeshPanel()}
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

        {/* Resizer Handle between Left Sidebar and Center (JBeam Workspace) */}
        {activeWorkspace === 'jbeam' && (
          <div
            className={`resizer-col left-resizer ${leftSidebarOpen ? 'is-open' : 'is-collapsed'}`}
            onPointerDown={leftSidebarOpen ? (e) => handleStartResize('left-sidebar', e) : undefined}
            title={leftSidebarOpen ? "Drag to resize left sidebar" : undefined}
          />
        )}

        {/* Assembly Workspace: Left Wide Slot Tree */}
        {activeWorkspace === 'assembly' && (
          <>
            <div
              className="assembly-ws-left-column"
              style={{ width: `${workspacePrefs.assembly.leftWidth}px` }}
            >
              <AssemblySlotsPane
                partsMap={workspaceIndex.partsMap}
                activeAssemblyTab={activeAssemblyTab}
                compareAssemblyTab={assemblyTabs.find(t => t.id === compareAssemblyTabId) || null}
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
                onSwitchToJBeamWorkspace={() => handleSelectWorkspace('jbeam')}
                onJumpToSlotDeclaration={handleJumpToSlotDeclaration}
                onHoverAssemblyPart={handleHoverAssemblyPart}
                onSelectAssemblyPartIn3D={handleSelectAssemblyPartIn3D}
                selectedPartIn3D={selectedPartIn3D}
                commonPartsBySlotType={commonPartsBySlotType}
                beamngCommonAccess={appSettings.beamngCommonAccess}
                includeCommonInDropdowns={Boolean(appSettings.includeCommonInSlotDropdowns)}
                beamngCommonCount={beamngCommonCount}
                beamngCommonStatus={beamngCommonStatus}
                beamngCommonDeclinedNotice={beamngCommonDeclinedNotice}
                onDismissCommonDeclinedNotice={() => setBeamngCommonDeclinedNotice(false)}
                onGrantBeamngCommonAccess={handleGrantBeamngCommonAccess}
                onDenyBeamngCommonAccess={handleDenyBeamngCommonAccess}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onUpdateAssemblyTabMeta={handleUpdateAssemblyTabMeta}
                isAssembling={isAssembling}
                rawPcText={activeAssemblyTab ? serializeAssemblyTabToPc(activeAssemblyTab) : ''}
                onSaveAssemblyTab={handleSaveAssemblyTab}
              />
            </div>
            <div
              className="resizer-col is-open"
              onPointerDown={(e) => handleStartResize('ws-assembly-left', e)}
              title="Drag to resize slot browser"
            />
          </>
        )}

        {/* Mechanical Workspace: Left System Tree */}
        {activeWorkspace === 'mechanical' && (
          <>
            <div
              className="mechanical-ws-left-column"
              style={{ width: `${workspacePrefs.mechanical.leftWidth}px` }}
            >
              <MechanicalLeftPane
                overview={mechWorkspaceOverview}
                selectedItemId={mechSelectedItemId}
                selectedCategory={mechSelectedCategory}
                onSelectItem={handleMechSelectItem}
                centerView={workspacePrefs.mechanical.centerView || 'powertrain'}
                variantSlots={mechVariantSlots}
                onSelectSlotVariant={handleMechSelectSlotVariant}
                onCreateMechPart={handleMechCreatePart}
                onFocus3D={handleMechFocus3D}
                onJumpToCode={handleMechJumpToCode}
                onHoverItem={handleMechHoverItem}
              />
            </div>
            <div
              className="resizer-col is-open"
              onPointerDown={(e) => handleStartResize('ws-mechanical-left', e)}
              title="Drag to resize mechanical system tree"
            />
          </>
        )}

        {/* Systems Workspace: Left Tree */}
        {activeWorkspace === 'systems' && (
          <>
            <div
              className="mechanical-ws-left-column"
              style={{ width: `${workspacePrefs.systems?.leftWidth || 280}px` }}
            >
              <SystemsLeftPane
                overview={systemsOverview}
                selectedItem={activeSysSelectedItem}
                activeFilter={workspacePrefs.systems?.activeFilter || 'all'}
                onChangeFilter={(filter) =>
                  setWorkspacePrefs(prev => ({
                    ...prev,
                    systems: { ...prev.systems, activeFilter: filter }
                  }))
                }
                onSelectItem={handleSysSelectItem}
                onFocus3D={handleSysFocus3D}
                onJumpToCode={handleSysJumpToCode}
                onCreateSystemItem={handleSysCreateFromForm}
                toolMode={sysToolMode}
                onChangeToolMode={setSysToolMode}
                pendingPlacement={sysPendingPlacement}
                onClearPendingPlacement={() => setSysPendingPlacement(null)}
                openablesProgress={sysOpenablesProgress}
                onToggleOpenable={handleSysToggleOpenable}
                visiblePartsSet={sysVisiblePartsSet}
                soloPart={sysSoloPart}
                onTogglePartVisible={handleToggleSysPartVisible}
                onSoloPart={(pn) => setSysSoloPart(pn)}
                onShowAllParts={() => {
                  setSysSoloPart(null);
                  setSysHiddenParts(new Set());
                }}
                onShowOnlySystemParts={handleShowOnlySysSystemParts}
              />
            </div>
            <div
              className="resizer-col is-open"
              onPointerDown={(e) => handleStartResize('ws-systems-left', e)}
              title="Drag to resize systems panel"
            />
          </>
        )}

        {/* Center Main Workspace */}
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
              const mechCompanionTab = workspacePrefs.mechanical.companionTab === 'inspector' ? 'inspector' : 'split';
              // JBeam / Assembly keep-alive code & viewport panes stay hidden in Mechanical
              // (Mechanical uses its own dedicated MechanicalViewport3D + decoupled MechanicalCodeViewer)
              const showCodePane = activeWorkspace === 'jbeam' && effectiveLayoutMode !== 'viewport';
              const showViewportPane =
                activeWorkspace === 'assembly' ||
                (activeWorkspace === 'jbeam' && effectiveLayoutMode !== 'code');
              const showMech3D = activeWorkspace === 'mechanical' && mechCompanionTab === 'split';
              const showMechCode = activeWorkspace === 'mechanical' && mechCompanionTab === 'split';

              return (
                <>
                  {activeWorkspace === 'assembly' && (
                    <AssemblyWorkspaceHeader
                      configurations={workspaceIndex.configurations}
                      assemblyTabs={assemblyTabs}
                      activeAssemblyTab={activeAssemblyTab}
                      onSelectAssemblyTab={handleSelectAssemblyTab}
                      onCloseAssemblyTab={handleCloseAssemblyTab}
                      onCreateNewAssemblyTab={handleCreateNewAssemblyTab}
                      onDuplicateAssemblyTab={handleDuplicateAssemblyTab}
                      onRevertAssemblyTab={handleRevertAssemblyTab}
                      onSaveAssemblyTab={handleSaveAssemblyTab}
                      onSaveAllAssemblyTabs={handleSaveAllAssemblyTabs}
                      onPruneDefaultSlots={handlePruneDefaultSlots}
                      onSelectConfiguration={handleSelectConfiguration}
                      onOpenAllConfigurations={handleOpenAllConfigurations}
                      onUpdateAssemblyTabMeta={handleUpdateAssemblyTabMeta}
                      onOpenPartInEditor={handleOpenPartInEditor}
                      compositeVehicleParts={compositeVehicleParts}
                      totalAssembledStats={{
                        parts: compositeVehicleParts ? Object.keys(compositeVehicleParts).length : 0,
                        nodes: nodeCount,
                        beams: beamCount
                      }}
                      onSwitchToJBeamWorkspace={() => handleSelectWorkspace('jbeam')}
                    />
                  )}
                  {activeWorkspace === 'jbeam' && (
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
                  )}
                  <div
                    className={`document-workspace-body ${activeWorkspace === 'mechanical' ? `is-mechanical-grid companion-${mechCompanionTab}` : ''}`}
                    style={activeWorkspace === 'mechanical' ? { '--mech-right-w': `${workspacePrefs.mechanical.rightWidth}px` } : undefined}
                  >
                    {/* Mechanical Center Workbench */}
                    {activeWorkspace === 'mechanical' && (
                      <div className="mech-grid-center">
                        <MechanicalCenterCanvas
                          overview={mechWorkspaceOverview}
                          targetParts={mechWorkspaceTargetParts}
                          centerView={workspacePrefs.mechanical.centerView}
                          onChangeCenterView={(view) =>
                            setWorkspacePrefs(prev => ({
                              ...prev,
                              mechanical: { ...prev.mechanical, centerView: view }
                            }))
                          }
                          selectedItem={mechSelectedItemData}
                          onSelectDevice={(dev) => handleMechSelectItem('device', `device:${dev.name}`, dev)}
                          kinematicsPreview={mechanicalKinematicsPreview}
                          onPreviewKinematics={setMechanicalKinematicsPreview}
                          onCommitTorquePoint={handleCommitTorquePoint}
                          onScaleTorqueLayer={handleScaleTorqueLayer}
                          onCommitSectionProperty={handleCommitMechanicalSectionProp}
                          onRevealPartInCode={handleMechRevealPartInCode}
                          companionTab={mechCompanionTab}
                          onOpenXrayCompanion={() =>
                            setWorkspacePrefs(prev => ({
                              ...prev,
                              mechanical: { ...prev.mechanical, companionTab: 'split' }
                            }))
                          }
                          assemblyTabs={assemblyTabs}
                          activeAssemblyTabId={activeAssemblyTab?.id || null}
                          workspaceIndex={workspaceIndex}
                          commonPartsMap={commonCatalogRef.current?.partsMap || null}
                          readPartFileContent={readPartFileContent}
                          onSelectAssemblyTab={handleSelectAssemblyTab}
                          onOpenAllConfigurations={handleOpenAllConfigurations}
                          onAddPowertrainDevice={handleMechAddDevice}
                          onGeneratePowertrainPack={handleMechGeneratePowertrainPack}
                          onUpdateGearboxRatios={handleMechUpdateGearboxRatios}
                          onAddMechanicalAnchor={handleMechAddAnchor}
                          onCreateMechPart={handleMechCreatePart}
                          variantSlots={mechVariantSlots}
                          pickMode={{ active: mechPickMode }}
                          onTogglePickMode={(active) => {
                            setMechPickMode(Boolean(active));
                            setMechPickedNodes([]);
                            if (active) {
                              setWorkspacePrefs(prev => ({
                                ...prev,
                                mechanical: {
                                  ...prev.mechanical,
                                  companionTab: 'split'
                                }
                              }));
                            }
                          }}
                          pickedNodeIds={mechPickedNodes}
                        />
                      </div>
                    )}

                    {/* Mechanical Companion Resizer + Header + Inspector */}
                    {activeWorkspace === 'mechanical' && (
                      <>
                        <div
                          className="resizer-col is-open mech-grid-resizer"
                          onPointerDown={(e) => handleStartResize('ws-mechanical-right', e)}
                          title="Drag to resize companion panel"
                        />
                        <div className="mech-grid-companion-header">
                          <MechanicalCompanionHeader
                            companionTab={mechCompanionTab}
                            onChangeCompanionTab={(tab) =>
                              setWorkspacePrefs(prev => ({
                                ...prev,
                                mechanical: { ...prev.mechanical, companionTab: tab }
                              }))
                            }
                          />
                        </div>
                        {mechCompanionTab === 'inspector' && (
                          <div className="mech-grid-companion-inspector">
                            <MechanicalRightInspector
                              selectedCategory={mechSelectedCategory}
                              selectedItem={mechSelectedItemData}
                              allDevices={mechWorkspaceOverview?.devicesList || []}
                              onFocus3D={handleMechFocus3D}
                              onJumpToCode={handleMechJumpToCode}
                              onIsolateMesh={(meshName) => {
                                setWorkspacePrefs(prev => ({
                                  ...prev,
                                  mechanical: {
                                    ...prev.mechanical,
                                    companionTab: 'split'
                                  }
                                }));
                                setMechFocusTrigger({
                                  boundMeshes: [meshName],
                                  seq: Date.now()
                                });
                              }}
                              onUpdateBeamProperties={handleUpdateMechanicalBeam}
                              onCommitSectionProperty={handleCommitMechanicalSectionProp}
                              onConnectDevice={handleMechConnectDevice}
                              onRemoveDevice={handleMechRemoveDevice}
                              onDeselect={() => {
                                setMechSelectedItemId(null);
                                setMechSelectedCategory(null);
                                setMechSelectedItemData(null);
                              }}
                            />
                          </div>
                        )}
                      </>
                    )}

                    {/* Dedicated Mechanical 3D Hardware & Kinematics Viewport */}
                    {activeWorkspace === 'mechanical' && (
                      <div
                        className={`mech-companion-pane document-viewport-pane mech-pane-${mechCompanionTab}`}
                        style={{ display: showMech3D ? 'flex' : 'none', minWidth: 0, minHeight: 0, height: '100%' }}
                      >
                        <MechanicalViewport3D
                          viewportBg={appSettings?.viewportBg || 'editorGray'}
                          targetParts={mechWorkspaceTargetParts}
                          overview={mechWorkspaceOverview}
                          selectedCategory={mechSelectedCategory}
                          selectedItem={mechSelectedItemData}
                          kinematicsPreview={mechanicalKinematicsPreview}
                          focusTrigger={mechFocusTrigger}
                          visualMeshDaeText={effectiveVisualMeshDaeText}
                          visualMeshName={visualMeshName}
                          workspacePath={workspacePath}
                          beamngFolder={appSettings?.beamngGamePath || ''}
                          activeConfigPaints={activeAssemblyTab?.paints || null}
                          suggestedLayer={workspacePrefs.mechanical.centerView === 'suspension' ? 'suspension' : (workspacePrefs.mechanical.centerView === 'powertrain' ? 'all' : null)}
                          pickMode={{ active: mechPickMode, label: 'Click 2 nodes in 3D to anchor hydro / shock / mount' }}
                          pickedNodeIds={mechPickedNodes}
                          onNodeClicked={(nid) => {
                            if (mechPickMode) {
                              setMechPickedNodes(prev => (prev.length >= 2 ? [prev[1], nid] : [...prev, nid]));
                            }
                          }}
                          onClearSelection={() => {
                            if (!mechPickMode) setMechFocusTrigger(null);
                          }}
                        />
                      </div>
                    )}

                    {/* Independent Mechanical JBeam Code Viewer (decoupled from JBeam tabs) */}
                    {activeWorkspace === 'mechanical' && (
                      <div
                        className={`mech-companion-pane document-code-pane mech-pane-${mechCompanionTab}`}
                        style={{ display: showMechCode ? 'flex' : 'none', minWidth: 0, minHeight: 0, height: '100%' }}
                      >
                        <MechanicalCodeViewer
                          overview={mechWorkspaceOverview}
                          targetParts={mechWorkspaceTargetParts}
                          selectedFilePath={mechCodeFilePath}
                          onSelectFilePath={setMechCodeFilePath}
                          revealTarget={mechCodeRevealTarget}
                          tabs={tabs}
                          readPartFileContent={readPartFileContent}
                          onChangeFileText={handleMechChangeFileText}
                          onSaveFilePath={handleMechSaveFilePath}
                          onBeforeMount={handleEditorWillMount}
                        />
                      </div>
                    )}

                    {/* Dedicated Systems Workspace Center Stage (3D & Code Split) */}
                    {activeWorkspace === 'systems' && (
                        <div className="systems-split-wrap">
                          <div className="systems-split-top">
                            <SystemsViewport3D
                                viewportBg={appSettings?.viewportBg || 'editorGray'}
                                targetParts={systemsTargetParts}
                                overview={systemsOverview}
                                selectedItem={activeSysSelectedItem}
                                onSelectItem={handleSysSelectItem}
                                toolMode={sysToolMode}
                                onChangeToolMode={setSysToolMode}
                                gizmoMode={sysGizmoMode}
                                onChangeGizmoMode={setSysGizmoMode}
                                layerVis={sysLayerVis}
                                onToggleLayerVis={(k) => setSysLayerVis(prev => ({ ...prev, [k]: !prev[k] }))}
                                meshRenderMode={sysMeshRenderMode}
                                onChangeMeshRenderMode={setSysMeshRenderMode}
                                lightSwitches={effectiveSysLightSwitches}
                                onToggleLightSwitch={(k) => setSysLightSwitches(prev => ({ ...prev, [k]: !prev[k] }))}
                                openablesProgress={sysOpenablesProgress}
                                onToggleOpenable={handleSysToggleOpenable}
                                propSim={sysPropSim}
                                suspensionSim={sysSuspensionSim}
                                pendingPlacement={sysPendingPlacement}
                                visiblePartsSet={sysVisiblePartsSet}
                                soloSelectedPart={Boolean(sysSoloPart)}
                                onToggleSoloSelectedPart={() => {
                                  if (sysSoloPart) setSysSoloPart(null);
                                  else if (activeSysSelectedItem?.partName) setSysSoloPart(activeSysSelectedItem.partName);
                                }}
                                focusTrigger={sysFocusTrigger}
                                visualMeshDaeText={effectiveVisualMeshDaeText}
                                visualMeshName={visualMeshName}
                                workspacePath={workspacePath}
                                beamngFolder={appSettings?.beamngGamePath || ''}
                                activeConfigPaints={sysConfigPaints}
                                onUpdateItemTransform={handleSysUpdateItemTransform}
                                onPlaceNewItem={handleSysPlaceNewItem}
                                onCreateSystemItem={handleSysCreateFromForm}
                                onClearPendingPlacement={() => setSysPendingPlacement(null)}
                                onDeleteItem={handleSysDeleteItem}
                                configurations={workspaceIndex.configurations || []}
                                activeConfigFile={sysResolvedConfigFile}
                                onSelectConfigFile={(cfgFile) => {
                                  setSysConfigFile(cfgFile);
                                  setSysSoloPart(null);
                                  setSysHiddenParts(new Set());
                                }}
                              />
                            </div>
                          <div className="systems-split-bottom">
                            <MechanicalCodeViewer
                              overview={systemsOverview}
                              targetParts={systemsTargetParts}
                              selectedFilePath={sysCodeFilePath}
                              onSelectFilePath={setSysCodeFilePath}
                              revealTarget={sysCodeRevealTarget}
                              tabs={tabs}
                              readPartFileContent={readPartFileContent}
                              onChangeFileText={handleMechChangeFileText}
                              onSaveFilePath={handleMechSaveFilePath}
                              onBeforeMount={handleEditorWillMount}
                            />
                          </div>
                        </div>
                    )}

                    {/* Code Editor Document Pane (JBeam Workspace keep-alive) */}
                    <div
                      className="document-code-pane"
                      style={{
                        display: showCodePane ? 'flex' : 'none',
                        flex: effectiveLayoutMode === 'hybrid' ? `0 0 ${splitRatio}%` : '1 1 0%',
                        minWidth: 0,
                        minHeight: 0,
                        height: '100%'
                      }}
                    >
                      {renderCodeEditorPanel(true, false)}
                    </div>

                    {/* Resizable Split Divider (JBeam Split Mode) */}
                    {activeWorkspace === 'jbeam' && effectiveLayoutMode === 'hybrid' && (
                      <div
                        className="resizer-col split-resizer"
                        onPointerDown={(e) => handleStartResize('split-pane', e)}
                        title="Drag to resize Code / 3D Viewport split"
                      />
                    )}

                    {/* Persistent JBeam / Assembly 3D Viewport (kept mounted cleanly) */}
                    <div
                      className="viewport-container document-viewport-pane"
                      style={{
                        display: showViewportPane ? 'flex' : 'none',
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

          {/* Bottom Panel Resizer Handle (JBeam Workspace) */}
          {activeWorkspace === 'jbeam' && bottomPanelOpen && (
            <div
              className="resizer-row bottom-resizer"
              onPointerDown={(e) => handleStartResize('bottom-panel', e)}
              title="Drag to resize problems panel"
            />
          )}

          {/* Bottom Panel: Problems & Diagnostics Console */}
          {activeWorkspace === 'jbeam' && bottomPanelOpen && (
            <div className="bottom-panel" style={{ height: `${bottomPanelHeight}px` }}>
              <div className="bottom-panel-header">
                <div className="bottom-panel-tabs">
                  <div className="panel-tab active">
                    <span>Problems</span>
                    <span className="panel-tab-badge">{validationResult.problems.length}</span>
                  </div>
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

        {/* Right Sidebar & Resizer (JBeam Workspace: Inspector & Structure for 3D Viewport) */}
        {activeWorkspace === 'jbeam' && !isViewportDetached && (
          <div
            className={`resizer-col right-resizer ${rightSidebarOpen ? 'is-open' : 'is-collapsed'}`}
            onPointerDown={rightSidebarOpen ? (e) => handleStartResize('right-sidebar', e) : undefined}
            title={rightSidebarOpen ? "Drag to resize right sidebar" : undefined}
          />
        )}

        {activeWorkspace === 'jbeam' && !isViewportDetached && (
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

        {/* Assembly Workspace: Right Studio (Tuning | Paints & Info | Compare) */}
        {activeWorkspace === 'assembly' && (
          <>
            <div
              className="resizer-col is-open"
              onPointerDown={(e) => handleStartResize('ws-assembly-right', e)}
              title="Drag to resize assembly studio"
            />
            <div
              className="assembly-ws-right-column"
              style={{ width: `${workspacePrefs.assembly.rightWidth}px` }}
            >
              <AssemblyStudioPane
                activeAssemblyTab={activeAssemblyTab}
                assemblyTabs={assemblyTabs}
                compareAssemblyTabId={compareAssemblyTabId}
                onSetCompareAssemblyTab={setCompareAssemblyTabId}
                assemblyTree={assemblyTree}
                compositeVehicleParts={compositeVehicleParts}
                partsMap={workspaceIndex.partsMap}
                commonPartsMap={commonCatalogRef.current?.partsMap || null}
                readPartFileContent={readPartFileContent}
                usedCommonParts={usedCommonParts}
                onUpdateAssemblyTabMeta={handleUpdateAssemblyTabMeta}
                onUpdateAssemblyVar={handleUpdateAssemblyVar}
                onResetAssemblyVars={handleResetAssemblyVars}
                onCopyVarsToTab={handleCopyVarsToTab}
                onSelectPartForSlot={handleSelectPartForSlot}
                activeSubTab={workspacePrefs.assembly.rightSubTab}
                onChangeSubTab={(subTab) =>
                  setWorkspacePrefs(prev => ({
                    ...prev,
                    assembly: { ...prev.assembly, rightSubTab: subTab }
                  }))
                }
              />
            </div>
          </>
        )}

        {/* Systems Workspace: Right Animator & Inspector */}
        {activeWorkspace === 'systems' && (
          <>
            <div
              className="resizer-col is-open"
              onPointerDown={(e) => handleStartResize('ws-systems-right', e)}
              title="Drag to resize systems inspector"
            />
            <div
              className="assembly-ws-right-column"
              style={{ width: `${workspacePrefs.systems?.rightWidth || 335}px` }}
            >
              <SystemsRightInspector
                overview={systemsOverview}
                selectedItem={activeSysSelectedItem}
                lightSwitches={effectiveSysLightSwitches}
                onToggleLightSwitch={(k) => setSysLightSwitches(prev => ({ ...prev, [k]: !prev[k] }))}
                onResetLights={() => setSysLightSwitches({
                  ignition: false, drl: false, lowbeam: false, highbeam: false,
                  fog: false, brakelights: false, reverse: false,
                  signal_L: false, signal_R: false, hazard: false, lightbar: false, interior: false
                })}
                openablesProgress={sysOpenablesProgress}
                onSetOpenableProgress={(id, val, animate = false) => {
                  if (animate) {
                    animateSysOpenables({ [id]: val });
                  } else {
                    const existingRaf = sysOpenablesAnimRef.current.get(id);
                    if (existingRaf) {
                      cancelAnimationFrame(existingRaf);
                      sysOpenablesAnimRef.current.delete(id);
                    }
                    setSysOpenablesProgress(prev => ({ ...prev, [id]: val }));
                  }
                }}
                onSetAllOpenables={(val) => {
                  const targets = {};
                  for (const op of systemsOverview.openables || []) targets[op.id] = val;
                  animateSysOpenables(targets);
                }}
                propSim={sysPropSim}
                onChangePropSim={setSysPropSim}
                suspensionSim={sysSuspensionSim}
                onChangeSuspensionSim={setSysSuspensionSim}
                onUpdateSelectedItem={handleSysUpdateItemTransform}
                onDeleteSelectedItem={handleSysDeleteItem}
                onFocus3D={handleSysFocus3D}
                onJumpToCode={handleSysJumpToCode}
              />
            </div>
          </>
        )}
      </div>

      {/* Bottom Status Bar */}
      <StatusBar
        activeFile={
          activeWorkspace === 'assembly' && activeAssemblyTab
            ? { title: activeAssemblyTab.configFileName || `${activeAssemblyTab.title}.pc`, isDirty: Boolean(activeAssemblyTab.isDirty) }
            : activeWorkspace === 'mechanical'
            ? { title: (mechCodeFilePath ? mechCodeFilePath.split(/[\\/]/).pop() : '') || (activeTab?.tabType !== 'meshes' ? activeTab?.title : '') || 'Mechanical Studio', isDirty: Boolean(activeTab?.tabType !== 'meshes' && activeTab?.isDirty) }
            : activeWorkspace === 'systems'
            ? { title: (sysCodeFilePath ? sysCodeFilePath.split(/[\\/]/).pop() : '') || 'Systems Studio', isDirty: Boolean(activeTab?.tabType !== 'meshes' && activeTab?.isDirty) }
            : activeTab
        }
        problems={validationResult.problems}
        partCount={partCount}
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

      {/* 0.40 System Placers Modal (Triggers, Modular Bulbs, Occupants) */}
      <SystemPlacerModal
        isOpen={systemPlacerModalOpen}
        onClose={() => setSystemPlacerModalOpen(false)}
        activePartName={Object.keys(activeViewportParts || {}).filter(k => k !== '__meta')[0] || 'main'}
        activePartData={activeViewportParts ? Object.entries(activeViewportParts).filter(([k, p]) => k !== '__meta' && p && typeof p === 'object').map(([, p]) => p)[0] : null}
        selectedNodeId={selectedNodeId}
        multiSelectedNodes={multiSelectedNodes}
        onInsertSectionRows={handleInsertPlacerSections}
      />

      {/* App-Wide Settings Overlay (available from any workspace without affecting editor tabs) */}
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
