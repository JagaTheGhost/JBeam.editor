/**
 * JBeam Studio - Parts Library Workspace
 *
 * Top-level workspace for browsing BeamNG donor vehicles, config collections,
 * and parts (via cached 2D snapshots + single live 3D inspector) and tailoring
 * parts into the active mod (.dae + .jbeam + optional .blend sync).
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import './partsLibrary.css';
import {
  Button,
  Checkbox,
  CustomSelect,
  EmptyState,
  Input,
  Spinner,
  Tabs,
  ValidationBanner
} from '../../components/ui';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  ReloadIcon
} from '../../components/Icons.jsx';
import {
  PART_CATEGORIES,
  CATEGORY_SUBTYPE_CARDS,
  DEFAULT_FILTER_STATE,
  filterDonorVehicles,
  sortDonorVehicles,
  filterDonorParts,
  sortDonorParts,
  getPageNumbers,
  paginateItems,
  loadCustomFilterPresets,
  saveCustomFilterPresets
} from './partsFilterUtils.js';
import { PartsLibraryInspector3D } from './PartsLibraryInspector3D.jsx';
import { DonorSlotTree } from './DonorSlotTree.jsx';
import {
  tailorPartJbeam,
  tailorSubtreeJbeam,
  bundleDonorMaterialsAndTextures,
  mergeSubmeshesIntoConsolidatedDae,
  generateBlenderSyncScript
} from './partImporter.js';

function DonorImageThumb({ vehicle, entryPath, alt, fallbackText }) {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    let active = true;
    setSrc(null);
    if (!vehicle?.sourcePath || !entryPath || !window.jbeamAPI?.readPartsLibraryImage) {
      return undefined;
    }
    window.jbeamAPI
      .readPartsLibraryImage({
        sourcePath: vehicle.sourcePath,
        isZip: vehicle.isZip,
        entryPath
      })
      .then((url) => {
        if (
          active &&
          typeof url === 'string' &&
          url.startsWith('data:image/') &&
          !url.includes('[object')
        ) {
          setSrc(url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [vehicle?.sourcePath, vehicle?.isZip, entryPath]);

  if (src) return <img src={src} alt={alt} loading="lazy" />;
  return <span>{fallbackText || 'No Preview'}</span>;
}

function MultiSelectFilter({
  label,
  allLabel = 'All',
  options = [],
  selectedValues = [],
  onChange
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggleValue = (val) => {
    const exists = selectedValues.includes(val);
    const next = exists ? selectedValues.filter((v) => v !== val) : [...selectedValues, val];
    onChange(next);
  };

  const summaryText =
    selectedValues.length === 0
      ? allLabel
      : selectedValues.length <= 2
        ? selectedValues.join(', ')
        : `${selectedValues.slice(0, 2).join(', ')} +${selectedValues.length - 2}`;

  return (
    <div className="pl-field" ref={rootRef}>
      <div className="pl-field-head">
        <label>{label}</label>
        {selectedValues.length > 0 && (
          <button type="button" className="pl-clear-filters-btn" onClick={() => onChange([])}>
            Clear ({selectedValues.length})
          </button>
        )}
      </div>
      <div className="pl-multiselect">
        <button
          type="button"
          className={`pl-multiselect-trigger ${open ? 'is-open' : ''}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="pl-multiselect-summary">{summaryText}</span>
          <ChevronDownIcon size={12} className="pl-multiselect-chevron" />
        </button>
        {open && (
          <div className="pl-multiselect-menu" role="listbox" aria-multiselectable="true">
            {options.length === 0 ? (
              <div className="pl-multiselect-empty">No options available</div>
            ) : (
              options.map((opt) => {
                const isChecked = selectedValues.includes(opt);
                return (
                  <div
                    key={opt}
                    role="option"
                    aria-selected={isChecked}
                    className={`pl-multiselect-option ${isChecked ? 'is-selected' : ''}`}
                    onClick={() => toggleValue(opt)}
                  >
                    <span className="pl-multiselect-check-wrap" aria-hidden="true">
                      <Checkbox checked={isChecked} onChange={() => {}} label={opt} />
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      {selectedValues.length > 0 && (
        <div className="pl-multiselect-chips">
          {selectedValues.map((val) => (
            <span key={val} className="pl-preset-pill">
              <span>{val}</span>
              <button
                type="button"
                className="pl-preset-del-btn"
                aria-label={`Remove ${val} filter`}
                onClick={() => toggleValue(val)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// Neat list rows are used for parts; no per-card 2D thumbnail rendering needed.

export function PartsLibraryWorkspace({
  isActive = true,
  workspacePath = '',
  beamngFolder: propBeamngFolder = '',
  activeVehicleRef = null,
  viewportBg = 'editorGray',
  leftWidth = 270,
  rightWidth = 420,
  onImportedFile = null,
  isViewportDetached = false,
  onReattachViewport = null,
  onPartsLibraryStateChange = null,
  remoteTransform = null
}) {
  const [beamngFolder, setBeamngFolder] = useState(propBeamngFolder || '');
  const [catalog, setCatalog] = useState({
    vehicles: [],
    parts: [],
    facets: { types: [], bodyStyles: [], categories: [] }
  });
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');

  const [browseMode, setBrowseMode] = useState('vehicles'); // 'vehicles' | 'parts'
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightPaneWidth, setRightPaneWidth] = useState(rightWidth || 440);
  const [isResizingRight, setIsResizingRight] = useState(false);
  const [groupByCategory, setGroupByCategory] = useState(true);
  const [gridSize, setGridSize] = useState('md'); // 'sm' | 'md' | 'lg' | 'xl'
  const [filters, setFilters] = useState(DEFAULT_FILTER_STATE);
  const [customPresets, setCustomPresets] = useState(() => loadCustomFilterPresets());
  const [newPresetName, setNewPresetName] = useState('');

  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [selectedConfigId, setSelectedConfigId] = useState(null);
  const configsStripRef = useRef(null);
  const [page, setPage] = useState(1);
  const [partsPageSize, setPartsPageSize] = useState(50);

  const [selectedPart, setSelectedPart] = useState(null);
  const [partPayload, setPartPayload] = useState(null);
  const [loadingPart, setLoadingPart] = useState(false);

  // Import & tailoring state
  const [alignOffset, setAlignOffset] = useState({ x: 0, y: 0, z: 0 });
  const [alignRotation, setAlignRotation] = useState({ x: 0, y: 0, z: 0 });
  const [alignScale, setAlignScale] = useState({ x: 1, y: 1, z: 1 });

  useEffect(() => {
    if (!remoteTransform) return;
    if (remoteTransform.offset) setAlignOffset(remoteTransform.offset);
    if (remoteTransform.rotation) setAlignRotation(remoteTransform.rotation);
    if (remoteTransform.scale) setAlignScale(remoteTransform.scale);
  }, [remoteTransform]);

  useEffect(() => {
    if (!isActive || !isViewportDetached || !onPartsLibraryStateChange) return;
    onPartsLibraryStateChange({
      part: selectedPart,
      payload: partPayload,
      loading: loadingPart,
      offset: alignOffset,
      rotation: alignRotation,
      scale: alignScale
    });
  }, [
    isActive,
    isViewportDetached,
    onPartsLibraryStateChange,
    selectedPart,
    partPayload,
    loadingPart,
    alignOffset,
    alignRotation,
    alignScale
  ]);
  const [targetSlotType, setTargetSlotType] = useState('');
  const [nodePrefix, setNodePrefix] = useState('lib_');
  const [newPartKey, setNewPartKey] = useState('');
  const [blendPath, setBlendPath] = useState('');
  const [importStatus, setImportStatus] = useState(null);
  const [showTailorOptions, setShowTailorOptions] = useState(false);
  const [importSubtree, setImportSubtree] = useState(true);
  const [selectedSubtreeKeys, setSelectedSubtreeKeys] = useState([]);

  const scanCatalog = useCallback(
    async (folderOverride = null, forceRefresh = false) => {
      if (!window.jbeamAPI?.scanPartsLibraryCatalog) return;
      setScanning(true);
      setScanError('');
      if (forceRefresh) {
        setPartsByVehicle({});
        setAllCatalogParts(null);
      }
      try {
        const res = await window.jbeamAPI.scanPartsLibraryCatalog(folderOverride ?? beamngFolder, {
          forceRefresh
        });
        if (res?.beamngFolder) setBeamngFolder(res.beamngFolder);
        if (res?.error) setScanError(res.error);
        setCatalog({
          vehicles: res?.vehicles || [],
          parts: res?.parts || [],
          facets: res?.facets || { types: [], bodyStyles: [], categories: [] }
        });
      } catch (err) {
        setScanError(err?.message || 'Failed to scan BeamNG catalog');
      } finally {
        setScanning(false);
      }
    },
    [beamngFolder]
  );

  useEffect(() => {
    scanCatalog(propBeamngFolder || null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const vehiclesById = useMemo(() => {
    const map = new Map();
    for (const v of catalog.vehicles) map.set(v.id, v);
    return map;
  }, [catalog.vehicles]);

  const [partsByVehicle, setPartsByVehicle] = useState({});
  const [loadingVehicleParts, setLoadingVehicleParts] = useState(false);
  const [allCatalogParts, setAllCatalogParts] = useState(null);
  const [loadingAllParts, setLoadingAllParts] = useState(false);

  const selectedVehicle = selectedVehicleId ? vehiclesById.get(selectedVehicleId) || null : null;

  // Translate vertical mouse-wheel scrolling over the horizontal Config Collections strip
  useEffect(() => {
    const el = configsStripRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      const canScrollRight = e.deltaY > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      const canScrollLeft = e.deltaY < 0 && el.scrollLeft > 0;
      if (canScrollRight || canScrollLeft) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [browseMode, selectedVehicleId, selectedVehicle?.configs?.length]);

  // Lazily index .jbeam parts for the selected vehicle (+ common.zip shared parts, ~50ms, disk-cached)
  useEffect(() => {
    let active = true;
    if (!selectedVehicle) return undefined;
    if (!window.jbeamAPI?.indexPartsLibraryVehicleParts) return undefined;

    const commonVeh = vehiclesById.get('common');
    const needVeh = !partsByVehicle[selectedVehicle.id];
    const needCommon = Boolean(
      commonVeh && selectedVehicle.id !== 'common' && !partsByVehicle.common
    );
    if (!needVeh && !needCommon) return undefined;

    if (needVeh) setLoadingVehicleParts(true);
    const tasks = [];
    if (needVeh) {
      tasks.push(
        window.jbeamAPI
          .indexPartsLibraryVehicleParts({
            sourcePath: selectedVehicle.sourcePath,
            vehicleId: selectedVehicle.id
          })
          .then((vehParts) => ({ id: selectedVehicle.id, parts: vehParts }))
      );
    }
    if (needCommon) {
      tasks.push(
        window.jbeamAPI
          .indexPartsLibraryVehicleParts({
            sourcePath: commonVeh.sourcePath,
            vehicleId: 'common'
          })
          .then((vehParts) => ({ id: 'common', parts: vehParts }))
          .catch(() => ({ id: 'common', parts: [] }))
      );
    }

    Promise.all(tasks)
      .then((results) => {
        if (!active) return;
        setPartsByVehicle((prev) => {
          const next = { ...prev };
          for (const r of results) {
            if (Array.isArray(r.parts) && r.parts.length > 0) {
              next[r.id] = r.parts;
            }
          }
          return next;
        });
      })
      .finally(() => {
        if (active && needVeh) setLoadingVehicleParts(false);
      });
    return () => {
      active = false;
    };
  }, [selectedVehicle, partsByVehicle, vehiclesById]);

  // When switching to All Parts mode, index all donor vehicles (cached on disk per vehicle)
  const [allPartsProgress, setAllPartsProgress] = useState(null);

  useEffect(() => {
    let active = true;
    if (browseMode !== 'parts' || allCatalogParts !== null) return undefined;
    if (!catalog.vehicles.length) return undefined;

    const run = async () => {
      setLoadingAllParts(true);
      try {
        if (window.jbeamAPI?.indexAllPartsLibraryParts) {
          const parts = await window.jbeamAPI.indexAllPartsLibraryParts(
            catalog.vehicles.map((v) => ({ id: v.id, sourcePath: v.sourcePath }))
          );
          if (active && Array.isArray(parts) && parts.length > 0) {
            setAllCatalogParts(parts);
            return;
          }
        }
      } catch {
        // Fallback to incremental per-vehicle indexing below
      }

      // Incremental batch fallback using parts-library-index-vehicle-parts
      if (window.jbeamAPI?.indexPartsLibraryVehicleParts) {
        const accumulated = [];
        const batchSize = 6;
        for (let i = 0; i < catalog.vehicles.length; i += batchSize) {
          if (!active) return;
          const batch = catalog.vehicles.slice(i, i + batchSize);
          setAllPartsProgress({ done: i, total: catalog.vehicles.length });
          const results = await Promise.all(
            batch.map((v) =>
              window.jbeamAPI
                .indexPartsLibraryVehicleParts({ sourcePath: v.sourcePath, vehicleId: v.id })
                .catch(() => [])
            )
          );
          for (const vehParts of results) {
            if (Array.isArray(vehParts)) {
              for (const p of vehParts) {
                const isMetaSlot =
                  p.slotType === 'paint_design' ||
                  (p.slotType === 'main' && (p.stats?.nodes || 0) === 0 && !p.hasFlexbody);
                accumulated.push({ ...p, isMetaSlot });
              }
            }
          }
          if (active) {
            setAllCatalogParts([...accumulated]);
          }
        }
      }
    };

    run().finally(() => {
      if (active) {
        setLoadingAllParts(false);
        setAllPartsProgress(null);
      }
    });

    return () => {
      active = false;
    };
  }, [browseMode, allCatalogParts, catalog.vehicles]);

  const allLoadedParts = useMemo(() => {
    if (selectedVehicle && browseMode === 'vehicles') {
      const own = partsByVehicle[selectedVehicle.id] || [];
      const common = selectedVehicle.id !== 'common' ? partsByVehicle.common || [] : [];
      return common.length > 0 ? [...own, ...common] : own;
    }
    if (Array.isArray(allCatalogParts)) return allCatalogParts;
    return [];
  }, [selectedVehicle, browseMode, partsByVehicle, allCatalogParts]);

  const selectedVehicleConfigPartKeys = useMemo(() => {
    if (!selectedVehicle?.configs?.length) return null;
    const keys = new Set();
    for (const cfg of selectedVehicle.configs) {
      if (Array.isArray(cfg.equippedPartKeys)) {
        for (const k of cfg.equippedPartKeys) keys.add(k);
      }
    }
    return keys;
  }, [selectedVehicle]);

  // Live category counts for All Parts landing cards & sidebar
  const categoryCounts = useMemo(() => {
    const counts = { all: 0 };
    const source = Array.isArray(allCatalogParts) ? allCatalogParts : [];
    for (const p of source) {
      if (!filters.includeMetaSlots && p.isMetaSlot) continue;
      counts.all += 1;
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [allCatalogParts, filters.includeMetaSlots]);
  const selectedConfig = useMemo(() => {
    if (!selectedVehicle || !selectedConfigId) return null;
    return selectedVehicle.configs?.find((c) => c.id === selectedConfigId) || null;
  }, [selectedVehicle, selectedConfigId]);

  const filteredVehicles = useMemo(() => {
    const list = filterDonorVehicles(catalog.vehicles, filters);
    return sortDonorVehicles(list, filters.vehicleSortBy);
  }, [catalog.vehicles, filters]);

  const filteredParts = useMemo(() => {
    const list = filterDonorParts(allLoadedParts, vehiclesById, {
      selectedVehicleId: browseMode === 'vehicles' ? selectedVehicleId : null,
      equippedPartKeys:
        browseMode === 'vehicles' && selectedConfig ? selectedConfig.equippedPartKeys : null,
      vehicleConfigPartKeys: browseMode === 'vehicles' ? selectedVehicleConfigPartKeys : null,
      donorVehicleId: browseMode === 'parts' ? filters.donorVehicleId : 'all',
      category: filters.category,
      subType: filters.subType,
      vehicleType: filters.vehicleType,
      vehicleTypes: filters.vehicleTypes,
      bodyStyle: filters.bodyStyle,
      bodyStyles: filters.bodyStyles,
      onlyWithMesh: filters.onlyWithMesh,
      includeMetaSlots: filters.includeMetaSlots,
      search: filters.search
    });
    return sortDonorParts(list, filters.sortBy, vehiclesById, groupByCategory);
  }, [
    allLoadedParts,
    vehiclesById,
    browseMode,
    selectedVehicleId,
    selectedConfig,
    selectedVehicleConfigPartKeys,
    filters,
    groupByCategory
  ]);

  const pagedVehicles = useMemo(
    () => paginateItems(filteredVehicles, page, 24),
    [filteredVehicles, page]
  );
  const pagedParts = useMemo(
    () => paginateItems(filteredParts, page, partsPageSize),
    [filteredParts, page, partsPageSize]
  );

  // Reset page when filters or drill-down change
  useEffect(() => {
    setPage(1);
  }, [browseMode, selectedVehicleId, selectedConfigId, filters, partsPageSize, groupByCategory]);

  // Load full part payload when user selects a part
  useEffect(() => {
    let active = true;
    if (!selectedPart) {
      setPartPayload(null);
      return undefined;
    }
    const veh = vehiclesById.get(selectedPart.vehicleId);
    if (!veh || !window.jbeamAPI?.loadPartsLibraryPart) return undefined;

    setPartPayload(null);
    setLoadingPart(true);
    setImportStatus(null);
    setAlignOffset({ x: 0, y: 0, z: 0 });
    setAlignRotation({ x: 0, y: 0, z: 0 });
    setAlignScale({ x: 1, y: 1, z: 1 });
    setTargetSlotType(selectedPart.slotType || '');
    setNewPartKey(`lib_${selectedPart.partKey}`);

    window.jbeamAPI
      .loadPartsLibraryPart({
        sourcePath: veh.sourcePath,
        extraSourcePaths:
          selectedVehicle?.sourcePath && selectedVehicle.sourcePath !== veh.sourcePath
            ? [selectedVehicle.sourcePath]
            : [],
        isZip: veh.isZip,
        jbeamEntry: selectedPart.jbeamEntry,
        partKey: selectedPart.partKey,
        flexbodyMeshes: selectedPart.flexbodyMeshes,
        configPartsMap: selectedConfig?.partsMap || null,
        beamngFolder
      })
      .then((res) => {
        if (!active) return;
        const nextPayload = res && !res.error ? res : null;
        setPartPayload(nextPayload);
        if (nextPayload?.subtreeParts) {
          setSelectedSubtreeKeys(Object.keys(nextPayload.subtreeParts));
          setImportSubtree(Object.keys(nextPayload.subtreeParts).length > 1);
        } else {
          setSelectedSubtreeKeys([]);
          setImportSubtree(false);
        }
      })
      .finally(() => {
        if (active) setLoadingPart(false);
      });

    return () => {
      active = false;
    };
  }, [selectedPart, selectedConfig, vehiclesById, beamngFolder]);

  const handlePickBeamngDir = async () => {
    const picked = await window.jbeamAPI?.pickBeamngFolder?.();
    if (picked) {
      setBeamngFolder(picked);
      scanCatalog(picked, true);
    }
  };

  const handleSavePreset = () => {
    const name = newPresetName.trim();
    if (!name) return;
    const next = [...customPresets, { id: `preset_${Date.now()}`, name, filters: { ...filters } }];
    setCustomPresets(next);
    saveCustomFilterPresets(next);
    setNewPresetName('');
  };

  const handleDeletePreset = (id) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveCustomFilterPresets(next);
  };

  const handleImportPart = async () => {
    if (!selectedPart || !partPayload?.partData) return;
    if (!workspacePath) {
      setImportStatus({ ok: false, msg: 'Open a mod/vehicle folder first to import parts.' });
      return;
    }

    try {
      const useSubtree =
        importSubtree &&
        partPayload?.subtreeParts &&
        Object.keys(partPayload.subtreeParts).length > 1;

      const tailored = useSubtree
        ? tailorSubtreeJbeam({
            rootPartKey: selectedPart.partKey,
            subtreeParts: partPayload.subtreeParts,
            newPartKey,
            targetSlotType,
            subtreePrefix: nodePrefix,
            nodePrefix,
            offset: alignOffset,
            rotation: alignRotation,
            scale: alignScale,
            includePartKeys: selectedSubtreeKeys
          })
        : tailorPartJbeam({
            partKey: selectedPart.partKey,
            partData: partPayload.partData,
            newPartKey,
            targetSlotType,
            nodePrefix,
            offset: alignOffset,
            rotation: alignRotation,
            scale: alignScale
          });

      const outRootKey = useSubtree ? tailored.rootPartKey : tailored.partKey;
      const sep = workspacePath.includes('\\') ? '\\' : '/';
      const jbeamPath = `${workspacePath}${sep}parts${sep}${outRootKey}.jbeam`;
      await window.jbeamAPI.saveDirectFile(jbeamPath, tailored.jbeamText);

      // Collect flexbody mesh names for the included parts
      const activeMeshesSet = new Set();
      if (useSubtree) {
        for (const pk of selectedSubtreeKeys) {
          const pObj = partPayload.subtreeParts?.[pk];
          if (Array.isArray(pObj?.flexbodies)) {
            for (const row of pObj.flexbodies.slice(1)) {
              if (Array.isArray(row) && typeof row[0] === 'string' && row[0].trim()) {
                activeMeshesSet.add(row[0].trim());
              }
            }
          }
        }
      }
      const meshNamesToMerge =
        activeMeshesSet.size > 0
          ? [...activeMeshesSet]
          : Array.isArray(partPayload.resolvedFlexbodyMeshes) &&
              partPayload.resolvedFlexbodyMeshes.length > 0
            ? partPayload.resolvedFlexbodyMeshes
            : selectedPart.flexbodyMeshes;

      // Merge flexbody submeshes into per-subsystem .dae
      if (Array.isArray(partPayload.daeFiles) && partPayload.daeFiles.length > 0) {
        const daePath = `${workspacePath}${sep}parts${sep}${outRootKey}.dae`;
        const existing = await window.jbeamAPI.readFile?.(daePath);
        let mergedDoc =
          typeof existing === 'string'
            ? existing
            : existing?.success && typeof existing?.content === 'string'
              ? existing.content
              : null;
        for (const dae of partPayload.daeFiles) {
          mergedDoc = mergeSubmeshesIntoConsolidatedDae(
            mergedDoc,
            dae.content,
            meshNamesToMerge,
            alignOffset,
            alignRotation,
            alignScale,
            tailored.pivot
          );
        }
        await window.jbeamAPI.saveDirectFile(daePath, mergedDoc);

        // Bundle referenced .dds/.png textures & materials.json into the project
        const matPath = `${workspacePath}${sep}materials.json`;
        const existingMatRes = await window.jbeamAPI.readFile?.(matPath);
        let existingMatJson = {};
        try {
          const rawMat =
            typeof existingMatRes === 'string'
              ? existingMatRes
              : existingMatRes?.success && typeof existingMatRes?.content === 'string'
                ? existingMatRes.content
                : '';
          if (rawMat) existingMatJson = JSON.parse(rawMat);
        } catch {
          existingMatJson = {};
        }

        const bundled = bundleDonorMaterialsAndTextures({
          matchedMaterials: partPayload.matchedMaterials,
          textures: partPayload.textures,
          existingMaterials: existingMatJson
        });

        let texCount = 0;
        if (window.jbeamAPI?.savePartsLibraryTexture) {
          for (const tf of bundled.textureFiles) {
            const texTarget = `${workspacePath}${sep}${tf.relPath.replace(/\//g, sep)}`;
            const savedTex = await window.jbeamAPI.savePartsLibraryTexture({
              targetPath: texTarget,
              base64: tf.base64
            });
            if (savedTex) texCount++;
          }
        }
        if (bundled.addedMaterials > 0) {
          await window.jbeamAPI.saveDirectFile(matPath, bundled.materialsJsonText);
        }

        if (blendPath.trim()) {
          const pyPath = `${workspacePath}${sep}sync_${outRootKey}_to_blend.py`;
          const pyScript = generateBlenderSyncScript({ daePath, blendPath: blendPath.trim() });
          await window.jbeamAPI.saveDirectFile(pyPath, pyScript);
        }

        onImportedFile?.(jbeamPath);
        setImportStatus({
          ok: true,
          msg: `Saved parts/${outRootKey}.jbeam (${tailored.stats?.parts || 1} part${(tailored.stats?.parts || 1) > 1 ? 's' : ''}) + parts/${outRootKey}.dae${texCount > 0 ? ` + ${texCount} texture(s)` : ''}`,
          brokenMounts: tailored.brokenMounts
        });
        return;
      }

      onImportedFile?.(jbeamPath);
      setImportStatus({
        ok: true,
        msg: `Saved parts/${outRootKey}.jbeam (${tailored.stats?.parts || 1} part${(tailored.stats?.parts || 1) > 1 ? 's' : ''})`,
        brokenMounts: tailored.brokenMounts
      });
    } catch (err) {
      setImportStatus({ ok: false, msg: err?.message || 'Import failed' });
    }
  };

  const hasActiveFilters = Boolean(
    filters.search.trim() ||
    filters.vehicleType !== 'all' ||
    filters.vehicleTypes?.length > 0 ||
    filters.bodyStyle !== 'all' ||
    filters.bodyStyles?.length > 0 ||
    filters.donorVehicleId !== 'all' ||
    filters.category !== 'all' ||
    filters.subType !== 'all' ||
    filters.onlyWithMesh ||
    filters.includeMetaSlots
  );

  const handleStartResizeRight = useCallback(
    (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = rightPaneWidth;
      setIsResizingRight(true);
      const onMove = (moveEv) => {
        const delta = startX - moveEv.clientX;
        setRightPaneWidth(Math.max(320, Math.min(820, startWidth + delta)));
      };
      const onUp = () => {
        setIsResizingRight(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [rightPaneWidth]
  );

  return (
    <div className="pl-workspace">
      {/* Left Sidebar: Mode + Faceted Filters + Saved Custom Presets (Collapsible) */}
      {!leftCollapsed && (
        <aside className="pl-sidebar" style={{ width: `${leftWidth}px` }}>
          <Tabs
            className="pl-mode-tabs"
            ariaLabel="Parts library browse mode"
            activeTab={browseMode}
            onChange={setBrowseMode}
            tabs={[
              { id: 'vehicles', label: 'Vehicles' },
              { id: 'parts', label: 'All Parts' }
            ]}
          />

          <div className="pl-sidebar-body">
            <div className="pl-sidebar-section">
              <div className="pl-field">
                <label htmlFor="pl-beamng-folder">BeamNG Game Folder</label>
                <div className="pl-inline-row pl-inline-row--grow">
                  <Input
                    id="pl-beamng-folder"
                    size="sm"
                    mono
                    value={beamngFolder}
                    title={beamngFolder || 'BeamNG.drive folder not detected'}
                    readOnly
                    placeholder="Not detected..."
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handlePickBeamngDir}
                    title="Pick BeamNG.drive installation folder"
                    aria-label="Pick BeamNG.drive folder"
                  >
                    <FolderIcon size={13} />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={scanning}
                    disabled={scanning}
                    onClick={() => scanCatalog(beamngFolder, true)}
                    title="Refresh Parts Library index"
                    aria-label="Refresh Parts Library index"
                  >
                    {!scanning && <ReloadIcon size={13} />}
                  </Button>
                </div>
                {scanError && <ValidationBanner severity="error">{scanError}</ValidationBanner>}
              </div>
            </div>

            <div className="pl-sidebar-section">
              <div className="pl-field">
                <div className="pl-field-head">
                  <label htmlFor="pl-search-input">
                    {browseMode === 'parts' ? 'Search All Parts' : 'Search Vehicles / Parts'}
                  </label>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="pl-clear-filters-btn"
                      onClick={() => setFilters({ ...DEFAULT_FILTER_STATE })}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
                <Input
                  id="pl-search-input"
                  type="search"
                  size="sm"
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  onClear={() => setFilters((f) => ({ ...f, search: '' }))}
                  placeholder={
                    browseMode === 'parts'
                      ? 'V8, coilover, bumper, slotType...'
                      : 'Sedan, Pigeon, rally...'
                  }
                />
              </div>

              {browseMode === 'parts' ? (
                <>
                  <div className="pl-field">
                    <label>Category Pages</label>
                    <div className="pl-stack-xs" role="group" aria-label="Part categories">
                      {PART_CATEGORIES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={filters.category === c.id}
                          className={`pl-cat-jump-btn ${filters.category === c.id ? 'is-active' : ''}`}
                          onClick={() =>
                            setFilters((f) => ({ ...f, category: c.id, subType: 'all' }))
                          }
                        >
                          <span>{c.label}</span>
                          <span className="pl-badge">{categoryCounts[c.id] ?? 0}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pl-field">
                    <label>Donor Vehicle</label>
                    <CustomSelect
                      compact
                      value={filters.donorVehicleId}
                      onChange={(val) => setFilters((f) => ({ ...f, donorVehicleId: val }))}
                      options={[
                        { value: 'all', label: 'All Donor Vehicles' },
                        ...catalog.vehicles.map((v) => ({ value: v.id, label: v.name }))
                      ]}
                    />
                  </div>

                  <div className="pl-field">
                    <label>Sort By</label>
                    <CustomSelect
                      compact
                      value={filters.sortBy}
                      onChange={(val) => setFilters((f) => ({ ...f, sortBy: val }))}
                      options={[
                        { value: 'name', label: 'Part Name (A–Z)' },
                        { value: 'vehicle', label: 'Donor Vehicle (A–Z)' },
                        { value: 'nodes', label: 'Complexity (Most Nodes)' }
                      ]}
                    />
                  </div>

                  <div className="pl-field">
                    <label>Parts Per Page</label>
                    <CustomSelect
                      compact
                      value={String(partsPageSize)}
                      onChange={(val) => setPartsPageSize(Number(val) || 50)}
                      options={[
                        { value: '25', label: '25 per page' },
                        { value: '50', label: '50 per page' },
                        { value: '100', label: '100 per page' }
                      ]}
                    />
                  </div>
                </>
              ) : (
                <>
                  <MultiSelectFilter
                    label="Vehicle Type"
                    allLabel="All Types"
                    options={catalog.facets.types}
                    selectedValues={filters.vehicleTypes || []}
                    onChange={(vals) =>
                      setFilters((f) => ({ ...f, vehicleTypes: vals, vehicleType: 'all' }))
                    }
                  />

                  <MultiSelectFilter
                    label="Body Style"
                    allLabel="All Body Styles"
                    options={catalog.facets.bodyStyles}
                    selectedValues={filters.bodyStyles || []}
                    onChange={(vals) =>
                      setFilters((f) => ({ ...f, bodyStyles: vals, bodyStyle: 'all' }))
                    }
                  />

                  {selectedVehicle && (
                    <div className="pl-field">
                      <label>Part Category</label>
                      <CustomSelect
                        compact
                        value={filters.category}
                        onChange={(val) => setFilters((f) => ({ ...f, category: val }))}
                        options={PART_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
                      />
                    </div>
                  )}

                  {!selectedVehicle && (
                    <div className="pl-field">
                      <label>Sort Vehicles</label>
                      <CustomSelect
                        compact
                        value={filters.vehicleSortBy}
                        onChange={(val) => setFilters((f) => ({ ...f, vehicleSortBy: val }))}
                        options={[
                          { value: 'name', label: 'Name (A–Z)' },
                          { value: 'configs', label: 'Most Configs' },
                          { value: 'type', label: 'Vehicle Type' }
                        ]}
                      />
                    </div>
                  )}

                  <Checkbox
                    checked={filters.hideProps}
                    onChange={(checked) => setFilters((f) => ({ ...f, hideProps: checked }))}
                    label="Hide props & obstacles"
                  />
                </>
              )}

              <Checkbox
                checked={filters.onlyWithMesh}
                onChange={(checked) => setFilters((f) => ({ ...f, onlyWithMesh: checked }))}
                label="Only parts with 3D flexbody"
              />

              <Checkbox
                checked={filters.includeMetaSlots}
                onChange={(checked) => setFilters((f) => ({ ...f, includeMetaSlots: checked }))}
                label="Include skins & empty slots"
              />
            </div>

            <div className="pl-sidebar-section">
              <div className="pl-field">
                <div className="pl-section-title">Custom Filter Presets</div>
                <div className="pl-inline-row pl-inline-row--grow">
                  <Input
                    size="sm"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder="Save filter name..."
                    aria-label="Custom filter preset name"
                  />
                  <Button variant="secondary" size="sm" onClick={handleSavePreset}>
                    Save
                  </Button>
                </div>
                {customPresets.length > 0 && (
                  <div className="pl-preset-list">
                    {customPresets.map((p) => (
                      <span
                        key={p.id}
                        role="button"
                        tabIndex={0}
                        className="pl-preset-pill"
                        onClick={() => setFilters({ ...DEFAULT_FILTER_STATE, ...p.filters })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setFilters({ ...DEFAULT_FILTER_STATE, ...p.filters });
                          }
                        }}
                      >
                        <span>{p.name}</span>
                        <button
                          type="button"
                          className="pl-preset-del-btn"
                          aria-label={`Delete preset ${p.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeletePreset(p.id);
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Center Browser */}
      <main className="pl-center">
        {scanning && (
          <div className="pl-center-loading" role="status" aria-live="polite" aria-busy="true">
            <div className="pl-center-loading-card">
              <Spinner size="md" />
              <div className="pl-center-loading-text">
                <div className="pl-center-loading-title">Scanning BeamNG.drive catalog...</div>
                <div className="pl-center-loading-detail">
                  Indexing donor vehicles, configurations, and preview images
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="pl-center-header">
          <div className="pl-breadcrumb">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLeftCollapsed((v) => !v)}
              title={leftCollapsed ? 'Show filters sidebar' : 'Collapse filters sidebar'}
              aria-label={leftCollapsed ? 'Show filters sidebar' : 'Collapse filters sidebar'}
            >
              {leftCollapsed ? 'Filters »' : '«'}
            </Button>
            {browseMode === 'vehicles' && (
              <>
                <button
                  type="button"
                  className="pl-breadcrumb-btn"
                  onClick={() => {
                    setSelectedVehicleId(null);
                    setSelectedConfigId(null);
                  }}
                >
                  Donor Vehicles ({filteredVehicles.length})
                </button>
                {selectedVehicle && (
                  <>
                    <span>/</span>
                    <span>{selectedVehicle.name}</span>
                  </>
                )}
              </>
            )}
            {browseMode === 'parts' && (
              <>
                <button
                  type="button"
                  className="pl-breadcrumb-btn"
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      category: 'all',
                      subType: 'all',
                      donorVehicleId: 'all',
                      search: ''
                    }))
                  }
                >
                  All Parts ({categoryCounts.all})
                </button>
                {filters.category !== 'all' && (
                  <>
                    <span>/</span>
                    <span>
                      {PART_CATEGORIES.find((c) => c.id === filters.category)?.label ||
                        filters.category}{' '}
                      ({filteredParts.length})
                    </span>
                  </>
                )}
              </>
            )}
          </div>
          {browseMode === 'vehicles' && !selectedVehicle && (
            <div
              className="pl-tool-group"
              role="group"
              aria-label="Vehicle card size"
              title="Vehicle Card Size"
            >
              {[
                { id: 'sm', label: 'S' },
                { id: 'md', label: 'M' },
                { id: 'lg', label: 'L' },
                { id: 'xl', label: 'XL' }
              ].map((sz) => (
                <Button
                  key={sz.id}
                  variant="ghost"
                  size="sm"
                  active={gridSize === sz.id}
                  aria-pressed={gridSize === sz.id}
                  onClick={() => setGridSize(sz.id)}
                >
                  {sz.label}
                </Button>
              ))}
            </div>
          )}
        </div>

        <div className="pl-scroll-body">
          {browseMode === 'vehicles' && !selectedVehicle ? (
            <div className={`pl-grid is-size-${gridSize}`}>
              {pagedVehicles.items.map((v) => (
                <div
                  key={v.id}
                  role="button"
                  tabIndex={0}
                  className="pl-card"
                  onClick={() => {
                    setSelectedVehicleId(v.id);
                    setSelectedConfigId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedVehicleId(v.id);
                      setSelectedConfigId(null);
                    }
                  }}
                >
                  <div className="pl-card-thumb">
                    <DonorImageThumb
                      vehicle={v}
                      entryPath={v.previewEntry}
                      alt={v.name}
                      fallbackText={v.type}
                    />
                    <div className="pl-card-scrim" aria-hidden="true" />
                  </div>
                  <div className="pl-card-body">
                    <div className="pl-card-title-row">
                      <span className="pl-card-title">{v.name}</span>
                      <ChevronRightIcon size={13} className="pl-card-arrow" />
                    </div>
                    <div className="pl-card-sub">
                      <span className="pl-card-meta-text">
                        {v.brand && v.brand !== v.name ? `${v.brand} · ` : ''}
                        {v.bodyStyle || v.type}
                      </span>
                      <span className="pl-card-configs-badge">
                        {v.configCount} {v.configCount === 1 ? 'config' : 'configs'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {browseMode === 'vehicles' && selectedVehicle?.configs?.length > 0 && (
                <div>
                  <div className="pl-section-title">
                    Config Collections ({selectedVehicle.configs.length})
                  </div>
                  <div
                    ref={configsStripRef}
                    className="pl-configs-strip"
                    role="listbox"
                    aria-label="Vehicle configurations"
                  >
                    <div
                      role="option"
                      aria-selected={!selectedConfigId}
                      tabIndex={0}
                      className={`pl-config-card ${!selectedConfigId ? 'is-selected' : ''}`}
                      onClick={() => setSelectedConfigId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedConfigId(null);
                        }
                      }}
                    >
                      <div className="pl-config-thumb">
                        <DonorImageThumb
                          vehicle={selectedVehicle}
                          entryPath={selectedVehicle.previewEntry}
                          alt="All Parts"
                          fallbackText="All"
                        />
                      </div>
                      <div className="pl-config-meta">
                        <div className="pl-config-name">All Vehicle Parts</div>
                        <div className="pl-config-sub">
                          {allLoadedParts.length > 0
                            ? `${allLoadedParts.length} parts`
                            : `${selectedVehicle.partCount} files`}
                        </div>
                      </div>
                    </div>
                    {selectedVehicle.configs.map((cfg) => (
                      <div
                        key={cfg.id}
                        role="option"
                        aria-selected={selectedConfigId === cfg.id}
                        tabIndex={0}
                        className={`pl-config-card ${selectedConfigId === cfg.id ? 'is-selected' : ''}`}
                        onClick={() => setSelectedConfigId(cfg.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedConfigId(cfg.id);
                          }
                        }}
                      >
                        <div className="pl-config-thumb">
                          <DonorImageThumb
                            vehicle={selectedVehicle}
                            entryPath={cfg.previewEntry}
                            alt={cfg.name}
                            fallbackText={cfg.drivetrain || 'Config'}
                          />
                        </div>
                        <div className="pl-config-meta">
                          <div className="pl-config-name">{cfg.name}</div>
                          <div className="pl-config-sub">
                            {[cfg.drivetrain, cfg.power ? `${cfg.power} hp` : '']
                              .filter(Boolean)
                              .join(' • ') || `${cfg.equippedPartKeys.length} parts`}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <>
                {(loadingVehicleParts || loadingAllParts) && (
                  <div className="pl-status-box">
                    <Spinner
                      size="sm"
                      label={
                        loadingAllParts
                          ? allPartsProgress
                            ? `Indexing donor vehicles (${allPartsProgress.done} / ${allPartsProgress.total})...`
                            : 'Indexing parts across all BeamNG donor vehicles...'
                          : `Indexing parts for ${selectedVehicle?.name || selectedVehicleId}...`
                      }
                    />
                  </div>
                )}

                {browseMode === 'vehicles' && selectedVehicle ? (
                  !loadingVehicleParts && (
                    <DonorSlotTree
                      vehicleId={selectedVehicle.id}
                      partsList={allLoadedParts}
                      selectedConfig={selectedConfig}
                      selectedPartId={selectedPart?.id || null}
                      onSelectPart={(p) => setSelectedPart(p)}
                      search={filters.search}
                    />
                  )
                ) : !loadingVehicleParts && !loadingAllParts && pagedParts.items.length === 0 ? (
                  <div className="pl-status-box">
                    <EmptyState
                      title={
                        allLoadedParts.length === 0
                          ? '0 parts loaded for this view'
                          : `0 of ${allLoadedParts.length} loaded parts match`
                      }
                      description={
                        allLoadedParts.length === 0
                          ? 'Click Refresh Index (or restart Electron if you just updated).'
                          : 'Active filters hid all parts.'
                      }
                      action={
                        allLoadedParts.length > 0 ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setFilters({ ...DEFAULT_FILTER_STATE });
                              setSelectedConfigId(null);
                            }}
                          >
                            Clear Filters
                          </Button>
                        ) : null
                      }
                    />
                  </div>
                ) : (
                  <div className="pl-part-list" role="listbox" aria-label="Parts list">
                    <div className="pl-part-header-row">
                      <span>Vehicle</span>
                      <span>Part</span>
                      <span className="pl-part-header-physics">3D / Physics</span>
                    </div>
                    {(() => {
                      const renderRow = (p) => {
                        const donorName = vehiclesById.get(p.vehicleId)?.name || p.vehicleId;
                        return (
                          <div
                            key={p.id}
                            role="option"
                            aria-selected={selectedPart?.id === p.id}
                            tabIndex={0}
                            className={`pl-part-row ${selectedPart?.id === p.id ? 'is-selected' : ''}`}
                            onClick={() => setSelectedPart(p)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedPart(p);
                              }
                            }}
                          >
                            <span className="pl-donor-pill" title={donorName}>
                              {donorName}
                            </span>
                            <div className="pl-part-row-main">
                              <div className="pl-part-row-name" title={`${p.name} (${p.partKey})`}>
                                {p.name}
                              </div>
                              <div
                                className="pl-part-row-sub"
                                title={`${p.slotType || '—'} • ${p.partKey}`}
                              >
                                {p.slotType || p.partKey}
                              </div>
                            </div>
                            <div className="pl-part-row-end">
                              {p.hasFlexbody && (
                                <span className="pl-3d-tag" title={p.flexbodyMeshes?.join(', ')}>
                                  3D
                                </span>
                              )}
                              <span className="pl-part-row-sub pl-part-row-sub--right">
                                {p.stats?.nodes || 0}n / {p.stats?.beams || 0}b
                              </span>
                            </div>
                          </div>
                        );
                      };

                      return pagedParts.items.map(renderRow);
                    })()}
                  </div>
                )}
              </>
            </>
          )}
        </div>

        {!(browseMode === 'vehicles' && selectedVehicle) && (
          <div className="pl-pagination">
            {(() => {
              const isVehGrid = browseMode === 'vehicles' && !selectedVehicle;
              const activePager = isVehGrid ? pagedVehicles : pagedParts;
              const nums = getPageNumbers(activePager.currentPage, activePager.totalPages);
              const total = activePager.totalItems || 0;
              const pageSizeVal = isVehGrid ? 24 : partsPageSize;
              const startIdx = total === 0 ? 0 : (activePager.currentPage - 1) * pageSizeVal + 1;
              const endIdx = Math.min(total, activePager.currentPage * pageSizeVal);
              return (
                <>
                  <span className="pl-pagination-info">
                    {total === 0 ? '0 items' : `${startIdx}–${endIdx} of ${total}`}
                  </span>
                  <div className="pl-pagination-pages">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={activePager.currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Prev
                    </Button>
                    {nums.map((n, idx) =>
                      n === '...' ? (
                        <span key={`el_${idx}`} className="pl-page-ellipsis">
                          …
                        </span>
                      ) : (
                        <Button
                          key={n}
                          variant={n === activePager.currentPage ? 'primary' : 'secondary'}
                          size="sm"
                          active={n === activePager.currentPage}
                          aria-current={n === activePager.currentPage ? 'page' : undefined}
                          onClick={() => setPage(n)}
                        >
                          {n}
                        </Button>
                      )
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={activePager.currentPage >= activePager.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </main>

      <div
        className={`pl-resizer-col ${isResizingRight ? 'is-dragging' : ''}`}
        onPointerDown={handleStartResizeRight}
        title="Drag to resize 3D Inspector"
      />

      {/* Right Inspector: Single Live 3D Workspace (active-only WebGL) + Compact Action Bar */}
      <aside className="pl-right" style={{ width: `${rightPaneWidth}px` }}>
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
            {onReattachViewport && (
              <button type="button" className="detached-banner-btn" onClick={onReattachViewport}>
                Reattach Viewport
              </button>
            )}
          </div>
        )}
        {isActive && !isViewportDetached && (
          <PartsLibraryInspector3D
            isActive={isActive}
            part={selectedPart}
            payload={partPayload}
            loading={loadingPart}
            offset={alignOffset}
            rotation={alignRotation}
            scale={alignScale}
            onChangeTransform={({ offset: nextOff, rotation: nextRot, scale: nextScale }) => {
              if (nextOff) setAlignOffset(nextOff);
              if (nextRot) setAlignRotation(nextRot);
              if (nextScale) setAlignScale(nextScale);
            }}
            activeVehicleRef={activeVehicleRef}
            viewportBg={viewportBg}
          />
        )}

        <div className="pl-inspector-body">
          {selectedPart ? (
            <>
              <div className="pl-inspector-head">
                <div className="pl-inspector-title-wrap">
                  <div className="pl-inspector-title">{selectedPart.name}</div>
                  <div className="pl-inspector-sub">
                    {selectedPart.vehicleId} • {selectedPart.stats.nodes}n /{' '}
                    {selectedPart.stats.beams}b
                    {partPayload?.resolvedFlexbodyMeshes?.length > 1
                      ? ` • ${partPayload.resolvedFlexbodyMeshes.length} meshes`
                      : ''}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={showTailorOptions}
                  onClick={() => setShowTailorOptions((v) => !v)}
                  title="Customize target partKey, slotType, node prefix, or .blend sync"
                >
                  {showTailorOptions ? 'Hide Options ▴' : 'Options ▾'}
                </Button>
              </div>

              <div className="pl-inspector-actions">
                <Button
                  variant="primary"
                  size="md"
                  disabled={!partPayload}
                  onClick={handleImportPart}
                >
                  {importSubtree && partPayload?.subtreeTree?.children?.length > 0
                    ? `Import Subtree (${selectedSubtreeKeys.length} parts)`
                    : 'Import into Project'}
                </Button>
              </div>

              {partPayload?.subtreeTree?.children?.length > 0 && (
                <div className="pl-subtree-panel">
                  <Checkbox
                    checked={importSubtree}
                    onChange={(checked) => setImportSubtree(checked)}
                    label={`Include child slot hierarchy (${Object.keys(partPayload.subtreeParts || {}).length} total parts)`}
                  />
                  {importSubtree && (
                    <div className="pl-subtree-list">
                      {(() => {
                        const rows = [];
                        const walk = (node, depth = 0) => {
                          rows.push({ node, depth });
                          for (const c of node.children || []) walk(c, depth + 1);
                        };
                        walk(partPayload.subtreeTree, 0);
                        return rows.map(({ node, depth }) => {
                          const isRoot = depth === 0;
                          const checked = isRoot || selectedSubtreeKeys.includes(node.partKey);
                          return (
                            <div
                              key={`${node.slotName}_${node.partKey}`}
                              className="pl-subtree-row"
                              style={{ paddingLeft: `${depth * 14 + 4}px` }}
                            >
                              <Checkbox
                                checked={checked}
                                disabled={isRoot}
                                onChange={(val) => {
                                  setSelectedSubtreeKeys((prev) =>
                                    val
                                      ? [...new Set([...prev, node.partKey])]
                                      : prev.filter((k) => k !== node.partKey)
                                  );
                                }}
                                label={`${node.slotName ? `${node.slotName}: ` : ''}${node.name}`}
                              />
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>
              )}

              {showTailorOptions && (
                <div className="pl-tailor-panel">
                  <div className="pl-offset-grid">
                    {['x', 'y', 'z'].map((axis) => (
                      <div key={axis} className="pl-field">
                        <label>{axis.toUpperCase()} Offset (m)</label>
                        <Input
                          type="number"
                          size="sm"
                          mono
                          step="0.01"
                          value={Number.isFinite(alignOffset[axis]) ? alignOffset[axis] : 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setAlignOffset((prev) => ({
                              ...prev,
                              [axis]: Number.isFinite(val) ? val : 0
                            }));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="pl-field">
                    <label>Target Part Key</label>
                    <Input
                      size="sm"
                      mono
                      value={newPartKey}
                      onChange={(e) => setNewPartKey(e.target.value)}
                    />
                  </div>
                  <div className="pl-field">
                    <label>Target slotType</label>
                    <Input
                      size="sm"
                      mono
                      value={targetSlotType}
                      onChange={(e) => setTargetSlotType(e.target.value)}
                    />
                  </div>
                  <div className="pl-field">
                    <label>Node Namespace Prefix</label>
                    <Input
                      size="sm"
                      mono
                      value={nodePrefix}
                      onChange={(e) => setNodePrefix(e.target.value)}
                    />
                  </div>
                  <div className="pl-field">
                    <label>Optional Project .blend Sync Path</label>
                    <Input
                      size="sm"
                      mono
                      value={blendPath}
                      onChange={(e) => setBlendPath(e.target.value)}
                      placeholder="C:\...\my_mod.blend (optional)"
                    />
                  </div>
                </div>
              )}

              {importStatus && (
                <ValidationBanner severity={importStatus.ok ? 'success' : 'error'}>
                  <div>{importStatus.msg}</div>
                  {importStatus.brokenMounts?.length > 0 && (
                    <div className="pl-broken-mounts">
                      Donor mount nodes to attach ({importStatus.brokenMounts.length}):{' '}
                      {importStatus.brokenMounts.slice(0, 12).join(', ')}
                      {importStatus.brokenMounts.length > 12 ? '…' : ''}
                    </div>
                  )}
                </ValidationBanner>
              )}
            </>
          ) : (
            <EmptyState
              title="No Part Selected"
              description="Select a part from the list to inspect in 3D, drag the gizmo to align over your mod, and import."
            />
          )}
        </div>
      </aside>
    </div>
  );
}
