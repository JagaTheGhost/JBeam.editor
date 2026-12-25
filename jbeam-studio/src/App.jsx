import React, { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import {
  matchWorkspaceShortcut,
  matchAppShortcut,
  matchSettingsShortcut
} from './utils/shortcutMatchers.js';
import {
  getSidebarPaneA11yProps,
  getSidebarStripA11yProps
} from './utils/sidebarAccessibility.js';

// Configure Monaco Environment for local web worker support
if (typeof window !== 'undefined') {
  let cachedFallbackWorkerUrl = null;
  window.MonacoEnvironment = {
    getWorker() {
      // Reuse a single fallback worker blob URL to eliminate repeated Blob allocations
      if (!cachedFallbackWorkerUrl) {
        const blob = new Blob([`self.onmessage = function () {};`], {
          type: 'application/javascript'
        });
        cachedFallbackWorkerUrl = URL.createObjectURL(blob);
      }
      return new Worker(cachedFallbackWorkerUrl);
    }
  };
}

loader.config({ monaco });

// JBeam Language & AST
import {
  registerJBeamLanguage,
  JBEAM_LANGUAGE_ID,
  setSymmetryGetter
} from './features/jbeam/monacoJBeam.js';
import { validateJBeamDocument } from './features/jbeam/jbeamValidator.js';
import {
  updateBeamPropertiesLossless,
  getPartPrefix,
  insertRowsIntoSectionLossless,
  updateTorqueTablePointLossless,
  scaleTorqueTableLossless,
  updateSectionPropertyLossless
} from './features/jbeam/astUpdater.js';
import {
  resolveHoveredJBeamElement,
  resolveElementsInLineRange
} from './features/jbeam/hoverProvider.js';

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
import CrashRecoveryBanner from './features/feedback/CrashRecoveryBanner.jsx';
import EditorTabs from './components/EditorTabs.jsx';
import AppBrandName from './components/AppBrandName.jsx';
import StatusBar from './components/StatusBar.jsx';
import { Button } from './components/ui/index.js';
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
import { Spinner, PaneLoadingOverlay } from './components/ui/index.js';

// Vehicle Assembly & Slot Management
import { buildWorkspaceIndex } from './features/assembly/vehicleIndexer.js';
import { buildCompiledVehicleComposite } from './domain/compiler/index.js';
import {
  resolveAssemblyTree,
  getActiveAssembledParts,
  buildCompositeVehicleData
} from './features/assembly/assemblyResolver.js';
import { useAssemblyManager } from './features/assembly/useAssemblyManager.js';
import { useMonacoController } from './features/editor/useMonacoController.js';
import {
  detectCursorNodeContext,
  extractNodeCommentSections
} from './features/jbeam/nodePlacementUtils.js';
import AppModalsHost from './components/AppModalsHost.jsx';
import { DaeMeshPanel } from './features/meshes/DaeMeshPanel.jsx';

// Studio Tools (Blueprints, OBJ Converter & Dedicated Mechanical Workspace)
import { DEFAULT_BLUEPRINT_CONFIG } from './features/viewport/blueprintManager.js';
import { extractMechanicalOverview } from './features/mechanical/mechanicalExtractor.js';
import {
  AssemblyWorkspaceHeader,
  AssemblySlotsPane,
  AssemblyStudioPane
} from './features/assembly/AssemblyWorkspaceView.jsx';
import {
  MechanicalLeftPane,
  MechanicalCenterCanvas,
  MechanicalCompanionHeader,
  MechanicalRightInspector
} from './features/mechanical/MechanicalWorkspaceView.jsx';
import { MechanicalViewport3D } from './features/mechanical/MechanicalViewport3D.jsx';
import { MechanicalCodeViewer } from './features/mechanical/MechanicalCodeViewer.jsx';
import { generateSingleMechanicalPart } from './features/powertrain/powertrainParser.js';
import {
  loadWorkspacePrefs,
  saveWorkspacePrefs,
  VALID_WORKSPACE_IDS
} from './features/workspaces/workspaceRegistry.js';
import { SystemsViewport3D } from './features/systems/SystemsViewport3D.jsx';
import {
  SystemsWorkspaceHeader,
  SystemsLeftPane,
  SystemsRightInspector
} from './features/systems/SystemsWorkspaceView.jsx';
import { PartsLibraryWorkspace } from './features/partsLibrary/PartsLibraryWorkspace.jsx';
import { DetachedViewportApp } from './features/viewport/DetachedViewportApp.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import {
  loadAppSettings,
  saveAppSettings,
  loadLayoutPrefs,
  saveLayoutPrefs
} from './utils/appSettings.js';
import GlobalTooltip from './components/GlobalTooltip.jsx';
import { useJBeamValidation } from './hooks/useJBeamValidation.js';
import { useSelectionState } from './hooks/useSelectionState.js';
import { useTabManagement } from './hooks/useTabManagement.js';
import { useElectronMenu } from './hooks/useElectronMenu.js';
import { useJBeamEditing } from './hooks/useJBeamEditing.js';
import { useViewportSync } from './hooks/useViewportSync.js';
import { useDaeMeshManager } from './hooks/useDaeMeshManager.js';
import { useSystemsWorkspace } from './hooks/useSystemsWorkspace.js';
import { useMechanicalWorkspace } from './hooks/useMechanicalWorkspace.js';
import { HistoryManager } from './features/jbeam/historyManager.js';
import {
  loadSavedWorkspacePath,
  saveWorkspacePath
} from './infrastructure/sessionStorage.js';
import {
  getLegalConsentStatus,
  acceptLegalTerms,
  exitApplication
} from './features/legal/legalConsentService.js';

export const APP_VERSION = 'v0.6';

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
  const isDetachedWindowRoute =
    typeof window !== 'undefined' &&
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
  const [mountedWorkspaces, setMountedWorkspaces] = useState(
    () => new Set([activeWorkspace, 'jbeam'])
  );
  useEffect(() => {
    setMountedWorkspaces((prev) => {
      if (prev.has(activeWorkspace)) return prev;
      const next = new Set(prev);
      next.add(activeWorkspace);
      return next;
    });
  }, [activeWorkspace]);
  useEffect(() => {
    saveWorkspacePrefs(workspacePrefs);
  }, [workspacePrefs]);
  const prevJbeamViewportSourceRef = useRef('activeDocument');
  const [leftTab, setLeftTab] = useState(() =>
    initialLayout.leftTab === 'assembly' || initialLayout.leftTab === 'mechanical'
      ? 'files'
      : initialLayout.leftTab || 'files'
  ); // 'files' | 'meshes'
  const [mountedLeftTabs, setMountedLeftTabs] = useState(
    () =>
      new Set([
        initialLayout.leftTab === 'assembly' || initialLayout.leftTab === 'mechanical'
          ? 'files'
          : initialLayout.leftTab || 'files',
        'files'
      ])
  );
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
  const [workspaceIndex, setWorkspaceIndex] = useState({
    partsMap: {},
    slotTypeMap: {},
    configurations: [],
    rootParts: []
  });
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
    () => assemblyTabs.find((t) => t.id === activeAssemblyTabId) || assemblyTabs[0] || null,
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
  const [mechConfigFile, setMechConfigFile] = useState('__default_slots__');
  const [mechCompositeParts, setMechCompositeParts] = useState(null);
  const [sysPartScope, setSysPartScope] = useState('default'); // 'default' | 'systems' | 'all'
  const [sysConfigFile, setSysConfigFile] = useState('__default_slots__'); // '__default_slots__' or explicit .pc fileName
  const [sysAssembledCompositeParts, setSysAssembledCompositeParts] = useState(null);
  const [sysAllCompositeParts, setSysAllCompositeParts] = useState(null);
  const sysResolvedConfigFile = sysConfigFile || '__default_slots__';

  const sysActiveConfig = useMemo(() => {
    if (!sysResolvedConfigFile || sysResolvedConfigFile === '__default_slots__') return null;
    return (
      (workspaceIndex.configurations || []).find((c) => c.fileName === sysResolvedConfigFile) ||
      null
    );
  }, [sysResolvedConfigFile, workspaceIndex.configurations]);

  const sysRootPart = useMemo(() => {
    if (sysActiveConfig?.mainPartName && workspaceIndex.partsMap?.[sysActiveConfig.mainPartName]) {
      return sysActiveConfig.mainPartName;
    }
    return activeRootPart || workspaceIndex.rootParts?.[0]?.partName || '';
  }, [sysActiveConfig, activeRootPart, workspaceIndex.partsMap, workspaceIndex.rootParts]);

  const sysConfigParts =
    sysActiveConfig?.parts ||
    (activeSlotSelections && Object.keys(activeSlotSelections).length > 0
      ? activeSlotSelections
      : EMPTY_ASSEMBLY_MAP);
  const sysConfigVars = sysActiveConfig?.vars || activeConfigVars || EMPTY_ASSEMBLY_MAP;
  const sysConfigPaints =
    (sysActiveConfig?.paints?.length ? sysActiveConfig.paints : activeAssemblyTab?.paints) || null;

  const sysTree = useMemo(() => {
    if (!sysRootPart || !workspaceIndex.partsMap?.[sysRootPart]) return null;
    return resolveAssemblyTree(
      sysRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      sysConfigParts,
      new Set(),
      0,
      null,
      sysConfigVars
    );
  }, [sysRootPart, workspaceIndex, sysConfigParts, sysConfigVars]);
  const mechActiveConfig = useMemo(() => {
    if (!mechConfigFile || mechConfigFile === '__default_slots__') return null;
    return (
      (workspaceIndex.configurations || []).find((c) => c.fileName === mechConfigFile) || null
    );
  }, [mechConfigFile, workspaceIndex.configurations]);

  const mechRootPart = useMemo(() => {
    if (mechActiveConfig?.mainPartName && workspaceIndex.partsMap?.[mechActiveConfig.mainPartName]) {
      return mechActiveConfig.mainPartName;
    }
    return workspaceIndex.rootParts?.[0]?.partName || '';
  }, [mechActiveConfig, workspaceIndex.partsMap, workspaceIndex.rootParts]);

  const mechConfigParts = mechActiveConfig?.parts || EMPTY_ASSEMBLY_MAP;
  const mechConfigVars = mechActiveConfig?.vars || EMPTY_ASSEMBLY_MAP;

  // Global Multi-File Undo / Redo History
  const historyManagerRef = useRef(null);
  if (!historyManagerRef.current) {
    historyManagerRef.current = new HistoryManager(200);
  }
  const isApplyingHistoryRef = useRef(false);
  const [, setHistoryVersion] = useState(0);
  const bumpHistoryVersion = useCallback(() => setHistoryVersion((v) => v + 1), []);
  const [viewportSource, setViewportSource] = useState('activeDocument'); // 'activeDocument', 'openTabs' (Multi-Part Linkage), or 'assembly'
  const [isScanningWorkspace, setIsScanningWorkspace] = useState(false);
  const [isOpeningFile, setIsOpeningFile] = useState(false);
  const [openingFileName, setOpeningFileName] = useState('');
  const [isMonacoMounted, setIsMonacoMounted] = useState(false);
  const handleSelectWorkspace = useCallback(
    (nextWorkspaceId) => {
      if (!VALID_WORKSPACE_IDS.includes(nextWorkspaceId)) return;
      setWorkspacePrefs((prev) => {
        const current = prev.activeWorkspace || 'jbeam';
        if (current === nextWorkspaceId) return prev;
        if (current === 'jbeam') {
          prevJbeamViewportSourceRef.current = viewportSource;
        }
        if (nextWorkspaceId === 'assembly') {
          setViewportSource('assembly');
        } else if (nextWorkspaceId === 'jbeam') {
          setViewportSource(prevJbeamViewportSourceRef.current || 'activeDocument');
        }
        return { ...prev, activeWorkspace: nextWorkspaceId };
      });
    },
    [viewportSource, compositeVehicleParts]
  );
  const [nonActiveViewType, setNonActiveViewType] = useState('cadWire'); // 'cadWire', 'mountPoints', 'crossBeams', 'ghost', 'wireframe', 'dimmed'
  const [codeHoveredElement, setCodeHoveredElement] = useState(null);
  const [codeSelectedElements, setCodeSelectedElements] = useState(null);
  const [hoverFocusDimming, setHoverFocusDimming] = useState(true);
  const [mechanicalKinematicsPreview, setMechanicalKinematicsPreview] = useState({
    steering: 0,
    compression: 0
  });
  const [focusCameraTrigger, setFocusCameraTrigger] = useState(null);
  const [isNewVehicleModalOpen, setIsNewVehicleModalOpen] = useState(false);

  // Versioned Legal Acceptance & In-App Legal Documents (Phase L3)
  const [legalChecked, setLegalChecked] = useState(false);
  const [legalStatus, setLegalStatus] = useState({ requiresAcceptance: false });
  const [activeLegalDoc, setActiveLegalDoc] = useState(null);
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getLegalConsentStatus()
      .then((status) => {
        if (!active) return;
        if (status && typeof status === 'object') {
          setLegalStatus(status);
        } else {
          setLegalStatus({
            ok: false,
            requiresAcceptance: true,
            requiresTerms: true,
            requiresPrivacy: true
          });
        }
        setLegalChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setLegalStatus({
          ok: false,
          requiresAcceptance: true,
          requiresTerms: true,
          requiresPrivacy: true
        });
        setLegalChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAcceptLegalTerms = useCallback(
    async ({ termsAccepted, privacyAccepted, requiresTerms, requiresPrivacy }) => {
      const res = await acceptLegalTerms({
        termsAccepted,
        privacyAccepted,
        requiresTerms,
        requiresPrivacy
      });
      if (res?.ok) {
        setLegalStatus((prev) => ({
          ...prev,
          requiresAcceptance: false,
          requiresTerms: false,
          requiresPrivacy: false,
          record: res.record
        }));
      }
      return res;
    },
    []
  );

  const handleExitWithoutAccepting = useCallback(async () => {
    await exitApplication();
  }, []);

  // UI Layout State (Persisted via versioned appSettings.js layout store)
  const [layoutMode, setLayoutMode] = useState(initialLayout.layoutMode); // 'hybrid', 'code', 'viewport'
  const [splitRatio, setSplitRatio] = useState(initialLayout.splitRatio); // percentage for code editor width
  const [rightTab, setRightTab] = useState(initialLayout.rightTab); // 'structure', 'inspector'
  const [bottomPanelOpen, setBottomPanelOpen] = useState(initialLayout.bottomPanelOpen);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(initialLayout.leftSidebarOpen);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(initialLayout.rightSidebarOpen);
  const [systemsLeftOpen, setSystemsLeftOpen] = useState(true);
  const [systemsRightOpen, setSystemsRightOpen] = useState(true);
  const [mechLeftOpen, setMechLeftOpen] = useState(true);
  const [assemblyLeftOpen, setAssemblyLeftOpen] = useState(true);
  const [assemblyRightOpen, setAssemblyRightOpen] = useState(true);
  const [mechCodeCollapsed, setMechCodeCollapsed] = useState(false);
  const [sysCodeCollapsed, setSysCodeCollapsed] = useState(false);
  const [sysCodeHeight, setSysCodeHeight] = useState(220);
  const [sysCodeResizing, setSysCodeResizing] = useState(false);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState(initialLayout.leftSidebarWidth);
  const [rightSidebarWidth, setRightSidebarWidth] = useState(initialLayout.rightSidebarWidth);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(initialLayout.bottomPanelHeight);

  const leftExpandedPaneRef = useRef(null);
  const leftCollapsedStripRef = useRef(null);
  const leftCollapseBtnRef = useRef(null);
  const leftExpandBtnRef = useRef(null);
  const prevLeftSidebarOpenRef = useRef(leftSidebarOpen);

  const rightExpandedPaneRef = useRef(null);
  const rightCollapsedStripRef = useRef(null);
  const rightCollapseBtnRef = useRef(null);
  const rightExpandBtnRef = useRef(null);
  const prevRightSidebarOpenRef = useRef(rightSidebarOpen);

  useEffect(() => {
    const prev = prevLeftSidebarOpenRef.current;
    prevLeftSidebarOpenRef.current = leftSidebarOpen;
    if (prev === leftSidebarOpen || typeof document === 'undefined') return;
    const active = document.activeElement;
    if (!leftSidebarOpen && leftExpandedPaneRef.current?.contains(active)) {
      leftExpandBtnRef.current?.focus();
    } else if (leftSidebarOpen && leftCollapsedStripRef.current?.contains(active)) {
      leftCollapseBtnRef.current?.focus();
    }
  }, [leftSidebarOpen]);

  useEffect(() => {
    const prev = prevRightSidebarOpenRef.current;
    prevRightSidebarOpenRef.current = rightSidebarOpen;
    if (prev === rightSidebarOpen || typeof document === 'undefined') return;
    const active = document.activeElement;
    if (!rightSidebarOpen && rightExpandedPaneRef.current?.contains(active)) {
      rightExpandBtnRef.current?.focus();
    } else if (rightSidebarOpen && rightCollapsedStripRef.current?.contains(active)) {
      rightCollapseBtnRef.current?.focus();
    }
  }, [rightSidebarOpen]);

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
  const cameraStateRef = useRef(null);
  const [partsLibrarySyncState, setPartsLibrarySyncState] = useState(null);
  const [partsLibraryRemoteTransform, setPartsLibraryRemoteTransform] = useState(null);
  const [isResizing, setIsResizing] = useState(false);

  // Smooth Section Resizing Handler (Left Sidebar, Right Sidebar, Bottom Panel, Split Pane)
  const handleStartResize = useCallback(
    (type, startEvent) => {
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
          setLeftSidebarWidth(Math.max(300, Math.min(900, startLeftW + delta)));
        } else if (type === 'right-sidebar') {
          const delta = startX - moveEvent.clientX;
          setRightSidebarWidth(Math.max(340, Math.min(520, startRightW + delta)));
        } else if (type === 'ws-assembly-left') {
          const delta = moveEvent.clientX - startX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            assembly: {
              ...prev.assembly,
              leftWidth: Math.max(260, Math.min(560, startWsAsmLeft + delta))
            }
          }));
        } else if (type === 'ws-assembly-right') {
          const delta = startX - moveEvent.clientX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            assembly: {
              ...prev.assembly,
              rightWidth: Math.max(260, Math.min(520, startWsAsmRight + delta))
            }
          }));
        } else if (type === 'ws-mechanical-left') {
          const delta = moveEvent.clientX - startX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            mechanical: {
              ...prev.mechanical,
              leftWidth: Math.max(220, Math.min(440, startWsMechLeft + delta))
            }
          }));
        } else if (type === 'ws-mechanical-right') {
          const delta = startX - moveEvent.clientX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            mechanical: {
              ...prev.mechanical,
              rightWidth: Math.max(280, Math.min(820, startWsMechRight + delta))
            }
          }));
        } else if (type === 'ws-systems-left') {
          const delta = moveEvent.clientX - startX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            systems: {
              ...prev.systems,
              leftWidth: Math.max(220, Math.min(440, startWsSysLeft + delta))
            }
          }));
        } else if (type === 'ws-systems-right') {
          const delta = startX - moveEvent.clientX;
          setWorkspacePrefs((prev) => ({
            ...prev,
            systems: {
              ...prev.systems,
              rightWidth: Math.max(260, Math.min(520, startWsSysRight + delta))
            }
          }));
        } else if (type === 'bottom-panel') {
          const delta = startY - moveEvent.clientY;
          setBottomPanelHeight(Math.max(100, Math.min(350, startBottomH + delta)));
        } else if (type === 'split-pane') {
          const deltaX = moveEvent.clientX - startX;
          const availableW =
            window.innerWidth -
            (leftSidebarOpen ? leftSidebarWidth : 0) -
            (rightSidebarOpen ? rightSidebarWidth : 0);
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
    },
    [
      leftSidebarWidth,
      rightSidebarWidth,
      bottomPanelHeight,
      splitRatio,
      leftSidebarOpen,
      rightSidebarOpen,
      workspacePrefs
    ]
  );

  // App Settings & Diagnostics State
  const [appSettings, setAppSettings] = useState(() => loadAppSettings());

  const handleUpdateAppSettings = useCallback(
    (nextSettings) => {
      const saved = saveAppSettings(nextSettings);
      setAppSettings(saved);
      if (saved.defaultSymmetry !== appSettings.defaultSymmetry) {
        setSymmetryEnabled(Boolean(saved.defaultSymmetry));
      }
      if (saved.defaultGridSnap !== appSettings.defaultGridSnap) {
        setGridSnap(Number(saved.defaultGridSnap) || 0.1);
      }
    },
    [appSettings.defaultSymmetry, appSettings.defaultGridSnap]
  );

  // Auto-detect BeamNG.drive installation on startup
  useEffect(() => {
    if (appSettings.beamngCommonAccess === 'denied' || appSettings.beamngGamePath) return;
    if (!window.jbeamAPI?.detectBeamngInstall) return;
    let cancelled = false;
    window.jbeamAPI
      .detectBeamngInstall()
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
    return () => {
      cancelled = true;
    };
  }, [appSettings.beamngCommonAccess, appSettings.beamngGamePath]);
  const [symmetryEnabled, setSymmetryEnabled] = useState(
    () => appSettings.defaultSymmetry !== false
  );
  const [activeTool, setActiveTool] = useState('select'); // 'select', 'addNode', 'addBeam', 'addTri', 'batchRename'
  const [gridSnap, setGridSnap] = useState(() => Number(appSettings.defaultGridSnap) || 0.1);
  const [batchRenamePattern, setBatchRenamePattern] = useState('#fl');
  const [batchRenameIndex, setBatchRenameIndex] = useState(1);
  const [lastRenamedFeedback, setLastRenamedFeedback] = useState(null);
  const [multiPartFeedback, setMultiPartFeedback] = useState(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, column: 1 });
  const [scrollTopInfo, setScrollTopInfo] = useState({
    line: 1,
    stickyHeight: 0,
    lineNumbersLeft: 0,
    lineNumbersWidth: 40,
    contentLeft: 60,
    contentWidth: 400,
    lineHeight: 19,
    fontSize: 13
  });
  const [gameLogEntries, setGameLogEntries] = useState([]);

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const activeViewportPartsRef = useRef(null);
  const clearSelectionRef = useRef(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isPrivacyPolicyOpen, setIsPrivacyPolicyOpen] = useState(false);
  const [recoveryIncident, setRecoveryIncident] = useState(null);
  const [feedbackInitialIncident, setFeedbackInitialIncident] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.jbeamAPI?.diagnostics?.getRecoveryIncident) return;
    window.jbeamAPI.diagnostics
      .getRecoveryIncident()
      .then((res) => {
        if (res?.ok && res.incident) {
          setRecoveryIncident(res.incident);
        }
      })
      .catch(() => {});
  }, []);

  // Sync persisted diagnostic & crash-dump retention preferences to main process on startup and change
  useEffect(() => {
    if (typeof window === 'undefined' || !window.jbeamAPI?.diagnostics?.updateRetention) return;
    window.jbeamAPI.diagnostics
      .updateRetention({
        maxLogFiles: appSettings?.diagnosticLogRetentionFiles,
        maxCrashDumps: appSettings?.crashDumpRetentionCount
      })
      .catch(() => {});
  }, [appSettings?.diagnosticLogRetentionFiles, appSettings?.crashDumpRetentionCount]);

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
    pendingAppCloseDirtyTabs,
    handleCancelAppClose,
    handleDiscardAppClose,
    handleConfirmSaveAppClose,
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

  const editorNodeContext = useMemo(
    () => detectCursorNodeContext(activeTab?.content || '', cursorPos?.line),
    [activeTab?.content, cursorPos?.line]
  );
  const stickyNodeContext = useMemo(() => {
    const scrollCtx = detectCursorNodeContext(activeTab?.content || '', scrollTopInfo.line);
    return scrollCtx?.inNodesSection ? scrollCtx : null;
  }, [activeTab?.content, scrollTopInfo.line]);
  const cursorNodeContext = activeTool === 'addNode' ? editorNodeContext : null;
  const commentSections = useMemo(
    () =>
      activeTool === 'addNode' ? extractNodeCommentSections(activeTab?.content || '') : [],
    [activeTool, activeTab?.content]
  );

  // Switch Left Sidebar Tab (Files / Meshes; Assembly & Mechanical route to their dedicated Workspaces)
  const handleSwitchLeftTab = useCallback(
    (targetTab) => {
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
      setLeftTab((prevTab) => {
        if (prevTab === targetTab) return prevTab;
        if (prevTab === 'assembly' || prevTab === 'mechanical') {
          const restored =
            prevViewportSourceBeforeAssemblyRef.current &&
            prevViewportSourceBeforeAssemblyRef.current !== 'assembly'
              ? prevViewportSourceBeforeAssemblyRef.current
              : 'activeDocument';
          startTransition(() => {
            setViewportSource(restored);
          });
        }
        return targetTab;
      });
    },
    [handleSelectWorkspace, openSpecialTab]
  );

  const symmetryEnabledRef = useRef(symmetryEnabled);
  useEffect(() => {
    symmetryEnabledRef.current = symmetryEnabled;
  }, [symmetryEnabled]);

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
  const {
    visualMeshDaeText,
    setVisualMeshDaeText,
    visualMeshName,
    setVisualMeshName,
    highlightedSubmesh,
    setHighlightedSubmesh,
    hoveredSubmesh,
    setHoveredSubmesh,
    visualMeshSubnames,
    visualMeshSubmeshDetails,
    setVisualMeshSubmeshDetails,
    spawnedMeshNames,
    setSpawnedMeshNames,
    selectedDaePath,
    setSelectedDaePath,
    meshOpacity,
    setMeshOpacity,
    meshWireframe,
    setMeshWireframe,
    isLoadingMesh,
    loadingMeshName,
    discoveredDaeFiles,
    handleToggleSpawnMesh,
    handleSpawnAllMeshes,
    handleDespawnAllMeshes,
    handleUpdateSubmeshNames,
    handleLoadDaeContent,
    handleUnloadDae,
    handleHighlightSubmesh,
    handleUploadDaeFile,
    handleOpenDaeDialog,
    handleSelectAllDiscoveredDae,
    handleSelectDiscoveredDae
  } = useDaeMeshManager({
    workspacePath,
    workspaceFiles,
    setWorkspaceFiles,
    layoutMode,
    setLayoutMode,
    setRightTab,
    openSpecialTab
  });

  const effectiveHighlightedSubmesh = hoveredSubmesh ?? highlightedSubmesh;

  useEffect(() => {
    if (!leftSidebarOpen || leftTab !== 'meshes' || activeWorkspace !== 'jbeam') {
      setHoveredSubmesh(null);
    }
  }, [leftSidebarOpen, leftTab, activeWorkspace, setHoveredSubmesh]);

  // Studio Tools State (Blueprints, Wavefront OBJ Converter, & 0.40 Placers)
  const [blueprintConfig, setBlueprintConfig] = useState(DEFAULT_BLUEPRINT_CONFIG);
  const [blueprintModalOpen, setBlueprintModalOpen] = useState(false);
  const [objModalOpen, setObjModalOpen] = useState(false);
  const [systemPlacerModalOpen, setSystemPlacerModalOpen] = useState(false);

  const { validationResult, setValidationResult, validationResultRef, runValidation } =
    useJBeamValidation({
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

  const { handleEditorWillMount, handleEditorDidMount, handleEditorChange } = useMonacoController({
    editorRef,
    monacoRef,
    symmetryEnabledRef,
    isSelectingFromViewportRef,
    validationResultRef,
    activeTab,
    activeTabId,
    activeTabIdRef,
    tabs,
    tabsRef,
    setTabs,
    runValidation,
    setCursorPos,
    setScrollTopLine: setScrollTopInfo,
    setCodeSelectedElements,
    setCodeHoveredElement,
    setSelectedNodeId,
    setMultiSelectedNodes,
    setSelectedBeamInfo,
    setSelectedSurfaceInfo,
    setRightSidebarOpen,
    setRightTab,
    isApplyingHistoryRef,
    historyManagerRef,
    bumpHistoryVersion
  });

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
    const targetFilePath =
      options.filePath ||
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
      setLayoutMode((prev) => (prev === 'viewport' ? 'code' : prev));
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
  const applyHistoryGroup = useCallback(
    (group, isUndo) => {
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
        const nextTabs = allTabs.map((t) =>
          patchMap.has(t.id) ? { ...t, content: patchMap.get(t.id), isDirty: true } : t
        );
        if (tabsRef.current) tabsRef.current = nextTabs;
        setTabs(nextTabs);

        if (patchMap.has(curActiveId)) {
          const activeNextText = patchMap.get(curActiveId);
          const curTab = nextTabs.find((t) => t.id === curActiveId);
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
    },
    [activeTabId, tabs, runValidation, bumpHistoryVersion]
  );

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
      const workspaceId = matchWorkspaceShortcut(e);
      if (workspaceId) {
        e.preventDefault();
        e.stopPropagation();
        handleSelectWorkspace(workspaceId);
        return;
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
    const resolvedFilePath =
      (partName && workspaceIndex?.partsMap?.[partName]?.filePath) ||
      (partName && compositeVehicleParts?.[partName]?.__filePath);

    if (resolvedFilePath) {
      ensureFileOpenAndJump(resolvedFilePath, null, deviceName);
      return;
    }

    if (!isViewportDetached) {
      setLayoutMode((prev) => (prev === 'viewport' ? 'code' : prev));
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
      setLayoutMode((prev) => (prev === 'viewport' ? 'code' : prev));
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
          let folder = currentLevel.find((item) => item.isDirectory && item.name === partName);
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
    const fileName = filePath.split(/[\\/]/).pop();
    setOpeningFileName(fileName || 'file');
    setIsOpeningFile(true);
    try {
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
    } finally {
      setIsOpeningFile(false);
      setOpeningFileName('');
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
          types: [
            {
              description: 'BeamNG JBeam & Vehicle Files',
              accept: { 'text/plain': ['.jbeam', '.json', '.pc'] }
            }
          ]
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
  const readPartFileContent = useCallback(
    async (filePath) => {
      if (!filePath) return null;
      const normTarget = String(filePath).replace(/\\/g, '/').toLowerCase();
      const curTabs = tabsRef.current || tabs || [];
      const openTab = curTabs.find(
        (t) => t.filePath && String(t.filePath).replace(/\\/g, '/').toLowerCase() === normTarget
      );
      if (openTab && openTab.content !== undefined) return openTab.content;

      if (commonPartsContentRef.current[filePath] !== undefined) {
        return commonPartsContentRef.current[filePath];
      }

      if (fileTextCacheRef.current[filePath] !== undefined) {
        return fileTextCacheRef.current[filePath];
      }

      if (
        filePath &&
        filePath.startsWith('beamng-common://') &&
        appSettings.beamngGamePath &&
        window.jbeamAPI?.readBeamngCommonFiles
      ) {
        const res = await window.jbeamAPI.readBeamngCommonFiles(appSettings.beamngGamePath, [
          filePath
        ]);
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
    },
    [tabs, workspaceFiles]
  );

  // Ensure a file is opened as an editor tab and reveal line or search token
  const ensureFileOpenAndJump = useCallback(
    async (filePath, lineNumber = null, searchToken = null) => {
      if (!isViewportDetached) {
        setLayoutMode((prev) => (prev === 'viewport' ? 'code' : prev));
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
      const existingTab = tabs.find(
        (t) => t.filePath && t.filePath.replace(/\\/g, '/') === normTarget
      );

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
    },
    [tabs, readPartFileContent, openContentAsTab]
  );

  // Jump to declared powertrain device or element across vehicle files
  const handleJumpToMechanicalElement = useCallback(
    (el) => {
      if (!el) return;
      const targetPart = el.partName;
      const targetName = el.name || el.item?.name;
      const resolvedFilePath =
        el.filePath ||
        (targetPart && workspaceIndex?.partsMap?.[targetPart]?.filePath) ||
        (targetPart && compositeVehicleParts?.[targetPart]?.__filePath);

      let targetLine = null;
      if (el.item?.__meta?.range) {
        targetLine = el.item.__meta.range[0] + 1;
      }

      ensureFileOpenAndJump(resolvedFilePath, targetLine, targetName);
    },
    [workspaceIndex, compositeVehicleParts, ensureFileOpenAndJump]
  );

  // Focus mechanical component (device, hydro, mount) in 3D Viewport
  const handleFocusMechanicalIn3D = useCallback(
    (nodeId, options = {}) => {
      // 1. Ensure assembly 3D source is active so all vehicle parts are rendered
      if (compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0) {
        if (viewportSource !== 'assembly') {
          setViewportSource('assembly');
        }
      } else if (options.filePath) {
        // Standalone mode: ensure file is open
        const activeFilePath = (activeTabRef.current || activeTab)?.filePath;
        if (
          !activeFilePath ||
          activeFilePath.replace(/\\/g, '/') !== options.filePath.replace(/\\/g, '/')
        ) {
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
        targetNodeId: nodeId || options.allBoundNodes?.[0] || null,
        targetBeam:
          options.otherNodeId && nodeId ? { id1: nodeId, id2: options.otherNodeId } : null,
        targetSubmesh: options.boundMeshes?.[0] || null,
        timestamp: Date.now()
      });
    },
    [compositeVehicleParts, viewportSource, handleOpenFile]
  );

  // Scan and Index vehicle mod directory for parts, slots, and .pc configs
  const scanAndIndexWorkspace = useCallback(async (folderPath) => {
    fileTextCacheRef.current = {};
    setMechSlotOverrides({});
    if (!folderPath) {
      setWorkspaceIndex({
        partsMap: {},
        slotTypeMap: {},
        configurations: [],
        rootParts: [],
        nodeToPartMap: {}
      });
      setMechCompositeParts(null);
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
      setCompositeVehicleParts(null);
      return;
    }
    setIsScanningWorkspace(true);
    try {
      let files = [];
      if (window.jbeamAPI?.scanVehicle) {
        files = await window.jbeamAPI.scanVehicle(folderPath);
      }
      if (files && files.length > 0) {
        const index = buildWorkspaceIndex(files, folderPath);
        setWorkspaceIndex(index);
        setSysConfigFile('__default_slots__');
        setMechConfigFile('__default_slots__');
        const defaultRoot = index.rootParts.length > 0 ? index.rootParts[0].partName : '';
        const defaultPcName = (index.defaultPc || '').toLowerCase();
        const defaultCfg =
          (defaultPcName &&
            index.configurations.find(
              (c) =>
                c.fileName?.toLowerCase() === defaultPcName ||
                c.fileName?.replace(/\.pc$/i, '').toLowerCase() === defaultPcName ||
                c.configurationName?.toLowerCase() === defaultPcName
            )) ||
          index.configurations[0] ||
          null;

        if (defaultCfg) {
          const resolvedRoot =
            defaultCfg.mainPartName && index.partsMap?.[defaultCfg.mainPartName]
              ? defaultCfg.mainPartName
              : defaultRoot || defaultCfg.mainPartName || '';
          const initialTab = {
            id: `pc-${defaultCfg.fileName || defaultCfg.filePath || Date.now()}`,
            configFileName: defaultCfg.fileName || '',
            filePath: defaultCfg.filePath || null,
            title:
              defaultCfg.configurationName ||
              defaultCfg.fileName?.replace(/\.pc$/i, '') ||
              'Default Config',
            model: defaultCfg.model || resolvedRoot,
            rootPart: resolvedRoot,
            slotSelections: { ...(defaultCfg.parts || {}) },
            configVars: { ...(defaultCfg.vars || {}) },
            paints: Array.isArray(defaultCfg.paints)
              ? defaultCfg.paints.map((p) => ({ ...p }))
              : [],
            licenseName: defaultCfg.licenseName || '',
            partVisibility: {},
            filterQuery: '',
            subTab: 'slots',
            isDirty: false
          };
          setAssemblyTabs([initialTab]);
          setActiveAssemblyTabId(initialTab.id);
          setCompareAssemblyTabId(null);
          if (activeWorkspace === 'assembly') {
            setViewportSource('assembly');
          }
        } else if (defaultRoot) {
          const blankTab = {
            id: `custom-${Date.now()}`,
            configFileName: '',
            filePath: null,
            title: 'Default Root Slots',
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
          if (activeWorkspace === 'assembly') {
            setViewportSource('assembly');
          }
        } else {
          setAssemblyTabs([]);
          setActiveAssemblyTabId(null);
          setCompareAssemblyTabId(null);
          setCompositeVehicleParts(null);
        }
      } else {
        // No vehicle files found in this directory
        setWorkspaceIndex({
          partsMap: {},
          slotTypeMap: {},
          configurations: [],
          rootParts: [],
          nodeToPartMap: {}
        });
        setAssemblyTabs([]);
        setActiveAssemblyTabId(null);
        setCompareAssemblyTabId(null);
        setCompositeVehicleParts(null);
      }
    } catch (err) {
      console.error('Error scanning workspace vehicle:', err);
      setWorkspaceIndex({
        partsMap: {},
        slotTypeMap: {},
        configurations: [],
        rootParts: [],
        nodeToPartMap: {}
      });
      setAssemblyTabs([]);
      setActiveAssemblyTabId(null);
      setCompareAssemblyTabId(null);
      setCompositeVehicleParts(null);
    } finally {
      setIsScanningWorkspace(false);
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
              const activeExists = loadedTabs.find((t) => t.id === savedActiveId);
              setActiveTabId(activeExists ? activeExists.id : loadedTabs[0].id);
            }
          }
        } catch (err) {
          console.warn('Could not restore tabs from localStorage:', err);
        }
      }
    };

    restoreSession();
    return () => {
      isCancelled = true;
    };
  }, [scanAndIndexWorkspace]);

  // Persist active workspace folder path via sessionStorage boundary
  useEffect(() => {
    saveWorkspacePath(workspacePath);
  }, [workspacePath]);

  const {
    isAssembling,
    serializeAssemblyTabToPc,
    assemblyTree,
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
  } = useAssemblyManager({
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
    mechSlotOverrides:
      Object.keys(mechSlotOverrides).length > 0
        ? { ...mechConfigParts, ...mechSlotOverrides }
        : mechConfigParts,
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
  });

  const handleOpenFolderDialog = async () => {
    try {
      if (window.jbeamAPI?.openFolderDialog) {
        const res = await window.jbeamAPI.openFolderDialog();
        if (!res.canceled && res.folderPath) {
          setWorkspacePath(res.folderPath);
          setWorkspaceFiles(res.files || []);
          scanAndIndexWorkspace(res.folderPath);
          setTabs((prev) => {
            const realTabs = prev.filter(
              (t) => !(t.id === 'tab-untitled' && !t.isDirty && !t.filePath)
            );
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
            const tree = buildTreeFromBrowserFiles(files);
            const folderName = files[0].webkitRelativePath?.split('/')[0] || 'Mod Workspace';
            setWorkspacePath(folderName);
            setWorkspaceFiles(tree);

            // Read .jbeam & .pc files for browser indexing
            const jbeamAndPc = files.filter(
              (f) => f.name.endsWith('.jbeam') || f.name.endsWith('.pc')
            );
            const payload = [];
            for (const f of jbeamAndPc) {
              const content = await f.text();
              payload.push({ path: f.webkitRelativePath || f.name, content });
            }
            if (payload.length > 0) {
              const index = buildWorkspaceIndex(payload, workspacePath);
              setWorkspaceIndex(index);
              setSysConfigFile('__default_slots__');
              setMechConfigFile('__default_slots__');
              const defaultRoot = index.rootParts.length > 0 ? index.rootParts[0].partName : '';
              if (defaultRoot) {
                const blankTab = {
                  id: `custom-${Date.now()}`,
                  configFileName: '',
                  filePath: null,
                  title: 'Default Root Slots',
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
    const dirtyTab = tabs.find((t) => t.isDirty);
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
    setWorkspaceIndex({
      partsMap: {},
      slotTypeMap: {},
      configurations: [],
      rootParts: [],
      nodeToPartMap: {}
    });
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

  const handleVehicleProjectCreated = useCallback(
    ({
      folderPath,
      files,
      vehicleId,
      mainJBeamContent,
      mainJBeamPath,
      daeContent,
      daeFileName
    }) => {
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
    },
    [scanAndIndexWorkspace, openContentAsTab, handleLoadDaeContent, handleSelectWorkspace]
  );

  const handleSave = async () => {
    if (!activeTab) return;
    try {
      if (activeTab.filePath && window.jbeamAPI?.saveDirectFile) {
        const res = await window.jbeamAPI.saveDirectFile(activeTab.filePath, activeTab.content);
        if (res.success) {
          setTabs((prev) =>
            prev.map((t) => (t.id === activeTab.id ? { ...t, isDirty: false } : t))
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
        setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, isDirty: false } : t)));
      }
    } catch (err) {
      console.error('Error saving file:', err);
    }
  };

  const handleSaveAs = async () => {
    if (!activeTab) return;
    try {
      if (window.jbeamAPI?.saveFileDialog) {
        const res = await window.jbeamAPI.saveFileDialog(
          activeTab.content,
          activeTab.filePath || activeTab.title
        );
        if (!res.canceled && res.filePath) {
          setTabs((prev) =>
            prev.map((t) =>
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
      if (matchSettingsShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setIsSettingsOpen((prev) => !prev);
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
        const restored =
          prevViewportSourceBeforeAssemblyRef.current &&
          prevViewportSourceBeforeAssemblyRef.current !== 'assembly'
            ? prevViewportSourceBeforeAssemblyRef.current
            : 'activeDocument';
        setViewportSource(restored);
      }
    } else {
      setLeftTab((prev) => (prev === 'assembly' || prev === 'meshes' ? 'files' : prev));
      if (prevType === 'assembly') {
        const restored =
          prevViewportSourceBeforeAssemblyRef.current &&
          prevViewportSourceBeforeAssemblyRef.current !== 'assembly'
            ? prevViewportSourceBeforeAssemblyRef.current
            : 'activeDocument';
        setViewportSource(restored);
      }
    }
  }, [activeTab?.tabType, viewportSource, handleSelectWorkspace]);

  const handleCreateWorkspaceFile = useCallback(
    async (fileName, customContent = null, targetDir = null) => {
      if (!fileName || !fileName.trim()) return;
      let cleanName = fileName.trim();
      if (!cleanName.includes('.')) {
        cleanName += '.jbeam';
      }

      let defaultContent = customContent !== null ? customContent : '';
      if (customContent === null && cleanName.endsWith('.jbeam')) {
        const partKey = cleanName
          .replace(/\.jbeam$/, '')
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '_');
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
        setWorkspaceFiles((prev) => [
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
    },
    [workspacePath, scanAndIndexWorkspace, openContentAsTab]
  );

  const handleCreateWorkspaceFolder = useCallback(
    async (folderName, targetDir = null) => {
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
        setWorkspaceFiles((prev) => [
          ...(prev || []),
          {
            name: cleanName,
            path: workspacePath ? `${workspacePath}/${cleanName}` : cleanName,
            isDirectory: true,
            children: []
          }
        ]);
      }
    },
    [workspacePath]
  );

  const handleNewFile = () => {
    const newTab = {
      id: `tab-${Date.now()}`,
      title: `untitled_${Date.now().toString().slice(-4)}.jbeam`,
      filePath: null,
      content: UNTITLED_JBEAM,
      isDirty: false
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  // Keyboard Shortcuts (Ctrl+S, Ctrl+N, Ctrl+O, Ctrl+W, Ctrl+B, Ctrl+J, Ctrl+R, Ctrl+`, Ctrl+\)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const action = matchAppShortcut(e);
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();

      if (action === 'save') {
        handleSave();
      } else if (action === 'newFile') {
        handleNewFile();
      } else if (action === 'openFile') {
        handleOpenFileDialog();
      } else if (action === 'closeTab') {
        if (activeTab && !activeTab.pinned) {
          handleCloseTab(activeTab.id);
        }
      } else if (action === 'toggleLeftSidebar') {
        setLeftSidebarOpen((prev) => !prev);
      } else if (action === 'toggleRightSidebar') {
        setRightSidebarOpen((prev) => !prev);
      } else if (action === 'reloadVehicle') {
        handleReloadActiveVehicle();
      } else if (action === 'toggleBottomPanel') {
        setBottomPanelOpen((prev) => !prev);
      } else if (action === 'cycleLayout') {
        setLayoutMode((prev) =>
          prev === 'viewport' ? 'hybrid' : prev === 'hybrid' ? 'code' : 'viewport'
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, handleSave, handleOpenFileDialog, handleCloseTab]);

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
    const openIds = new Set((tabs || []).map((t) => t.id));
    for (const key of bgValidationCacheRef.current.keys()) {
      if (!openIds.has(key)) {
        bgValidationCacheRef.current.delete(key);
      }
    }
  }, [tabs]);

  // Determine active parts for 3D Viewport & Inspector (Single Document vs Open Tabs vs Assembled Vehicle)
  const activeViewportParts = useMemo(() => {
    if (
      viewportSource === 'assembly' &&
      compositeVehicleParts &&
      Object.keys(compositeVehicleParts).length > 0
    ) {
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
        '#ec4899' // Component 7: Pink
      ];

      // 1. Process active tab (primary document, full opacity)
      const curParts = validationResult.parts || {};
      for (const pKey of Object.keys(curParts).filter((k) => k !== '__meta')) {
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
            for (const pKey of Object.keys(val.parts).filter((k) => k !== '__meta')) {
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

  const partsLibraryVehicleRef = useMemo(() => {
    const sourceParts =
      activeViewportParts && typeof activeViewportParts === 'object'
        ? activeViewportParts
        : compositeVehicleParts && typeof compositeVehicleParts === 'object'
          ? compositeVehicleParts
          : null;
    if (!sourceParts) return null;

    const partList = Array.isArray(sourceParts)
      ? sourceParts
      : Object.entries(sourceParts)
          .filter(([k]) => k !== '__meta' && k !== '__ir')
          .map(([, v]) => v);
    if (partList.length === 0) return null;

    const nodes = [];
    const beams = [];
    for (const part of partList) {
      if (!part || typeof part !== 'object' || part.__hidden) continue;
      if (Array.isArray(part.nodes)) {
        for (const n of part.nodes) {
          if (n?.id) {
            nodes.push({
              id: n.id,
              x: Number(n.pos?.[0] ?? n.x) || 0,
              y: Number(n.pos?.[1] ?? n.y) || 0,
              z: Number(n.pos?.[2] ?? n.z) || 0
            });
          }
        }
      } else if (part.nodes && typeof part.nodes === 'object') {
        for (const [nid, n] of Object.entries(part.nodes)) {
          if (nid === '__meta' || !n) continue;
          nodes.push({
            id: n.id || nid,
            x: Number(n.pos?.[0] ?? n.x) || 0,
            y: Number(n.pos?.[1] ?? n.y) || 0,
            z: Number(n.pos?.[2] ?? n.z) || 0
          });
        }
      }

      if (Array.isArray(part.beams)) {
        for (const b of part.beams) {
          if (b?.id1 && b?.id2) beams.push({ id1: b.id1, id2: b.id2 });
        }
      } else if (part.beams && typeof part.beams === 'object') {
        for (const [bid, b] of Object.entries(part.beams)) {
          if (bid === '__meta' || !b) continue;
          if (b.id1 && b.id2) beams.push({ id1: b.id1, id2: b.id2 });
        }
      }
    }
    return nodes.length > 0 ? { nodes, beams } : null;
  }, [activeViewportParts, compositeVehicleParts]);

  const neededCommonMeshNamesKey = React.useMemo(() => {
    const sources = [
      compositeVehicleParts,
      mechCompositeParts,
      sysAllCompositeParts,
      activeViewportParts
    ].filter(Boolean);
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
            if (typeof pr.flareName === 'string' && pr.flareName.trim())
              names.add(pr.flareName.trim());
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
      setCommonDaeModels((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    const dirs = usedCommonDaeDirsKey ? usedCommonDaeDirsKey.split('|').filter(Boolean) : [];
    const meshNames = neededCommonMeshNamesKey
      ? neededCommonMeshNamesKey.split('|').filter(Boolean)
      : [];

    window.jbeamAPI
      .readBeamngCommonDaesExact(appSettings.beamngGamePath, dirs, meshNames)
      .then((res) => {
        if (!cancelled && res?.success && Array.isArray(res.files)) {
          setCommonDaeModels(res.files);
        }
      })
      .catch(() => {
        if (!cancelled) setCommonDaeModels((prev) => (prev.length === 0 ? prev : []));
      });

    return () => {
      cancelled = true;
    };
  }, [
    usedCommonDaeDirsKey,
    neededCommonMeshNamesKey,
    appSettings.beamngCommonAccess,
    appSettings.beamngGamePath
  ]);

  const { nodeCollisionCount, collidingNodes, suggestedPrefix, openTabsBackgroundParts } =
    useMemo(() => {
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
              for (const pKey of Object.keys(val.parts).filter((k) => k !== '__meta')) {
                const p = val.parts[pKey];
                if (!p || typeof p !== 'object') continue;
                const scopedPartKey = bgParts[pKey] ? `${pKey}__tab_${t.id || t.title}` : pKey;
                bgParts[scopedPartKey] = p;
                if (p.nodes) {
                  for (const nid of Object.keys(p.nodes).filter((k) => k !== '__meta')) {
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
      const curPartKeys = Object.keys(curParts).filter((k) => k !== '__meta');
      const clashes = [];
      for (const pKey of curPartKeys) {
        const curPart = curParts[pKey];
        if (!curPart?.nodes) continue;
        for (const nid of Object.keys(curPart.nodes).filter((k) => k !== '__meta')) {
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
  const handleCreateFiles = useCallback(
    async (files) => {
      if (!files || typeof files !== 'object') return false;
      let targetDir = workspacePath;
      if (!targetDir && activeTab?.filePath) {
        const lastSlash = Math.max(
          activeTab.filePath.lastIndexOf('/'),
          activeTab.filePath.lastIndexOf('\\')
        );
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
        setWorkspaceFiles((prev) => {
          const updated = JSON.parse(JSON.stringify(prev || []));
          let targetFolder = updated.find(
            (item) => item.isDirectory && (item.name === targetDir || item.path === targetDir)
          );
          if (!targetFolder && updated.length === 1 && updated[0].isDirectory) {
            targetFolder = updated[0];
          }
          for (const [fileName, content] of Object.entries(files)) {
            const item = {
              name: fileName,
              path: targetFolder
                ? `${targetFolder.path}/${fileName}`
                : targetDir
                  ? `${targetDir}/${fileName}`
                  : fileName,
              isDirectory: false,
              isJBeam: fileName.endsWith('.jbeam'),
              isJson: fileName.endsWith('.pc') || fileName.endsWith('.json'),
              virtualContent: content
            };
            if (targetFolder) {
              if (!targetFolder.children) targetFolder.children = [];
              const idx = targetFolder.children.findIndex((c) => c.name === fileName);
              if (idx !== -1) targetFolder.children[idx] = item;
              else targetFolder.children.push(item);
            } else {
              const idx = updated.findIndex((c) => c.name === fileName);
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
        setWorkspaceIndex((prevIndex) => {
          const payload = Object.entries(files).map(([fileName, content]) => ({
            path: targetDir ? `${targetDir}/${fileName}` : fileName,
            content
          }));
          const newIndex = buildWorkspaceIndex(payload, workspacePath);
          if (!prevIndex) return newIndex;
          return {
            ...prevIndex,
            parts: { ...(prevIndex.parts || {}), ...(newIndex.parts || {}) },
            slots: { ...(prevIndex.slots || {}), ...(newIndex.slots || {}) },
            rootParts: [
              ...(prevIndex.rootParts || []),
              ...(newIndex.rootParts || []).filter(
                (np) => !prevIndex.rootParts?.some((op) => op.partName === np.partName)
              )
            ]
          };
        });
      }

      // Open the primary engine file as a tab so user immediately sees code
      if (createdEntries.length > 0) {
        const first = createdEntries[0];
        setTabs((prev) => {
          const existing = prev.find(
            (t) => t.fileName === first.name || (first.filePath && t.filePath === first.filePath)
          );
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
    },
    [workspacePath, activeTab, scanAndIndexWorkspace]
  );

  const handleInsertPlacerSections = useCallback(
    (batches) => {
      if (!Array.isArray(batches) || batches.length === 0) return;
      const partEntries = Object.entries(activeViewportParts || {}).filter(
        ([k, p]) => k !== '__meta' && p && typeof p === 'object'
      );
      const targetPartKey = partEntries[0]?.[0] || 'main';
      const targetTab = resolveTabForPartOrNode?.({ partName: targetPartKey }) || activeTab;
      if (!targetTab || targetTab.tabType !== 'code') return;

      let text = targetTab.content || '';
      for (const batch of batches) {
        if (!batch?.sectionName || !Array.isArray(batch.rows) || batch.rows.length === 0) continue;
        const res = insertRowsIntoSectionLossless(
          text,
          targetPartKey,
          batch.sectionName,
          batch.rows,
          batch.defaultHeader
        );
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
    },
    [activeViewportParts, resolveTabForPartOrNode, activeTab, applyEditToTab, runValidation]
  );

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
  const resolveOrOpenTabForPart = useCallback(
    async (targetPartKey, preferredPath = null) => {
      const normPath = (p) =>
        String(p || '')
          .replace(/\\/g, '/')
          .toLowerCase();
      const curTabs = tabsRef.current || tabs || [];

      if (preferredPath) {
        const normPref = normPath(preferredPath);
        const byPref = curTabs.find((t) => t.filePath && normPath(t.filePath) === normPref);
        if (byPref) return byPref;
      }

      const resolved = resolveTabForPartOrNode?.({ partName: targetPartKey });
      if (
        resolved?.tab &&
        !resolved.isFallback &&
        (resolved.tab.tabType === 'code' || !resolved.tab.tabType)
      ) {
        return resolved.tab;
      }

      const filePath =
        preferredPath ||
        workspaceIndex?.partsMap?.[targetPartKey]?.filePath ||
        compositeVehicleParts?.[targetPartKey]?.__filePath;

      if (filePath) {
        const norm = normPath(filePath);
        const byPath = curTabs.find((t) => t.filePath && normPath(t.filePath) === norm);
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
          if (
            tabsRef.current &&
            !tabsRef.current.some((t) => t.filePath && normPath(t.filePath) === norm)
          ) {
            tabsRef.current = [...tabsRef.current, newTab];
          }
          setTabs((prev) => {
            if (prev.some((t) => t.filePath && normPath(t.filePath) === norm)) return prev;
            return [...prev, newTab];
          });
          return newTab;
        }
      }

      return (
        resolved?.tab ||
        (activeTab && (activeTab.tabType === 'code' || !activeTab.tabType) ? activeTab : null)
      );
    },
    [
      resolveTabForPartOrNode,
      workspaceIndex,
      compositeVehicleParts,
      tabs,
      readPartFileContent,
      activeTab
    ]
  );

  const handleCommitTorquePoint = useCallback(
    async (partName, secName, tableKey, idx, rpm, torque) => {
      const refParts =
        activeWorkspace === 'mechanical'
          ? compositeVehicleParts || activeViewportParts
          : activeViewportParts;
      const partEntries = Object.entries(refParts || {}).filter(
        ([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object'
      );
      const targetPartKey = partName || partEntries[0]?.[0] || 'main';
      const targetTab = await resolveOrOpenTabForPart(targetPartKey);
      if (!targetTab) return;

      const res = updateTorqueTablePointLossless(
        targetTab.content || '',
        targetPartKey,
        secName || 'mainEngine',
        tableKey || 'torque',
        idx,
        rpm,
        torque
      );
      if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, res.updatedText, 'dyno-curve-drag');
        if (targetTab.id === activeTab?.id) {
          runValidation(res.updatedText, targetTab.id);
        }
      }
    },
    [
      activeWorkspace,
      compositeVehicleParts,
      activeViewportParts,
      resolveOrOpenTabForPart,
      applyEditToTab,
      activeTab,
      runValidation
    ]
  );

  const handleScaleTorqueLayer = useCallback(
    async (partName, secName, tableKey, scale) => {
      const refParts =
        activeWorkspace === 'mechanical'
          ? compositeVehicleParts || activeViewportParts
          : activeViewportParts;
      const partEntries = Object.entries(refParts || {}).filter(
        ([k, p]) => k !== '__meta' && k !== '__mergedDicts' && p && typeof p === 'object'
      );
      let targetPartKey = partName || partEntries[0]?.[0] || 'main';
      for (const [k, partObj] of partEntries) {
        if (partObj?.[secName || 'mainEngine']?.[tableKey]) {
          targetPartKey = k;
          break;
        }
      }
      const targetTab = await resolveOrOpenTabForPart(targetPartKey);
      if (!targetTab) return;

      const res = scaleTorqueTableLossless(
        targetTab.content || '',
        targetPartKey,
        secName || 'mainEngine',
        tableKey || 'torque',
        scale
      );
      if (res && !res.error && res.updatedText && res.updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, res.updatedText, 'dyno-layer-scale');
        if (targetTab.id === activeTab?.id) {
          runValidation(res.updatedText, targetTab.id);
        }
      }
    },
    [
      activeWorkspace,
      compositeVehicleParts,
      activeViewportParts,
      resolveOrOpenTabForPart,
      applyEditToTab,
      activeTab,
      runValidation
    ]
  );

  const handleCommitMechanicalSectionProp = useCallback(
    async (partName, sectionName, propKey, newValue) => {
      if (!partName || !sectionName || !propKey) return false;
      const targetTab = await resolveOrOpenTabForPart(partName);
      if (!targetTab) return false;
      const res = updateSectionPropertyLossless(
        targetTab.content || '',
        partName,
        sectionName,
        propKey,
        newValue
      );
      if (res && res.modified && res.updatedText !== targetTab.content) {
        applyEditToTab(targetTab.id, res.updatedText, `mech-${sectionName}-${propKey}`);
        if (targetTab.id === activeTab?.id) {
          runValidation(res.updatedText, targetTab.id);
        }
        return true;
      }
      return false;
    },
    [resolveOrOpenTabForPart, applyEditToTab, activeTab, runValidation]
  );

  // Dedicated Mechanical Workspace Assembly & Overview (with loose-mod fallback when no "main" root exists, e.g. props like piano)
  const mechTree = useMemo(() => {
    if (!mechRootPart || !workspaceIndex.partsMap?.[mechRootPart]) return null;
    const mergedParts =
      Object.keys(mechSlotOverrides).length > 0
        ? { ...mechConfigParts, ...mechSlotOverrides }
        : mechConfigParts;
    return resolveAssemblyTree(
      mechRootPart,
      workspaceIndex.partsMap,
      workspaceIndex.slotTypeMap,
      mergedParts
    );
  }, [mechRootPart, workspaceIndex, mechConfigParts, mechSlotOverrides]);

  useEffect(() => {
    if (!mountedWorkspaces.has('mechanical') && !mountedWorkspaces.has('systems')) return;
    const looseList =
      !mechTree && workspaceIndex?.partsMap
        ? Object.values(workspaceIndex.partsMap)
            .filter((p) => p && p.partName && !p.isCommonPart)
            .map((p) => ({ partName: p.partName, filePath: p.filePath }))
        : null;

    if (!mechTree && (!looseList || looseList.length === 0)) {
      setMechCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const activeParts = mechTree ? getActiveAssembledParts(mechTree, {}) : looseList;
        const composite = await buildCompiledVehicleComposite({
          activeParts,
          readFileFn: readPartFileContent,
          rootPartName: mechRootPart,
          slotSelections:
            Object.keys(mechSlotOverrides).length > 0
              ? { ...mechConfigParts, ...mechSlotOverrides }
              : mechConfigParts,
          configVars: mechConfigVars || {},
          workspaceIndex
        });
        if (alive) setMechCompositeParts(composite);
      } catch (err) {
        console.warn('[MechanicalWorkspace] Error building independent mechanical parts:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    mountedWorkspaces,
    mechTree,
    workspaceIndex.partsMap,
    readPartFileContent,
    mechConfigVars,
    tabs
  ]);

  // Systems Workspace independent .pc / Root Part assembled composite builder
  useEffect(() => {
    if (!mountedWorkspaces.has('systems') || sysPartScope === 'all') {
      if (sysPartScope === 'all') setSysAssembledCompositeParts(null);
      return;
    }
    const looseList =
      !sysTree && workspaceIndex?.partsMap
        ? Object.values(workspaceIndex.partsMap)
            .filter((p) => p && p.partName && !p.isCommonPart)
            .map((p) => ({ partName: p.partName, filePath: p.filePath }))
        : null;

    if (!sysTree && (!looseList || looseList.length === 0)) {
      setSysAssembledCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const activeParts = sysTree ? getActiveAssembledParts(sysTree, {}) : looseList;
        const composite = await buildCompiledVehicleComposite({
          activeParts,
          readFileFn: readPartFileContent,
          rootPartName: sysRootPart,
          slotSelections: sysConfigParts || {},
          configVars: sysConfigVars || {},
          workspaceIndex
        });
        if (alive) setSysAssembledCompositeParts(composite);
      } catch (err) {
        console.warn('[SystemsWorkspace] Error building assembled systems parts:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    mountedWorkspaces,
    sysPartScope,
    sysTree,
    workspaceIndex.partsMap,
    readPartFileContent,
    sysConfigVars,
    tabs
  ]);

  // Auto-load project .dae meshes when entering Systems workspace or switching to Assembly viewport
  useEffect(() => {
    if (!mountedWorkspaces.has('systems') && viewportSource !== 'assembly') return;
    if (!discoveredDaeFiles || discoveredDaeFiles.length === 0) return;
    const hasLoadedDae = Array.isArray(visualMeshDaeText)
      ? visualMeshDaeText.length > 0
      : Boolean(visualMeshDaeText);
    if (discoveredDaeFiles.length > 1) {
      if (!hasLoadedDae || !visualMeshName || !visualMeshName.startsWith('All Project Models')) {
        handleSelectAllDiscoveredDae();
      }
    } else if (!hasLoadedDae) {
      handleSelectDiscoveredDae(discoveredDaeFiles[0].path);
    }
  }, [activeWorkspace, viewportSource, visualMeshDaeText, visualMeshName, discoveredDaeFiles]);

  // Systems Workspace 'All Workspace Parts (+Upfits)' composite builder
  useEffect(() => {
    if (!mountedWorkspaces.has('systems')) return;
    if (sysPartScope !== 'all' || !workspaceIndex?.partsMap) {
      setSysAllCompositeParts(null);
      return;
    }
    const allList = Object.values(workspaceIndex.partsMap)
      .filter((p) => p && p.partName)
      .map((p) => ({ partName: p.partName, filePath: p.filePath }));
    if (allList.length === 0) {
      setSysAllCompositeParts(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const composite = await buildCompositeVehicleData(
          allList,
          readPartFileContent,
          activeConfigVars || {}
        );
        if (alive) setSysAllCompositeParts(composite);
      } catch (err) {
        console.warn('[SystemsWorkspace] Error building all-parts composite:', err);
      }
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    mountedWorkspaces,
    sysPartScope,
    workspaceIndex.partsMap,
    readPartFileContent,
    activeConfigVars,
    tabs
  ]);

  const mechVariantSlots = useMemo(() => {
    if (!mechTree || !workspaceIndex?.slotTypeMap) return [];
    const mechSlotRe =
      /(engine|transmission|gearbox|transfer|diff|intake|turbo|supercharger|exhaust|suspension|coilover|spring|shock|swaybar|brake|steering|axle|radiator|fueltank)/i;
    const list = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || !Array.isArray(node.slots)) return;
      for (const s of node.slots) {
        if (!s?.slotName || seen.has(s.slotName)) continue;
        const allow = Array.isArray(s.allowTypes) ? s.allowTypes : [s.slotName];
        if (mechSlotRe.test(s.slotName) || allow.some((t) => mechSlotRe.test(t))) {
          const opts = new Set();
          for (const t of allow) {
            for (const p of workspaceIndex.slotTypeMap[t] || []) {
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

  const openTabsMergedForMech = useMemo(
    () => ({
      ...(openTabsBackgroundParts || {}),
      ...(activeViewportParts || {})
    }),
    [openTabsBackgroundParts, activeViewportParts]
  );
  const hasOpenTabsForMech =
    Object.keys(openTabsMergedForMech).filter((k) => k !== '__meta').length > 0;

  const mechWorkspaceTargetParts = useMemo(() => {
    if (
      mechCompositeParts &&
      Object.keys(mechCompositeParts).filter((k) => k !== '__meta').length > 0
    ) {
      return mechCompositeParts;
    }
    if (hasOpenTabsForMech) return openTabsMergedForMech;
    return activeViewportParts || {};
  }, [mechCompositeParts, hasOpenTabsForMech, openTabsMergedForMech, activeViewportParts]);

  const mechWorkspaceActivePartKey = useMemo(
    () => Object.keys(mechWorkspaceTargetParts || {}).filter((k) => k !== '__meta')[0] || 'main',
    [mechWorkspaceTargetParts]
  );

  const mechWorkspaceOverview = useMemo(
    () => extractMechanicalOverview(mechWorkspaceTargetParts || {}, mechWorkspaceActivePartKey),
    [mechWorkspaceTargetParts, mechWorkspaceActivePartKey]
  );

  const handleMechSelectSlotVariant = useCallback((slotName, partName) => {
    if (!slotName) return;
    setMechSlotOverrides((prev) => ({ ...prev, [slotName]: partName }));
  }, []);

  const handleMechCreatePart = useCallback(
    async (cfg) => {
      try {
        const created = generateSingleMechanicalPart(cfg);
        await handleCreateWorkspaceFile(created.fileName, created.content);
        if (created.slotType) {
          setMechSlotOverrides((prev) => ({ ...prev, [created.slotType]: created.partName }));
        }
        const baseDir = workspacePath;
        const expectedPath = baseDir ? `${baseDir}\\${created.fileName}` : created.fileName;
        setMechCodeFilePath(expectedPath);
        setMechCodeRevealTarget({
          filePath: expectedPath,
          lineNumber: 1,
          searchToken: created.partName,
          seq: Date.now()
        });
        return true;
      } catch (err) {
        console.warn('[MechanicalWorkspace] Failed to create part:', err);
        return false;
      }
    },
    [handleCreateWorkspaceFile, workspacePath]
  );

  // Dedicated Systems Workspace (Triggers, Lights/Cones, GlowMaps, Props, Cameras & Openables)
  const {
    sysSelectedItem,
    setSysSelectedItem,
    sysToolMode,
    setSysToolMode,
    sysGizmoMode,
    setSysGizmoMode,
    sysLayerVis,
    setSysLayerVis,
    sysMeshRenderMode,
    setSysMeshRenderMode,
    sysLightSwitches,
    setSysLightSwitches,
    sysPendingPlacement,
    setSysPendingPlacement,
    sysOpenablesProgress,
    setSysOpenablesProgress,
    sysOpenablesAnimRef,
    sysPropSim,
    setSysPropSim,
    sysSuspensionSim,
    setSysSuspensionSim,
    sysHiddenParts,
    setSysHiddenParts,
    sysSoloPart,
    setSysSoloPart,
    sysFocusTrigger,
    sysCodeFilePath,
    setSysCodeFilePath,
    sysCodeRevealTarget,
    setSysCodeRevealTarget,
    effectiveSysLightSwitches,
    systemsTargetParts,
    systemsOverview,
    sysVisiblePartsSet,
    activeSysSelectedItem,
    handleToggleSysPartVisible,
    handleShowOnlySysSystemParts,
    handleSysSelectItem,
    handleSysFocus3D,
    handleSysJumpToCode,
    animateSysOpenables,
    handleSysToggleOpenable,
    handleSysUpdateItemTransform,
    handleSysPlaceNewItem,
    handleSysCreateFromForm,
    handleSysInsertGlowMap,
    handleSysInsertMirror,
    handleSysDeleteItem
  } = useSystemsWorkspace({
    activeWorkspace,
    sysPartScope,
    sysAllCompositeParts,
    sysAssembledCompositeParts,
    mechWorkspaceTargetParts,
    workspaceIndex,
    simStatus,
    setWorkspacePrefs,
    resolveOrOpenTabForPart,
    applyEditToTab
  });

  const {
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
  } = useMechanicalWorkspace({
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
  });

  // Compute element counts for status bar dynamically matching active workspace target parts
  const statusBarParts =
    activeWorkspace === 'mechanical' ? mechWorkspaceTargetParts : activeViewportParts;
  let partCount = 0;
  let nodeCount = 0;
  let beamCount = 0;
  let triangleCount = 0;
  let quadCount = 0;
  if (statusBarParts) {
    const partKeys = Object.keys(statusBarParts).filter(
      (k) => k !== '__meta' && k !== '__mergedDicts'
    );
    partCount = partKeys.length;
    for (const pKey of partKeys) {
      const p = statusBarParts[pKey];
      if (!p || typeof p !== 'object') continue;
      if (p.nodes) nodeCount += Object.keys(p.nodes).filter((k) => k !== '__meta').length;
      if (p.beams) beamCount += Object.keys(p.beams).filter((k) => k !== '__meta').length;
      if (p.triangles)
        triangleCount += Object.keys(p.triangles).filter((k) => k !== '__meta').length;
      if (p.quads) quadCount += Object.keys(p.quads).filter((k) => k !== '__meta').length;
    }
  }

  const handleUpdateMechanicalBeam = useCallback(
    async (item, updates) => {
      if (!item?.id1 || !item?.id2) return false;
      const targetPart = item.partName || mechWorkspaceActivePartKey;
      const matchingTab = await resolveOrOpenTabForPart(targetPart, item.filePath);
      if (matchingTab) {
        const res = updateBeamPropertiesLossless(
          matchingTab.content || '',
          targetPart,
          item.id1,
          item.id2,
          updates,
          symmetryEnabled
        );
        if (!res.error && res.updatedText && res.updatedText !== matchingTab.content) {
          applyEditToTab(matchingTab.id, res.updatedText, `mech-beam-${item.id1}-${item.id2}`);
          if (matchingTab.id === activeTab?.id) {
            runValidation(res.updatedText, matchingTab.id);
          }
          return true;
        }
      }
      return false;
    },
    [
      mechWorkspaceActivePartKey,
      resolveOrOpenTabForPart,
      applyEditToTab,
      symmetryEnabled,
      activeTab,
      runValidation
    ]
  );

  const renderViewportContent = () => {
    return (
      <JBeamViewport
        jbeamParts={
          activeWorkspace === 'mechanical' ? mechWorkspaceTargetParts : activeViewportParts
        }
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
        onToggleSymmetry={() => setSymmetryEnabled((prev) => !prev)}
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
        cursorNodeContext={cursorNodeContext}
        commentSections={commentSections}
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
        highlightedSubmesh={effectiveHighlightedSubmesh}
        focusedSubtreeMeshes={focusedSubtreeMeshes}
        onHighlightSubmesh={handleHighlightSubmesh}
        onUpdateSubmeshNames={handleUpdateSubmeshNames}
        onUpdateSubmeshDetails={setVisualMeshSubmeshDetails}
        spawnedMeshNames={spawnedMeshNames}
        isMeshesTabActive={activeTab?.tabType === 'meshes'}
        isMechanicalTabActive={activeWorkspace === 'mechanical'}
        activeWorkspace={activeWorkspace}
        focusCameraTrigger={focusCameraTrigger}
        onOpenMechanicalWorkspace={() => handleSelectWorkspace('mechanical')}
        meshOpacity={meshOpacity}
        onMeshOpacityChange={setMeshOpacity}
        meshWireframe={meshWireframe}
        onMeshWireframeChange={setMeshWireframe}
        isolateMatchingMesh={isolateMatchingMesh}
        onToggleIsolateMesh={() => setIsolateMatchingMesh((prev) => !prev)}
        viewportSource={viewportSource}
        readOnly={
          activeWorkspace !== 'jbeam' ||
          viewportSource === 'assembly' ||
          activeTab?.tabType === 'meshes'
        }
        hasAssembly={Boolean(
          compositeVehicleParts && Object.keys(compositeVehicleParts).length > 0
        )}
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
        initialCameraState={cameraStateRef.current}
        onCameraStateChange={(cam) => {
          cameraStateRef.current = cam;
        }}
      />
    );
  };

  const { handleReattachViewport, handleToggleDetachViewport } = useViewportSync({
    isViewportDetached,
    setIsViewportDetached,
    detachedWindow,
    setDetachedWindow,
    syncState: {
      activeWorkspace,
      parts:
        activeWorkspace === 'mechanical'
          ? mechWorkspaceTargetParts
          : activeWorkspace === 'systems'
            ? systemsTargetParts
            : activeViewportParts,
      compositeVehicleParts,
      activeTabTitle:
        activeTab?.title ||
        (workspacePath ? workspacePath.split(/[\\/]/).filter(Boolean).pop() : 'untitled.jbeam'),
      selectedNodeId,
      selectedBeamInfo,
      selectedSurfaceInfo,
      symmetryEnabled,
      activeTool,
      gridSnap,
      initialCameraState: cameraStateRef.current,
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
      highlightedSubmesh: effectiveHighlightedSubmesh,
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
      selectedMechanismInfo,
      mechanicalState:
        activeWorkspace === 'mechanical'
          ? {
              overview: mechWorkspaceOverview,
              selectedCategory: mechSelectedCategory,
              selectedItem: mechSelectedItemData,
              kinematicsPreview: mechanicalKinematicsPreview,
              focusTrigger: mechFocusTrigger,
              suggestedLayer:
                workspacePrefs.mechanical.centerView === 'suspension'
                  ? 'suspension'
                  : workspacePrefs.mechanical.centerView === 'powertrain'
                    ? 'all'
                    : null,
              pickMode: {
                active: mechPickMode,
                label: 'Click 2 nodes in 3D to anchor hydro / shock / mount'
              },
              pickedNodeIds: mechPickedNodes
            }
          : null,
      systemsState:
        activeWorkspace === 'systems'
          ? {
              overview: systemsOverview,
              selectedItem: activeSysSelectedItem,
              toolMode: sysToolMode,
              gizmoMode: sysGizmoMode,
              layerVis: sysLayerVis,
              meshRenderMode: sysMeshRenderMode,
              lightSwitches: effectiveSysLightSwitches,
              openablesProgress: sysOpenablesProgress,
              propSim: sysPropSim,
              suspensionSim: sysSuspensionSim,
              pendingPlacement: sysPendingPlacement,
              visiblePartsArray: sysVisiblePartsSet ? Array.from(sysVisiblePartsSet) : null,
              soloSelectedPart: Boolean(sysSoloPart),
              focusTrigger: sysFocusTrigger,
              activeConfigPaints: sysConfigPaints,
              configurations: workspaceIndex.configurations || [],
              activeConfigFile: sysResolvedConfigFile
            }
          : null,
      partsLibraryState:
        activeWorkspace === 'parts_library' && partsLibrarySyncState
          ? {
              ...partsLibrarySyncState,
              activeVehicleRef: partsLibraryVehicleRef
            }
          : null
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
      setGridSnap,
      setCameraState: (cam) => {
        cameraStateRef.current = cam;
      },
      handleUndo,
      handleRedo,
      handleSaveActiveFile: handleSave,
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
      handleUpdateAppSettings,
      handleMechNodeClicked: (nid) => {
        if (mechPickMode) {
          setMechPickedNodes((prev) => (prev.length >= 2 ? [prev[1], nid] : [...prev, nid]));
        }
      },
      handleMechClearSelection: () => {
        if (!mechPickMode) setMechFocusTrigger(null);
      },
      handleSysSelectItem,
      setSysToolMode,
      setSysGizmoMode,
      handleSysToggleLayerVis: (k) =>
        setSysLayerVis((prev) => ({ ...prev, [k]: !prev[k] })),
      setSysMeshRenderMode,
      handleSysToggleLightSwitch: (k) =>
        setSysLightSwitches((prev) => ({ ...prev, [k]: !prev[k] })),
      handleSysToggleOpenable,
      handleSysToggleSoloPart: () => {
        if (sysSoloPart) setSysSoloPart(null);
        else if (activeSysSelectedItem?.partName) setSysSoloPart(activeSysSelectedItem.partName);
      },
      handleSysUpdateItemTransform,
      handleSysPlaceNewItem,
      handleSysCreateFromForm,
    handleSysInsertGlowMap,
    handleSysInsertMirror,
      handleSysClearPendingPlacement: () => setSysPendingPlacement(null),
      handleSysDeleteItem,
      handleSysSelectConfigFile: (cfgFile) => {
        setSysConfigFile(cfgFile);
        setSysSoloPart(null);
        setSysHiddenParts(new Set());
      },
      handlePartsLibraryTransform: (transform) => {
        if (transform) setPartsLibraryRemoteTransform({ ...transform });
      }
    }
  });

  // Render Helpers for Modular Layout Panels (Docked & Detached Support)
  const buildEditorOptions = useCallback(
    (isCenter) => ({
      automaticLayout: true,
      fontFamily: "'IBM Plex Mono', 'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: isCenter
        ? appSettings.editorFontSize || 13
        : Math.max(11, (appSettings.editorFontSize || 13) - 1),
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
    }),
    [appSettings]
  );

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
      <div
        className={isCenter ? 'main-code-editor' : 'sidebar-code-editor'}
        style={{ position: 'relative' }}
      >
        <PaneLoadingOverlay
          isLoading={isOpeningFile || (Boolean(activeTab) && !isMonacoMounted)}
          title={isOpeningFile ? `Loading ${openingFileName || 'file'}...` : 'Initializing code editor...'}
          detail="Parsing JBeam syntax & AST"
        />
        {activeTab &&
          stickyNodeContext?.inNodesSection &&
          (() => {
            const stickyItems = [];
            if (
              stickyNodeContext.activeGroup &&
              stickyNodeContext.activeGroupLine &&
              scrollTopInfo.line > stickyNodeContext.activeGroupLine
            ) {
              stickyItems.push({
                kind: 'group',
                line: stickyNodeContext.activeGroupLine,
                indent: stickyNodeContext.activeGroupIndent,
                text: stickyNodeContext.activeGroupText || `{"group":"${stickyNodeContext.activeGroup}"}`
              });
            }
            if (
              stickyNodeContext.activeComment &&
              stickyNodeContext.activeCommentLine &&
              scrollTopInfo.line > stickyNodeContext.activeCommentLine
            ) {
              stickyItems.push({
                kind: 'comment',
                line: stickyNodeContext.activeCommentLine,
                indent: stickyNodeContext.activeCommentIndent,
                text: `// ${stickyNodeContext.activeComment}`
              });
            }
            if (stickyItems.length === 0) return null;
            stickyItems.sort((a, b) => a.line - b.line);
            const gutterPadRight = Math.max(
              8,
              scrollTopInfo.contentLeft -
                scrollTopInfo.lineNumbersLeft -
                scrollTopInfo.lineNumbersWidth
            );
            return (
              <div
                className="monaco-sticky-overlay"
                style={{
                  top: `${scrollTopInfo.stickyHeight}px`,
                  width: `${scrollTopInfo.contentLeft + scrollTopInfo.contentWidth}px`,
                  fontSize: `${scrollTopInfo.fontSize}px`,
                  lineHeight: `${scrollTopInfo.lineHeight}px`
                }}
              >
                {stickyItems.map((item) => (
                  <div
                    key={`${item.kind}-${item.line}`}
                    className="monaco-sticky-comment-line"
                    style={{ height: `${scrollTopInfo.lineHeight}px` }}
                    onClick={() => {
                      if (editorRef.current) {
                        editorRef.current.revealLineInCenter(item.line);
                        editorRef.current.setPosition({ lineNumber: item.line, column: 1 });
                        editorRef.current.focus();
                      }
                    }}
                    title={`Jump to ${item.text} (Line ${item.line})`}
                  >
                    <span
                      className="monaco-sticky-comment-gutter"
                      style={{
                        width: `${scrollTopInfo.contentLeft}px`,
                        paddingRight: `${gutterPadRight}px`
                      }}
                    >
                      {item.line}
                    </span>
                    <span
                      className={
                        item.kind === 'group'
                          ? 'monaco-sticky-group-text'
                          : 'monaco-sticky-comment-text'
                      }
                    >
                      {item.indent}
                      {item.text}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}
        {activeTab ? (
          <Editor
            height="100%"
            path={activeTab.filePath || activeTab.id}
            language={JBEAM_LANGUAGE_ID}
            theme="jbeam-dark"
            value={activeTab.content}
            beforeMount={handleEditorWillMount}
            onMount={(editor, monacoInstance) => {
              setIsMonacoMounted(true);
              handleEditorDidMount(editor, monacoInstance);
            }}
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
                Select a file from the Project Explorer, open a mod directory, or create a new JBeam
                file.
              </p>
              <div className="empty-state-actions">
                <Button
                  variant="primary"
                  size="lg"
                  icon={<FilePlusIcon size={14} />}
                  onClick={handleNewFile}
                  title="Create a new untitled JBeam file"
                >
                  New JBeam File
                </Button>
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

  const handleRenameWorkspaceItem = useCallback(
    async (oldPath, newName) => {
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
      setTabs((prev) =>
        prev.map((t) => {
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
        })
      );
      await handleRefreshWorkspace();
      return true;
    },
    [handleRefreshWorkspace]
  );

  const handleDeleteWorkspaceItem = useCallback(
    async (targetPath, itemName, isDirectory = false) => {
      if (!targetPath) return false;
      if (!window.jbeamAPI?.deleteFile) {
        alert('Delete is only supported in the desktop app.');
        return false;
      }
      const confirmed = window.confirm(
        `Move "${itemName}"${isDirectory ? ' (and all contents)' : ''} to Recycle Bin?`
      );
      if (!confirmed) return false;
      const res = await window.jbeamAPI.deleteFile(targetPath);
      if (!res?.success) {
        alert(res?.error || 'Failed to delete item.');
        return false;
      }
      const normTarget = String(res.deletedPath || targetPath)
        .replace(/\\/g, '/')
        .toLowerCase();
      setTabs((prev) => {
        const remaining = prev.filter((t) => {
          if (!t.filePath) return true;
          const normTab = String(t.filePath).replace(/\\/g, '/').toLowerCase();
          return normTab !== normTarget && !normTab.startsWith(normTarget + '/');
        });
        if (remaining.length !== prev.length && !remaining.some((t) => t.id === activeTabId)) {
          setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : null);
        }
        return remaining;
      });
      await handleRefreshWorkspace();
      return true;
    },
    [handleRefreshWorkspace, activeTabId]
  );

  const handlePasteWorkspaceItem = useCallback(
    async (clipboardItem, targetDir) => {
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
        setTabs((prev) =>
          prev.map((t) => {
            if (!t.filePath) return t;
            const normTab = String(t.filePath).replace(/\\/g, '/');
            if (normTab.toLowerCase() === normOld) {
              return { ...t, filePath: res.destPath };
            }
            if (normTab.toLowerCase().startsWith(normOld + '/')) {
              return { ...t, filePath: `${res.destPath}${normTab.slice(normOld.length)}` };
            }
            return t;
          })
        );
        await handleRefreshWorkspace();
        return true;
      }
      return false;
    },
    [workspacePath, handleRefreshWorkspace]
  );

  const renderProjectFiles = () => (
    <ProjectExplorer
      workspacePath={workspacePath}
      files={workspaceFiles}
      activeFilePath={activeTab?.filePath}
      openFilePaths={tabs.map((t) => t.filePath).filter(Boolean)}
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
      highlightedSubmesh={effectiveHighlightedSubmesh}
      onHoverSubmesh={setHoveredSubmesh}
      onCreateJBeamForMesh={async ({ fileName, content, targetMesh, targetMeshes }) => {
        await handleCreateWorkspaceFile(fileName, content);
        const meshesToAdd =
          targetMeshes && targetMeshes.length > 0 ? targetMeshes : targetMesh ? [targetMesh] : [];
        if (meshesToAdd.length > 0) {
          setSpawnedMeshNames((prev) => new Set([...prev, ...meshesToAdd]));
        }
      }}
    />
  );

  const renderInspector = () => (
    <ElementInspector
      readOnly={
        viewportSource === 'assembly' || (!isViewportDetached && activeTab?.tabType === 'meshes')
      }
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
      onDeleteSelected={handleDeleteSelected}
      onJumpToCode={handleJumpToCode}
      liveCoords={liveCoords}
      symmetryEnabled={symmetryEnabled}
      onToggleSymmetry={() => setSymmetryEnabled((prev) => !prev)}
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
      onToggleIsolateMesh={() => setIsolateMatchingMesh((prev) => !prev)}
      batchRenamePattern={batchRenamePattern}
      batchRenameIndex={batchRenameIndex}
      onUpdateBatchRenamePattern={setBatchRenamePattern}
      onUpdateBatchRenameIndex={setBatchRenameIndex}
      onResetBatchRenameIndex={() => setBatchRenameIndex(1)}
      batchRenameActive={activeTool === 'batchRename'}
      onToggleBatchRename={() =>
        setActiveTool((prev) => (prev === 'batchRename' ? 'select' : 'batchRename'))
      }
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
      onToggleHoverFocusDimming={() => setHoverFocusDimming((prev) => !prev)}
    />
  );

  const a11yClasses = [
    'app-container',
    appSettings.highContrastUi ? 'a11y-high-contrast' : '',
    appSettings.reducedMotion ? 'a11y-reduced-motion' : '',
    appSettings.alwaysShowFocusRings ? 'a11y-focus-rings' : '',
    appSettings.largeHitTargets ? 'a11y-large-targets' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={a11yClasses}
      style={
        appSettings.uiScale && appSettings.uiScale !== 1 ? { zoom: appSettings.uiScale } : undefined
      }
    >
      {/* Top Application Header Bar */}
      <Toolbar
        leftSidebarOpen={leftSidebarOpen}
        onToggleLeftSidebar={() => setLeftSidebarOpen((prev) => !prev)}
        bottomPanelOpen={bottomPanelOpen}
        onToggleBottomPanel={() => setBottomPanelOpen((prev) => !prev)}
        problemCount={validationResult.problems.length}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => setRightSidebarOpen((prev) => !prev)}
        activeTabTitle={
          activeWorkspace === 'assembly'
            ? activeAssemblyTab?.configFileName || activeAssemblyTab?.title || 'Assembly'
            : activeWorkspace === 'mechanical'
              ? 'Mechanical Studio'
              : activeWorkspace === 'systems'
                ? 'Systems & Lighting Studio'
                : activeWorkspace === 'parts_library'
                  ? 'Parts Library'
                  : activeTab?.title || ''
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
        onOpenPartsLibrary={() => {
          const opts = {
            workspacePath: workspacePath || '',
            beamngFolder: appSettings?.beamngGamePath || '',
            viewportBg: appSettings?.viewportBg || 'editorGray'
          };
          if (window.jbeamAPI?.openPartsLibrary) {
            window.jbeamAPI.openPartsLibrary(opts);
          } else {
            const sp = new URLSearchParams({ view: 'parts_library', ...opts });
            window.open(`./?${sp.toString()}`, '_blank', 'width=1280,height=820');
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReloadVehicleInSim={handleReloadActiveVehicle}
        onToggleSimConnection={toggleSimConnection}
        simStatus={simStatus}
        viewportSource={viewportSource}
        readOnly={
          viewportSource === 'assembly' || activeTab?.tabType === 'meshes'
        }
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
        onOpenFeedback={() => {
          setFeedbackInitialIncident(null);
          setIsFeedbackOpen(true);
        }}
        onOpenPrivacyPolicy={() => setIsPrivacyPolicyOpen(true)}
        onOpenLegalDoc={(docId) => setActiveLegalDoc(docId)}
        onOpenAbout={() => setIsAboutOpen(true)}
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
              alert(
                `You are up to date! JBeam.editor v${res.currentVersion} is the latest version.`
              );
            } else {
              alert(`Update check failed: ${res.error || 'Could not connect to GitHub'}`);
            }
          }
        }}
      />

      {/* BeamNG-Themed In-App Update Notification Banner */}
      <UpdateBanner updateInfo={updateInfo} onDismiss={() => setUpdateInfo(null)} />

      {/* Crash / Unexpected Shutdown Recovery Banner */}
      <CrashRecoveryBanner
        incident={recoveryIncident}
        onOpenFeedback={(inc) => {
          setFeedbackInitialIncident(inc);
          setIsFeedbackOpen(true);
        }}
        onDismiss={(incId) => {
          setRecoveryIncident(null);
          window.jbeamAPI?.diagnostics?.dismissRecoveryIncident?.(incId).catch(() => {});
        }}
      />

      {/* Main Workspace */}
      <div
        className={`workspace-main ${isResizing ? 'is-resizing' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          if (e.dataTransfer?.files?.length > 0) {
            for (const file of e.dataTransfer.files) {
              if (
                file.name.endsWith('.jbeam') ||
                file.name.endsWith('.json') ||
                file.name.endsWith('.pc')
              ) {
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
            width: leftSidebarOpen ? `${leftSidebarWidth}px` : undefined
          }}
        >
          {/* Full Expanded Sidebar Content */}
          <div
            ref={leftExpandedPaneRef}
            className="sidebar-pane-expanded"
            style={{ width: `${leftSidebarWidth}px`, position: 'relative' }}
            {...getSidebarPaneA11yProps(leftSidebarOpen)}
          >
            <PaneLoadingOverlay
              isLoading={isScanningWorkspace}
              title="Scanning vehicle project..."
              detail="Indexing .jbeam parts and .pc configurations"
            />
            <div className="sidebar-tabs-bar">
              <div className="sidebar-tabs" role="tablist" aria-label="Primary Sidebar Views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === 'files'}
                  onClick={() => handleSwitchLeftTab('files')}
                  className={`sidebar-tab-btn ${leftTab === 'files' ? 'active' : ''}`}
                  title="Project File Explorer"
                >
                  <FolderIcon size={17} />
                  <span>Files</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === 'meshes'}
                  onClick={() => handleSwitchLeftTab('meshes')}
                  className={`sidebar-tab-btn ${leftTab === 'meshes' ? 'active' : ''}`}
                  title="3D Models & DAE Submeshes"
                >
                  <CubeIcon size={17} />
                  <span>Meshes</span>
                </button>
              </div>
              <button
                ref={leftCollapseBtnRef}
                type="button"
                onClick={() => setLeftSidebarOpen(false)}
                className="sidebar-toggle-close-btn"
                title="Collapse Left Sidebar (Ctrl+B)"
                aria-label="Collapse Left Sidebar"
              >
                <ChevronLeftIcon size={15} />
              </button>
            </div>

            <div className="sidebar-content left-sidebar-content">
              <div
                className="sidebar-tab-pane"
                style={{
                  display: leftTab === 'files' ? 'flex' : 'none'
                }}
              >
                {renderProjectFiles()}
              </div>
              {mountedLeftTabs.has('meshes') && (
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
            ref={leftCollapsedStripRef}
            className="collapsed-sidebar-strip left-collapsed-strip"
            title="Primary Sidebar"
            {...getSidebarStripA11yProps(leftSidebarOpen)}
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
            </div>

            <button
              ref={leftExpandBtnRef}
              type="button"
              className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
              onClick={() => setLeftSidebarOpen(true)}
              title="Expand Primary Sidebar (Ctrl+B)"
              aria-label="Expand Primary Sidebar"
            >
              <span className="collapsed-grip-pill" aria-hidden="true" />
            </button>
          </div>
        </aside>

        {/* Resizer Handle between Left Sidebar and Center (JBeam Workspace) */}
        {activeWorkspace === 'jbeam' && (
          <div
            className={`resizer-col left-resizer ${leftSidebarOpen ? 'is-open' : 'is-collapsed'}`}
            onPointerDown={
              leftSidebarOpen ? (e) => handleStartResize('left-sidebar', e) : undefined
            }
            title={leftSidebarOpen ? 'Drag to resize left sidebar' : undefined}
          />
        )}

        {/* Assembly Workspace: Left Wide Slot Tree (collapsible + kept alive after first visit) */}
        {mountedWorkspaces.has('assembly') &&
          activeWorkspace === 'assembly' &&
          !assemblyLeftOpen && (
            <div className="sys-collapsed-strip left-collapsed-strip">
              <button
                type="button"
                className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
                onClick={() => setAssemblyLeftOpen(true)}
                title="Expand Slot Tree Sidebar"
                aria-label="Expand Slot Tree Sidebar"
              >
                <span className="collapsed-grip-pill" aria-hidden="true" />
              </button>
            </div>
          )}
        {mountedWorkspaces.has('assembly') && (
          <>
            <div
              className="assembly-ws-left-column"
              style={{
                position: 'relative',
                width: assemblyLeftOpen ? `${workspacePrefs.assembly.leftWidth}px` : '0px',
                opacity: assemblyLeftOpen ? 1 : 0,
                pointerEvents: assemblyLeftOpen ? 'auto' : 'none',
                display: activeWorkspace === 'assembly' ? undefined : 'none'
              }}
            >
              <PaneLoadingOverlay
                isLoading={isScanningWorkspace}
                title="Scanning vehicle slots..."
                detail="Indexing .jbeam parts and .pc configurations"
              />
              <AssemblySlotsPane
                onCollapseSidebar={() => setAssemblyLeftOpen(false)}
                partsMap={workspaceIndex.partsMap}
                activeAssemblyTab={activeAssemblyTab}
                compareAssemblyTab={assemblyTabs.find((t) => t.id === compareAssemblyTabId) || null}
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
                onDuplicateAssemblyTab={handleDuplicateAssemblyTab}
                onPruneDefaultSlots={handlePruneDefaultSlots}
                onRevertAssemblyTab={handleRevertAssemblyTab}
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
        onOpenFeedback={() => {
          setFeedbackInitialIncident(null);
          setIsFeedbackOpen(true);
        }}
        onOpenPrivacyPolicy={() => setIsPrivacyPolicyOpen(true)}
        onOpenLegalDoc={(docId) => setActiveLegalDoc(docId)}
        onOpenAbout={() => setIsAboutOpen(true)}
                onUpdateAssemblyTabMeta={handleUpdateAssemblyTabMeta}
                isAssembling={isAssembling}
                rawPcText={activeAssemblyTab ? serializeAssemblyTabToPc(activeAssemblyTab) : ''}
                onSaveAssemblyTab={handleSaveAssemblyTab}
              />
            </div>
            <div
              className="resizer-col is-open"
              style={{
                display: activeWorkspace === 'assembly' && assemblyLeftOpen ? undefined : 'none'
              }}
              onPointerDown={(e) => handleStartResize('ws-assembly-left', e)}
              title="Drag to resize slot browser"
            />
          </>
        )}

        {/* Mechanical Workspace: Left System Tree (collapsible + kept alive after first visit) */}
        {mountedWorkspaces.has('mechanical') && activeWorkspace === 'mechanical' && !mechLeftOpen && (
          <div className="sys-collapsed-strip left-collapsed-strip">
            <button
              type="button"
              className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
              onClick={() => setMechLeftOpen(true)}
              title="Expand Mechanical Sidebar"
              aria-label="Expand Mechanical Sidebar"
            >
              <span className="collapsed-grip-pill" aria-hidden="true" />
            </button>
          </div>
        )}
        {mountedWorkspaces.has('mechanical') && (
          <>
            <div
              className="mechanical-ws-left-column"
              style={{
                position: 'relative',
                width: mechLeftOpen ? `${workspacePrefs.mechanical.leftWidth}px` : '0px',
                opacity: mechLeftOpen ? 1 : 0,
                pointerEvents: mechLeftOpen ? 'auto' : 'none',
                display: activeWorkspace === 'mechanical' ? undefined : 'none'
              }}
            >
              <MechanicalLeftPane
                onCollapseSidebar={() => setMechLeftOpen(false)}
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
              style={{
                display: activeWorkspace === 'mechanical' && mechLeftOpen ? undefined : 'none'
              }}
              onPointerDown={(e) => handleStartResize('ws-mechanical-left', e)}
              title="Drag to resize mechanical system tree"
            />
          </>
        )}

        {/* Systems Workspace: Left Tree (collapsible + kept alive after first visit) */}
        {mountedWorkspaces.has('systems') && activeWorkspace === 'systems' && !systemsLeftOpen && (
          <div className="sys-collapsed-strip left-collapsed-strip">
            <button
              type="button"
              className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
              onClick={() => setSystemsLeftOpen(true)}
              title="Expand Systems Sidebar"
              aria-label="Expand Systems Sidebar"
            >
              <span className="collapsed-grip-pill" aria-hidden="true" />
            </button>
          </div>
        )}
        {mountedWorkspaces.has('systems') && (
          <>
            <div
              className="mechanical-ws-left-column"
              style={{
                position: 'relative',
                width: systemsLeftOpen ? `${workspacePrefs.systems?.leftWidth || 280}px` : '0px',
                opacity: systemsLeftOpen ? 1 : 0,
                pointerEvents: systemsLeftOpen ? 'auto' : 'none',
                display: activeWorkspace === 'systems' ? undefined : 'none'
              }}
            >
              <SystemsLeftPane
                onCollapseSidebar={() => setSystemsLeftOpen(false)}
                overview={systemsOverview}
                selectedItem={activeSysSelectedItem}
                activeFilter={workspacePrefs.systems?.activeFilter || 'all'}
                onChangeFilter={(filter) =>
                  setWorkspacePrefs((prev) => ({
                    ...prev,
                    systems: { ...prev.systems, activeFilter: filter }
                  }))
                }
                onSelectItem={handleSysSelectItem}
                onFocus3D={handleSysFocus3D}
                onJumpToCode={handleSysJumpToCode}
                onCreateSystemItem={handleSysCreateFromForm}
                onInsertGlowMap={handleSysInsertGlowMap}
                onInsertMirror={handleSysInsertMirror}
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
              style={{
                display: activeWorkspace === 'systems' && systemsLeftOpen ? undefined : 'none'
              }}
              onPointerDown={(e) => handleStartResize('ws-systems-left', e)}
              title="Drag to resize systems panel"
            />
          </>
        )}

        {/* Center Main Workspace */}
        <div className="center-workspace">
          <div
            className="workspace-surface"
            style={{
              flex: 1,
              height: '100%',
              minHeight: 0,
              minWidth: 0,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {(() => {
                  const is3DOnlyTab = Boolean(
                    activeTab &&
                    (activeTab.tabType === 'assembly' || activeTab.tabType === 'meshes')
                  );
                  const isNonGeometryTab = Boolean(
                    activeTab &&
                    !is3DOnlyTab &&
                    !(activeTab.filePath || activeTab.title || '').toLowerCase().endsWith('.jbeam')
                  );
                  const effectiveLayoutMode = is3DOnlyTab
                    ? 'viewport'
                    : isNonGeometryTab
                      ? 'code'
                      : layoutMode;
                  const mechCompanionTab = 'split';
                  const showCodePane =
                    activeWorkspace === 'jbeam' &&
                    (isViewportDetached || effectiveLayoutMode !== 'viewport');
                  const showViewportPane =
                    activeWorkspace === 'assembly' ||
                    (!isViewportDetached &&
                      activeWorkspace === 'jbeam' &&
                      effectiveLayoutMode !== 'code');
                  const showMech3D =
                    activeWorkspace === 'mechanical' &&
                    mechCompanionTab === 'split' &&
                    !isViewportDetached;
                  const showMechCode =
                    activeWorkspace === 'mechanical' && mechCompanionTab === 'split';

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
                            parts: compositeVehicleParts
                              ? Object.keys(compositeVehicleParts).length
                              : 0,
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
                        className={`document-workspace-body ${activeWorkspace === 'mechanical' ? `is-mechanical-grid companion-${mechCompanionTab}${mechCodeCollapsed ? ' is-mech-code-collapsed' : ''}` : ''} ${isViewportDetached ? 'is-detached' : ''}`}
                        style={
                          activeWorkspace === 'mechanical'
                            ? { '--mech-right-w': `${workspacePrefs.mechanical.rightWidth}px` }
                            : undefined
                        }
                      >
                        {/* Mechanical Center Workbench (kept alive after first visit) */}
                        {mountedWorkspaces.has('mechanical') && (
                          <div
                            className="mech-grid-center"
                            style={{
                              display: activeWorkspace === 'mechanical' ? undefined : 'none'
                            }}
                          >
                            <MechanicalCenterCanvas
                              overview={mechWorkspaceOverview}
                              targetParts={mechWorkspaceTargetParts}
                              centerView={workspacePrefs.mechanical.centerView}
                              onChangeCenterView={(view) =>
                                setWorkspacePrefs((prev) => ({
                                  ...prev,
                                  mechanical: { ...prev.mechanical, centerView: view }
                                }))
                              }
                              selectedItem={mechSelectedItemData}
                              onSelectDevice={(dev) =>
                                handleMechSelectItem('device', `device:${dev.name}`, dev)
                              }
                              kinematicsPreview={mechanicalKinematicsPreview}
                              onPreviewKinematics={setMechanicalKinematicsPreview}
                              onCommitTorquePoint={handleCommitTorquePoint}
                              onScaleTorqueLayer={handleScaleTorqueLayer}
                              onCommitSectionProperty={handleCommitMechanicalSectionProp}
                              onRevealPartInCode={handleMechRevealPartInCode}
                              companionTab={mechCompanionTab}
                              onOpenXrayCompanion={() =>
                                setWorkspacePrefs((prev) => ({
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
                              activeConfigFile={mechConfigFile}
                              onSelectConfigFile={(cfgFile) => {
                                setMechConfigFile(cfgFile || '__default_slots__');
                                setMechSlotOverrides({});
                              }}
                              pickMode={{ active: mechPickMode }}
                              onTogglePickMode={(active) => {
                                setMechPickMode(Boolean(active));
                                setMechPickedNodes([]);
                                if (active) {
                                  setWorkspacePrefs((prev) => ({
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
                        {mountedWorkspaces.has('mechanical') && (
                          <>
                            <div
                              className="resizer-col is-open mech-grid-resizer"
                              style={{
                                display: activeWorkspace === 'mechanical' ? undefined : 'none'
                              }}
                              onPointerDown={(e) => handleStartResize('ws-mechanical-right', e)}
                              title="Drag to resize 3D & Code panel"
                            />
                          </>
                        )}

                        {/* Dedicated Mechanical 3D Hardware & Kinematics Viewport (unmounted when detached or inactive) */}
                        {showMech3D && (
                          <div
                            className={`mech-companion-pane document-viewport-pane mech-pane-${mechCompanionTab}`}
                            style={{
                              display: 'flex',
                              minWidth: 0,
                              minHeight: 0,
                              height: '100%'
                            }}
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
                              suggestedLayer={
                                workspacePrefs.mechanical.centerView === 'suspension'
                                  ? 'suspension'
                                  : workspacePrefs.mechanical.centerView === 'powertrain'
                                    ? 'all'
                                    : null
                              }
                              pickMode={{
                                active: mechPickMode,
                                label: 'Click 2 nodes in 3D to anchor hydro / shock / mount'
                              }}
                              pickedNodeIds={mechPickedNodes}
                              onNodeClicked={(nid) => {
                                if (mechPickMode) {
                                  setMechPickedNodes((prev) =>
                                    prev.length >= 2 ? [prev[1], nid] : [...prev, nid]
                                  );
                                }
                              }}
                              onClearSelection={() => {
                                if (!mechPickMode) setMechFocusTrigger(null);
                              }}
                            />
                          </div>
                        )}

                        {/* Independent Mechanical JBeam Code Viewer (decoupled from JBeam tabs) */}
                        {mountedWorkspaces.has('mechanical') && (
                          <div
                            className={`mech-companion-pane document-code-pane mech-pane-${mechCompanionTab} ${mechCodeCollapsed ? 'is-collapsed' : ''}`}
                            style={{
                              display: showMechCode ? 'flex' : 'none',
                              flexDirection: 'column',
                              minWidth: 0,
                              minHeight: 0,
                              height: '100%'
                            }}
                          >
                            {isViewportDetached && (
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
                              collapsed={mechCodeCollapsed}
                              onToggleCollapse={() => setMechCodeCollapsed((c) => !c)}
                            />
                          </div>
                        )}

                        {/* Dedicated Systems Workspace Center Stage (3D & Code Split) */}
                        {mountedWorkspaces.has('systems') && (
                          <div
                            className="systems-split-wrap"
                            style={{
                              display: activeWorkspace === 'systems' ? 'flex' : 'none'
                            }}
                          >
                            {isViewportDetached ? (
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
                            ) : (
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
                                    onToggleLayerVis={(k) =>
                                      setSysLayerVis((prev) => ({ ...prev, [k]: !prev[k] }))
                                    }
                                    meshRenderMode={sysMeshRenderMode}
                                    onChangeMeshRenderMode={setSysMeshRenderMode}
                                    lightSwitches={effectiveSysLightSwitches}
                                    onToggleLightSwitch={(k) =>
                                      setSysLightSwitches((prev) => ({ ...prev, [k]: !prev[k] }))
                                    }
                                    openablesProgress={sysOpenablesProgress}
                                    onToggleOpenable={handleSysToggleOpenable}
                                    propSim={sysPropSim}
                                    suspensionSim={sysSuspensionSim}
                                    pendingPlacement={sysPendingPlacement}
                                    visiblePartsSet={sysVisiblePartsSet}
                                    soloSelectedPart={Boolean(sysSoloPart)}
                                    onToggleSoloSelectedPart={() => {
                                      if (sysSoloPart) setSysSoloPart(null);
                                      else if (activeSysSelectedItem?.partName)
                                        setSysSoloPart(activeSysSelectedItem.partName);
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
                                    onOpenSystemPlacerModal={() => setSystemPlacerModalOpen(true)}
                                    onInsertPlacerSections={handleInsertPlacerSections}
                                    configurations={workspaceIndex.configurations || []}
                                    activeConfigFile={sysResolvedConfigFile}
                                    onSelectConfigFile={(cfgFile) => {
                                      setSysConfigFile(cfgFile);
                                      setSysSoloPart(null);
                                      setSysHiddenParts(new Set());
                                    }}
                                  />
                              </div>
                            )}
                            {!sysCodeCollapsed && (
                              <div
                                className="resizer-row systems-split-resizer"
                                title="Drag to resize code editor"
                                onPointerDown={(e) => {
                                  e.preventDefault();
                                  setSysCodeResizing(true);
                                  const startY = e.clientY;
                                  const startH = sysCodeHeight;
                                  const onMove = (mv) => {
                                    const next = Math.max(
                                      110,
                                      Math.min(520, startH + (startY - mv.clientY))
                                    );
                                    setSysCodeHeight(next);
                                  };
                                  const onUp = () => {
                                    setSysCodeResizing(false);
                                    window.removeEventListener('pointermove', onMove);
                                    window.removeEventListener('pointerup', onUp);
                                  };
                                  window.addEventListener('pointermove', onMove);
                                  window.addEventListener('pointerup', onUp);
                                }}
                              />
                            )}
                            <div
                              className={`systems-split-bottom ${sysCodeCollapsed ? 'is-collapsed' : ''} ${sysCodeResizing ? 'is-resizing' : ''}`}
                              style={
                                sysCodeCollapsed
                                  ? { flex: '0 0 36px', height: '36px' }
                                  : { flex: `0 0 ${sysCodeHeight}px`, height: `${sysCodeHeight}px` }
                              }
                            >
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
                                collapsed={sysCodeCollapsed}
                                onToggleCollapse={() => setSysCodeCollapsed((c) => !c)}
                              />
                            </div>
                          </div>
                        )}

                        {/* Dedicated Parts Library Workspace (unmounted when inactive to free WebGL context) */}
                        {activeWorkspace === 'parts_library' && (
                          <div
                            style={{
                              display: 'flex',
                              flex: 1,
                              minWidth: 0,
                              minHeight: 0,
                              height: '100%'
                            }}
                          >
                            <PartsLibraryWorkspace
                              isActive={activeWorkspace === 'parts_library'}
                              isViewportDetached={isViewportDetached}
                              onReattachViewport={handleReattachViewport}
                              onPartsLibraryStateChange={setPartsLibrarySyncState}
                              remoteTransform={partsLibraryRemoteTransform}
                              workspacePath={workspacePath}
                              beamngFolder={appSettings?.beamngGamePath || ''}
                              viewportBg={appSettings?.viewportBg || 'editorGray'}
                              leftWidth={workspacePrefs.parts_library?.leftWidth || 270}
                              rightWidth={workspacePrefs.parts_library?.rightWidth || 420}
                              activeVehicleRef={partsLibraryVehicleRef}
                              onImportedFile={(filePath) => {
                                handleRefreshWorkspace?.();
                                if (filePath) {
                                  handleOpenFile?.(filePath);
                                }
                              }}
                            />
                          </div>
                        )}

                        {/* Code Editor Document Pane (JBeam Workspace keep-alive) */}
                        <div
                          className="document-code-pane"
                          style={{
                            display: showCodePane ? 'flex' : 'none',
                            flex:
                              effectiveLayoutMode === 'hybrid' && !isViewportDetached
                                ? `0 0 ${splitRatio}%`
                                : '1 1 0%',
                            minWidth: 0,
                            minHeight: 0,
                            height: '100%'
                          }}
                        >
                          {renderCodeEditorPanel(true, false)}
                        </div>

                        {/* Resizable Split Divider (JBeam Split Mode) */}
                        {activeWorkspace === 'jbeam' &&
                          !isViewportDetached &&
                          effectiveLayoutMode === 'hybrid' && (
                          <div
                            className="resizer-col split-resizer"
                            onPointerDown={(e) => handleStartResize('split-pane', e)}
                            title="Drag to resize Code / 3D Viewport split"
                          />
                        )}

                        {/* Unified JBeam / Assembly 3D Viewport (unmounted when detached or inactive) */}
                        {showViewportPane && (
                          <div
                            className="viewport-container document-viewport-pane"
                            style={{
                              position: 'relative',
                              display: 'flex',
                              flex: '1 1 0%',
                              minWidth: 0,
                              minHeight: 0,
                              height: '100%'
                            }}
                          >
                            <PaneLoadingOverlay
                              isLoading={isLoadingMesh}
                              title={
                                loadingMeshName
                                  ? `Loading 3D mesh (${loadingMeshName})...`
                                  : 'Loading 3D mesh...'
                              }
                              detail="Building Three.js geometry and materials"
                            />
                            {isViewportDetached ? (
                              <div className="detached-viewport-placeholder">
                                <div className="detached-viewport-placeholder-card">
                                  <div className="detached-viewport-placeholder-title">
                                    3D Viewport Detached
                                  </div>
                                  <div className="detached-viewport-placeholder-desc">
                                    The 3D viewport is currently open in a separate window.
                                  </div>
                                  <button
                                    type="button"
                                    className="detached-banner-btn"
                                    onClick={handleReattachViewport}
                                  >
                                    Reattach Viewport
                                  </button>
                                </div>
                              </div>
                            ) : (
                              renderViewportContent()
                            )}
                          </div>
                        )}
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

          {/* Bottom Panel: JBeam Diagnostics & BeamNG Game Log */}
          {activeWorkspace === 'jbeam' && bottomPanelOpen && (
            <div className="bottom-panel" style={{ height: `${bottomPanelHeight}px` }}>
              <div className="bottom-panel-body">
                <ProblemsPanel
                  problems={validationResult.problems}
                  onNavigateToProblem={handleNavigateToProblem}
                  logEntries={gameLogEntries}
                  onLoadLogContent={setGameLogEntries}
                  onClose={() => setBottomPanelOpen(false)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar & Resizer (JBeam Workspace: Inspector & Structure for 3D Viewport) */}
        {activeWorkspace === 'jbeam' && (
          <div
            className={`resizer-col right-resizer ${rightSidebarOpen ? 'is-open' : 'is-collapsed'}`}
            onPointerDown={
              rightSidebarOpen ? (e) => handleStartResize('right-sidebar', e) : undefined
            }
            title={rightSidebarOpen ? 'Drag to resize right sidebar' : undefined}
          />
        )}

        {activeWorkspace === 'jbeam' && (
          <aside
            className={`right-sidebar ${rightSidebarOpen ? 'is-expanded' : 'is-collapsed'}`}
            style={rightSidebarOpen ? { width: `${rightSidebarWidth}px` } : undefined}
          >
            {/* Full Expanded Sidebar Content */}
            <div
              ref={rightExpandedPaneRef}
              className="sidebar-pane-expanded"
              style={{ width: `${rightSidebarWidth}px`, position: 'relative' }}
              {...getSidebarPaneA11yProps(rightSidebarOpen)}
            >
              <PaneLoadingOverlay
                isLoading={isScanningWorkspace}
                title="Updating vehicle inspector..."
                detail="Resolving active parts and physics properties"
              />
              <div className="sidebar-tabs-bar">
                <button
                  ref={rightCollapseBtnRef}
                  type="button"
                  onClick={() => setRightSidebarOpen(false)}
                  className="sidebar-toggle-close-btn"
                  title="Collapse Right Sidebar (Ctrl+J)"
                  aria-label="Collapse Right Sidebar"
                >
                  <ChevronRightIcon size={15} />
                </button>
                <div className="sidebar-tabs" role="tablist" aria-label="Secondary Sidebar Views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'inspector'}
                    onClick={() => setRightTab('inspector')}
                    className={`sidebar-tab-btn ${rightTab === 'inspector' ? 'active' : ''}`}
                    title="Element Inspector"
                  >
                    <InspectorIcon size={17} />
                    <span>Inspector</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'structure'}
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
                {rightTab === 'inspector' ? renderInspector() : renderStructureTree()}
              </div>
            </div>

            {/* Collapsed Activity Strip */}
            <div
              ref={rightCollapsedStripRef}
              className="collapsed-sidebar-strip right-collapsed-strip"
              title="Secondary Sidebar"
              {...getSidebarStripA11yProps(rightSidebarOpen)}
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
                ref={rightExpandBtnRef}
                type="button"
                className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
                onClick={() => setRightSidebarOpen(true)}
                title="Expand Secondary Sidebar (Ctrl+J)"
                aria-label="Expand Secondary Sidebar"
              >
                <span className="collapsed-grip-pill" aria-hidden="true" />
              </button>
            </div>
          </aside>
        )}

        {/* Assembly Workspace: Right Studio (Tuning | Paints & Info | Compare) */}
        {mountedWorkspaces.has('assembly') && (
          <>
            <div
              className="resizer-col is-open"
              style={{
                display: activeWorkspace === 'assembly' && assemblyRightOpen ? undefined : 'none'
              }}
              onPointerDown={(e) => handleStartResize('ws-assembly-right', e)}
              title="Drag to resize assembly studio"
            />
            {activeWorkspace === 'assembly' && !assemblyRightOpen && (
              <div className="sys-collapsed-strip right-collapsed-strip">
                <button
                  type="button"
                  className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
                  onClick={() => setAssemblyRightOpen(true)}
                  title="Expand Assembly Studio Sidebar"
                  aria-label="Expand Assembly Studio Sidebar"
                >
                  <span className="collapsed-grip-pill" aria-hidden="true" />
                </button>
              </div>
            )}
            <div
              className="assembly-ws-right-column"
              style={{
                position: 'relative',
                width: assemblyRightOpen ? `${workspacePrefs.assembly.rightWidth}px` : '0px',
                opacity: assemblyRightOpen ? 1 : 0,
                pointerEvents: assemblyRightOpen ? 'auto' : 'none',
                display: activeWorkspace === 'assembly' ? undefined : 'none'
              }}
            >
              <PaneLoadingOverlay
                isLoading={isScanningWorkspace}
                title="Updating assembly studio..."
                detail="Resolving active parts and variables"
              />
              <AssemblyStudioPane
                onCollapseSidebar={() => setAssemblyRightOpen(false)}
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
                  setWorkspacePrefs((prev) => ({
                    ...prev,
                    assembly: { ...prev.assembly, rightSubTab: subTab }
                  }))
                }
              />
            </div>
          </>
        )}

        {/* Systems Workspace: Right Animator & Inspector */}
        {mountedWorkspaces.has('systems') && (
          <>
            <div
              className="resizer-col is-open"
              style={{
                display: activeWorkspace === 'systems' && systemsRightOpen ? undefined : 'none'
              }}
              onPointerDown={(e) => handleStartResize('ws-systems-right', e)}
              title="Drag to resize systems inspector"
            />
            {activeWorkspace === 'systems' && !systemsRightOpen && (
              <div className="sys-collapsed-strip right-collapsed-strip">
                <button
                  type="button"
                  className="collapsed-strip-expand-btn collapsed-strip-grip-btn"
                  onClick={() => setSystemsRightOpen(true)}
                  title="Expand Systems Inspector"
                  aria-label="Expand Systems Inspector"
                >
                  <span className="collapsed-grip-pill" aria-hidden="true" />
                </button>
              </div>
            )}
            <div
              className="assembly-ws-right-column"
              style={{
                position: 'relative',
                width: systemsRightOpen ? `${workspacePrefs.systems?.rightWidth || 335}px` : '0px',
                opacity: systemsRightOpen ? 1 : 0,
                pointerEvents: systemsRightOpen ? 'auto' : 'none',
                display: activeWorkspace === 'systems' ? undefined : 'none'
              }}
            >
              <SystemsRightInspector
                onCollapseSidebar={() => setSystemsRightOpen(false)}
                overview={systemsOverview}
                selectedItem={activeSysSelectedItem}
                lightSwitches={effectiveSysLightSwitches}
                onToggleLightSwitch={(k) =>
                  setSysLightSwitches((prev) => ({ ...prev, [k]: !prev[k] }))
                }
                onResetLights={() => setSysLightSwitches({})}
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
                    setSysOpenablesProgress((prev) => ({ ...prev, [id]: val }));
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

        {!legalChecked && (
          <div
            className="workspace-scoped-loading"
            role="status"
            aria-live="polite"
            aria-busy="true"
            aria-label="Checking legal acceptance status"
          >
            <div className="workspace-scoped-loading-card">
              <Spinner size="md" />
              <div className="workspace-scoped-loading-text">
                <div className="workspace-scoped-loading-title">
                  Checking legal &amp; privacy status...
                </div>
                <div className="workspace-scoped-loading-detail">
                  Verifying saved acceptance records before opening the workspace
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Status Bar */}
      <StatusBar
        activeFile={
          activeWorkspace === 'assembly' && activeAssemblyTab
            ? {
                title: activeAssemblyTab.configFileName || `${activeAssemblyTab.title}.pc`,
                isDirty: Boolean(activeAssemblyTab.isDirty)
              }
            : activeWorkspace === 'mechanical'
              ? {
                  title:
                    (mechCodeFilePath ? mechCodeFilePath.split(/[\\/]/).pop() : '') ||
                    (activeTab?.tabType !== 'meshes' ? activeTab?.title : '') ||
                    'Mechanical Studio',
                  isDirty: Boolean(activeTab?.tabType !== 'meshes' && activeTab?.isDirty)
                }
              : activeWorkspace === 'systems'
                ? {
                    title:
                      (sysCodeFilePath ? sysCodeFilePath.split(/[\\/]/).pop() : '') ||
                      'Systems Studio',
                    isDirty: Boolean(activeTab?.tabType !== 'meshes' && activeTab?.isDirty)
                  }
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
        onToggleBottomPanel={() => setBottomPanelOpen((prev) => !prev)}
        simStatus={simStatus}
        onToggleSimConnection={toggleSimConnection}
        onReloadVehicleInSim={handleReloadActiveVehicle}
      />

      <AppModalsHost
        appVersion={APP_VERSION}
        workspacePath={workspacePath}
        activeViewportParts={activeViewportParts}
        selectedNodeId={selectedNodeId}
        multiSelectedNodes={multiSelectedNodes}
        isNewVehicleModalOpen={isNewVehicleModalOpen}
        setIsNewVehicleModalOpen={setIsNewVehicleModalOpen}
        handleVehicleProjectCreated={handleVehicleProjectCreated}
        blueprintModalOpen={blueprintModalOpen}
        setBlueprintModalOpen={setBlueprintModalOpen}
        blueprintConfig={blueprintConfig}
        setBlueprintConfig={setBlueprintConfig}
        objModalOpen={objModalOpen}
        setObjModalOpen={setObjModalOpen}
        openContentAsTab={openContentAsTab}
        systemPlacerModalOpen={systemPlacerModalOpen}
        setSystemPlacerModalOpen={setSystemPlacerModalOpen}
        handleInsertPlacerSections={handleInsertPlacerSections}
        isSettingsOpen={isSettingsOpen}
        setIsSettingsOpen={setIsSettingsOpen}
        isFeedbackOpen={isFeedbackOpen}
        setIsFeedbackOpen={setIsFeedbackOpen}
        isPrivacyPolicyOpen={isPrivacyPolicyOpen}
        setIsPrivacyPolicyOpen={setIsPrivacyPolicyOpen}
        legalChecked={legalChecked}
        legalStatus={legalStatus}
        onAcceptLegalTerms={handleAcceptLegalTerms}
        onExitWithoutAccepting={handleExitWithoutAccepting}
        activeLegalDoc={activeLegalDoc}
        setActiveLegalDoc={setActiveLegalDoc}
        isAboutOpen={isAboutOpen}
        setIsAboutOpen={setIsAboutOpen}
        feedbackInitialIncident={feedbackInitialIncident}
        appSettings={appSettings}
        handleUpdateAppSettings={handleUpdateAppSettings}
        unsavedAssemblyModal={unsavedAssemblyModal}
        setUnsavedAssemblyModal={setUnsavedAssemblyModal}
        handleDiscardAssemblyClose={handleDiscardAssemblyClose}
        handleConfirmSaveAssemblyClose={handleConfirmSaveAssemblyClose}
        unsavedModalTab={unsavedModalTab}
        handleCancelClose={handleCancelClose}
        handleDiscardAndClose={handleDiscardAndClose}
        handleConfirmSaveAndClose={handleConfirmSaveAndClose}
        pendingAppCloseDirtyTabs={pendingAppCloseDirtyTabs}
        handleCancelAppClose={handleCancelAppClose}
        handleDiscardAppClose={handleDiscardAppClose}
        handleConfirmSaveAppClose={handleConfirmSaveAppClose}
      />

      <GlobalTooltip />
    </div>
  );
}

export default App;
