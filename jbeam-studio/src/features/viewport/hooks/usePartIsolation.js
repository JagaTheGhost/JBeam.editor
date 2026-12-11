import { useState, useMemo, useCallback } from 'react';
import { resolveFlexbodyAssociations } from '../../jbeam/flexbodyUtils.js';
import {
  extractSymmetricBaseName,
  derivePartFamily,
  computeHideUnhideAllToggle
} from '../componentFamilyUtils.js';

/**
 * Manages 3-level Component Family & Flexbody isolation state,
 * part/family/file-group filtering, and matching DAE submesh resolution.
 */
export function usePartIsolation({ jbeamParts, meshStats, visualMeshManagerRef }) {
  // Distinct vibrant palette for Parts & Flexbodies coloring
  const PART_FLEXBODY_PALETTE = useMemo(
    () => [
      '#0099ff', // Azure Blue
      '#ff9900', // Azure Orange
      '#22c55e', // Emerald Green
      '#c084fc', // Lilac Purple
      '#eab308', // Amber Gold
      '#f43f5e', // Rose Coral
      '#00e5ff', // Vivid Cyan
      '#a855f7', // Violet
      '#10b981', // Mint
      '#f97316', // Tangerine
      '#ec4899', // Hot Pink
      '#38bdf8', // Sky Blue
      '#84cc16', // Lime
      '#e11d48' // Crimson
    ],
    []
  );

  // Flexbody Associations & Group Bindings
  const flexbodyAssociations = useMemo(() => {
    try {
      return resolveFlexbodyAssociations(jbeamParts, {
        daeSubmeshNames: visualMeshManagerRef.current?.submeshNames,
        submeshDetails: visualMeshManagerRef.current?.submeshDetails
      });
    } catch {
      return null;
    }
  }, [jbeamParts, meshStats]);

  // Scan parts and flexbody submeshes for 3D multi-color visualization & 3/4-level component hierarchy
  const partsAndFlexbodiesData = useMemo(() => {
    if (!jbeamParts || typeof jbeamParts !== 'object') {
      return {
        parts: [],
        families: [],
        fileGroups: [],
        meshColorMap: {},
        partFamilyMap: new Map(),
        partFileGroupMap: new Map()
      };
    }
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');
    const distinctFiles = new Set(
      partKeys.map((pk) => {
        const t = jbeamParts[pk]?.__tabTitle;
        return t ? String(t).replace(/\.jbeam$/i, '') : 'Active File';
      })
    );
    const hasMultipleFiles = distinctFiles.size > 1;

    const parts = [];
    const meshColorMap = {};
    const symBaseColorMap = new Map();
    const familyColorMap = new Map();
    const familyMap = new Map();
    const fileGroupMap = new Map();
    const partFamilyMap = new Map();
    const partFileGroupMap = new Map();

    partKeys.forEach((pKey) => {
      const part = jbeamParts[pKey] || {};
      const rawTabTitle = part.__tabTitle ? String(part.__tabTitle) : 'Active File';
      const fileGroupKey = rawTabTitle.replace(/\.jbeam$/i, '');
      partFileGroupMap.set(pKey, fileGroupKey);

      const rawFamilyKey = derivePartFamily(pKey, part);
      const scopedFamilyKey = hasMultipleFiles ? `${fileGroupKey}::${rawFamilyKey}` : rawFamilyKey;
      if (!familyColorMap.has(scopedFamilyKey)) {
        familyColorMap.set(
          scopedFamilyKey,
          PART_FLEXBODY_PALETTE[familyColorMap.size % PART_FLEXBODY_PALETTE.length]
        );
      }
      const partColor = familyColorMap.get(scopedFamilyKey);
      partFamilyMap.set(pKey, scopedFamilyKey);

      const flexbodies = [];
      const seenMeshes = new Set();

      // Extract flexbodies from part.flexbodies
      if (part.flexbodies) {
        const rows = Array.isArray(part.flexbodies)
          ? part.flexbodies
          : Object.values(part.flexbodies);
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const rawMesh = row.mesh || row['0'] || (Array.isArray(row) ? row[0] : null);
          if (rawMesh && typeof rawMesh === 'string' && rawMesh.toLowerCase() !== 'mesh') {
            const cleanMesh = rawMesh.replace(/^['"]|['"]$/g, '').trim();
            if (cleanMesh && !seenMeshes.has(cleanMesh)) {
              seenMeshes.add(cleanMesh);

              // Symmetric base name pairing: _FL and _FR map to the exact same base, receiving matching color
              const symBase = extractSymmetricBaseName(cleanMesh);
              if (!symBaseColorMap.has(symBase)) {
                const colorIdx = symBaseColorMap.size % PART_FLEXBODY_PALETTE.length;
                symBaseColorMap.set(symBase, PART_FLEXBODY_PALETTE[colorIdx]);
              }
              const flexColor = symBaseColorMap.get(symBase);
              meshColorMap[cleanMesh] = flexColor;

              // Extract submesh stats from Collada manager if available
              const daeStats = visualMeshManagerRef.current?.submeshDetails?.get(cleanMesh);
              const boundNodes = flexbodyAssociations?.getBoundNodesForMesh
                ? flexbodyAssociations.getBoundNodesForMesh(cleanMesh)
                : [];

              flexbodies.push({
                name: cleanMesh,
                color: flexColor,
                symBase,
                triangles: daeStats?.triangles || 0,
                vertices: daeStats?.vertices || 0,
                nodeCount: boundNodes.length
              });
            }
          }
        }
      }

      // If no explicit flexbodies found, also map part key
      if (flexbodies.length === 0) {
        meshColorMap[pKey] = partColor;
      }

      const nodeCount = part.nodes
        ? Array.isArray(part.nodes)
          ? part.nodes.length
          : Object.keys(part.nodes).length
        : 0;
      const beamCount = part.beams
        ? Array.isArray(part.beams)
          ? part.beams.length
          : Object.keys(part.beams).length
        : 0;

      const partObj = {
        key: pKey,
        name: part.information?.name || pKey,
        color: partColor,
        familyKey: scopedFamilyKey,
        familyName: rawFamilyKey,
        fileGroupKey,
        flexbodies,
        nodeCount,
        beamCount
      };
      parts.push(partObj);

      // Level 1 Family Aggregation (scoped by file when in Multi-Part mode)
      if (!familyMap.has(scopedFamilyKey)) {
        familyMap.set(scopedFamilyKey, {
          key: scopedFamilyKey,
          name: rawFamilyKey,
          fileGroupKey,
          color: partColor,
          variants: [],
          totalFlexbodies: 0,
          totalNodes: 0,
          totalBeams: 0
        });
      }
      const fam = familyMap.get(scopedFamilyKey);
      fam.variants.push(partObj);
      fam.totalFlexbodies += flexbodies.length;
      fam.totalNodes += nodeCount;
      fam.totalBeams += beamCount;

      // Level 0 File / Folder Aggregation (for Multi-Part view)
      if (!fileGroupMap.has(fileGroupKey)) {
        fileGroupMap.set(fileGroupKey, {
          key: fileGroupKey,
          title: rawTabTitle,
          color: part.__componentColor || partColor,
          isNonActive: Boolean(part.__isNonActive),
          familyKeys: new Set(),
          families: [],
          partKeys: [],
          totalFlexbodies: 0,
          totalNodes: 0,
          totalBeams: 0
        });
      }
      const fg = fileGroupMap.get(fileGroupKey);
      fg.partKeys.push(pKey);
      fg.totalFlexbodies += flexbodies.length;
      fg.totalNodes += nodeCount;
      fg.totalBeams += beamCount;
      if (!fg.familyKeys.has(scopedFamilyKey)) {
        fg.familyKeys.add(scopedFamilyKey);
        fg.families.push(fam);
      }
    });

    const families = Array.from(familyMap.values());
    const fileGroups = Array.from(fileGroupMap.values());
    return { parts, families, fileGroups, meshColorMap, partFamilyMap, partFileGroupMap };
  }, [jbeamParts, PART_FLEXBODY_PALETTE, flexbodyAssociations, meshStats]);

  // Synchronized Part & Flexbody Isolation State (cross-mode persistent)
  const [isolatedPartKeys, setIsolatedPartKeys] = useState(new Set());
  const [soloFileGroupKey, setSoloFileGroupKey] = useState(null);
  const [soloFamilyKey, setSoloFamilyKey] = useState(null);
  const [soloPartKey, setSoloPartKey] = useState(null);
  const [hiddenFlexbodyNames, setHiddenFlexbodyNames] = useState(new Set());
  const [soloFlexbodyName, setSoloFlexbodyName] = useState(null);
  const [expandedFileGroupKeys, setExpandedFileGroupKeys] = useState(new Set());
  const [expandedFamilyKeys, setExpandedFamilyKeys] = useState(new Set());
  const [expandedPartKeys, setExpandedPartKeys] = useState(new Set());
  const [explorerSearchQuery, setExplorerSearchQuery] = useState('');

  // Parts that contain the currently soloed flexbody
  const soloFlexbodyPartKeys = useMemo(() => {
    if (!soloFlexbodyName || !jbeamParts) return null;
    const matchingParts = new Set();
    const soloLower = soloFlexbodyName.toLowerCase();
    for (const [pk, part] of Object.entries(jbeamParts)) {
      if (pk === '__meta' || !part?.flexbodies) continue;
      const rows = Array.isArray(part.flexbodies)
        ? part.flexbodies
        : Object.values(part.flexbodies);
      for (const row of rows) {
        const rawMesh = row?.mesh || row?.['0'] || (Array.isArray(row) ? row[0] : null);
        if (typeof rawMesh === 'string') {
          const cleanMesh = rawMesh
            .replace(/^['"]|['"]$/g, '')
            .trim()
            .toLowerCase();
          if (cleanMesh === soloLower) {
            matchingParts.add(pk);
            break;
          }
        }
      }
    }
    return matchingParts;
  }, [soloFlexbodyName, jbeamParts]);

  const hasActiveIsolation = useMemo(() => {
    return (
      soloFileGroupKey !== null ||
      soloFamilyKey !== null ||
      soloPartKey !== null ||
      soloFlexbodyName !== null ||
      isolatedPartKeys.size > 0 ||
      hiddenFlexbodyNames.size > 0
    );
  }, [
    soloFileGroupKey,
    soloFamilyKey,
    soloPartKey,
    soloFlexbodyName,
    isolatedPartKeys,
    hiddenFlexbodyNames
  ]);

  const clearAllIsolation = useCallback(() => {
    setIsolatedPartKeys(new Set());
    setSoloFileGroupKey(null);
    setSoloFamilyKey(null);
    setSoloPartKey(null);
    setHiddenFlexbodyNames(new Set());
    setSoloFlexbodyName(null);
  }, []);

  const toggleHideUnhideAll = useCallback(() => {
    const allKeys = (partsAndFlexbodiesData?.parts || []).map((p) => p.key);
    const { newIsolatedKeys } = computeHideUnhideAllToggle(hasActiveIsolation, allKeys);
    setIsolatedPartKeys(newIsolatedKeys);
    setSoloFileGroupKey(null);
    setSoloFamilyKey(null);
    setSoloPartKey(null);
    setSoloFlexbodyName(null);
    setHiddenFlexbodyNames(new Set());
  }, [hasActiveIsolation, partsAndFlexbodiesData]);

  // Check if a part is visible under active file, family, part, or flexbody isolation
  const isPartVisible = useCallback(
    (pk) => {
      if (jbeamParts?.[pk]?.__hidden) return false;
      if (soloPartKey) return pk === soloPartKey;
      if (soloFileGroupKey) {
        const fgKey = partsAndFlexbodiesData?.partFileGroupMap?.get(pk);
        if (fgKey !== soloFileGroupKey) return false;
      }
      if (soloFamilyKey) {
        const famKey = partsAndFlexbodiesData?.partFamilyMap?.get(pk);
        if (famKey !== soloFamilyKey) return false;
      }
      if (soloFlexbodyName && soloFlexbodyPartKeys) {
        if (!soloFlexbodyPartKeys.has(pk)) return false;
      }
      return !isolatedPartKeys.has(pk);
    },
    [
      soloPartKey,
      soloFileGroupKey,
      soloFamilyKey,
      soloFlexbodyName,
      soloFlexbodyPartKeys,
      partsAndFlexbodiesData,
      isolatedPartKeys
    ]
  );

  const toggleFileGroupVisibility = useCallback(
    (fileGroupKey) => {
      const fg = partsAndFlexbodiesData?.fileGroups?.find((g) => g.key === fileGroupKey);
      if (!fg) return;
      setIsolatedPartKeys((prev) => {
        const next = new Set(prev);
        const allHidden = fg.partKeys.every((k) => next.has(k));
        if (allHidden) {
          fg.partKeys.forEach((k) => next.delete(k));
        } else {
          fg.partKeys.forEach((k) => next.add(k));
        }
        return next;
      });
      setSoloFileGroupKey((prev) => (prev === fileGroupKey ? null : prev));
    },
    [partsAndFlexbodiesData]
  );

  const toggleSoloFileGroup = useCallback((fileGroupKey) => {
    setSoloFileGroupKey((prev) => (prev === fileGroupKey ? null : fileGroupKey));
    setSoloFamilyKey(null);
    setSoloPartKey(null);
    setSoloFlexbodyName(null);
  }, []);

  const toggleExpandFileGroup = useCallback((fileGroupKey) => {
    setExpandedFileGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(fileGroupKey)) next.delete(fileGroupKey);
      else next.add(fileGroupKey);
      return next;
    });
  }, []);

  const toggleFamilyVisibility = useCallback(
    (familyKey) => {
      const fam = partsAndFlexbodiesData?.families?.find((f) => f.key === familyKey);
      if (!fam) return;
      const variantKeys = fam.variants.map((v) => v.key);
      setIsolatedPartKeys((prev) => {
        const next = new Set(prev);
        const allHidden = variantKeys.every((k) => next.has(k));
        if (allHidden) {
          variantKeys.forEach((k) => next.delete(k));
        } else {
          variantKeys.forEach((k) => next.add(k));
        }
        return next;
      });
      setSoloFamilyKey((prev) => (prev === familyKey ? null : prev));
    },
    [partsAndFlexbodiesData]
  );

  const toggleSoloFamily = useCallback((familyKey) => {
    setSoloFamilyKey((prev) => (prev === familyKey ? null : familyKey));
    setSoloFileGroupKey(null);
    setSoloPartKey(null);
    setSoloFlexbodyName(null);
  }, []);

  const toggleExpandFamily = useCallback((familyKey) => {
    setExpandedFamilyKeys((prev) => {
      const next = new Set(prev);
      if (next.has(familyKey)) next.delete(familyKey);
      else next.add(familyKey);
      return next;
    });
  }, []);

  const togglePartVisibility = useCallback((partKey) => {
    setIsolatedPartKeys((prev) => {
      const next = new Set(prev);
      if (next.has(partKey)) next.delete(partKey);
      else next.add(partKey);
      return next;
    });
    setSoloPartKey((prev) => (prev === partKey ? null : prev));
  }, []);

  const toggleSoloPart = useCallback((partKey) => {
    setSoloPartKey((prev) => (prev === partKey ? null : partKey));
    setSoloFamilyKey(null);
    setSoloFlexbodyName(null);
  }, []);

  const toggleFlexbodyVisibility = useCallback((meshName) => {
    setHiddenFlexbodyNames((prev) => {
      const next = new Set(prev);
      if (next.has(meshName)) next.delete(meshName);
      else next.add(meshName);
      return next;
    });
    setSoloFlexbodyName((prev) => (prev === meshName ? null : prev));
  }, []);

  const toggleSoloFlexbody = useCallback((meshName) => {
    setSoloFlexbodyName((prev) => (prev === meshName ? null : meshName));
    setSoloFamilyKey(null);
    setSoloPartKey(null);
  }, []);

  const toggleExpandPart = useCallback((partKey) => {
    setExpandedPartKeys((prev) => {
      const next = new Set(prev);
      if (next.has(partKey)) next.delete(partKey);
      else next.add(partKey);
      return next;
    });
  }, []);

  // Filtered file groups & families for the Multi-Part / Single-Part Explorer
  const filteredFileGroups = useMemo(() => {
    const groups = partsAndFlexbodiesData?.fileGroups || [];
    const q = explorerSearchQuery.trim().toLowerCase();
    if (!q) return groups;

    return groups
      .map((fg) => {
        const fgMatches =
          fg.key.toLowerCase().includes(q) || (fg.title && fg.title.toLowerCase().includes(q));
        if (fgMatches) return fg;
        const matchedFams = fg.families
          .map((fam) => {
            const famMatches =
              fam.name.toLowerCase().includes(q) || fam.key.toLowerCase().includes(q);
            if (famMatches) return fam;
            const matchedVariants = fam.variants
              .map((variant) => {
                const variantMatches =
                  variant.key.toLowerCase().includes(q) ||
                  (variant.name && variant.name.toLowerCase().includes(q));
                const matchedFbs = (variant.flexbodies || []).filter((fb) => {
                  const fbName = typeof fb === 'string' ? fb : fb.name;
                  return fbName.toLowerCase().includes(q);
                });
                if (variantMatches) return variant;
                if (matchedFbs.length > 0) return { ...variant, flexbodies: matchedFbs };
                return null;
              })
              .filter(Boolean);
            if (matchedVariants.length > 0) return { ...fam, variants: matchedVariants };
            return null;
          })
          .filter(Boolean);
        if (matchedFams.length > 0) return { ...fg, families: matchedFams };
        return null;
      })
      .filter(Boolean);
  }, [partsAndFlexbodiesData, explorerSearchQuery]);

  // Filtered families, parts, and flexbodies for the 3-level Explorer search
  const filteredFamilies = useMemo(() => {
    return filteredFileGroups.flatMap((fg) => fg.families || []);
  }, [filteredFileGroups]);

  const totalFilteredVariants = useMemo(() => {
    return filteredFamilies.reduce((sum, f) => sum + (f.variants?.length || 0), 0);
  }, [filteredFamilies]);

  const totalFilteredFlexbodies = useMemo(() => {
    return filteredFamilies.reduce((sum, f) => {
      return sum + (f.variants || []).reduce((vSum, v) => vSum + (v.flexbodies?.length || 0), 0);
    }, 0);
  }, [filteredFamilies]);

  // Extract submesh candidate names from active JBeam part(s), flexbodies, and props (filtered by isolation)
  const activeMatchingMeshNames = useMemo(() => {
    const names = new Set();
    if (!jbeamParts) return names;
    const partKeys = Object.keys(jbeamParts).filter((k) => k !== '__meta');

    for (const pKey of partKeys) {
      if (jbeamParts[pKey]?.__hidden) continue;
      if (hasActiveIsolation && !isPartVisible(pKey)) continue;

      const part = jbeamParts[pKey];
      if (!part) continue;

      let declaredExplicitMesh = false;

      // 1. Extract from flexbodies table
      if (part.flexbodies) {
        const rows = Array.isArray(part.flexbodies)
          ? part.flexbodies
          : Object.values(part.flexbodies);
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const rawMesh = row.mesh || row['0'] || (Array.isArray(row) ? row[0] : null);
          if (rawMesh && typeof rawMesh === 'string' && rawMesh.toLowerCase() !== 'mesh') {
            const clean = rawMesh.replace(/^['"]|['"]$/g, '').trim();
            if (clean) {
              names.add(clean.toLowerCase());
              declaredExplicitMesh = true;
            }
          }
        }
      }

      // 2. Extract from props table (steering wheel, lights, gauges, mirrors)
      if (part.props) {
        const rows = Array.isArray(part.props) ? part.props : Object.values(part.props);
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const rawMesh = row.mesh || row['0'] || (Array.isArray(row) ? row[0] : null);
          if (rawMesh && typeof rawMesh === 'string' && rawMesh.toLowerCase() !== 'mesh') {
            const clean = rawMesh.replace(/^['"]|['"]$/g, '').trim();
            if (clean) {
              names.add(clean.toLowerCase());
              declaredExplicitMesh = true;
            }
          }
        }
      }

      // 3. Fallback: only if part has NO flexbodies and NO props declared, allow partName
      // (Never allow generic root chassis/model names like 'percheron', 'untitled', 'document')
      if (!declaredExplicitMesh && pKey && pKey.length >= 3) {
        const lowerKey = pKey.toLowerCase();
        if (
          lowerKey !== 'main' &&
          lowerKey !== 'vehicle' &&
          lowerKey !== 'percheron' &&
          lowerKey !== 'untitled' &&
          lowerKey !== 'document'
        ) {
          if (visualMeshManagerRef.current?.hasSubmesh(lowerKey)) {
            names.add(lowerKey);
          }
        }
      }
    }
    return names;
  }, [jbeamParts, hasActiveIsolation, isPartVisible, meshStats]);

  // Tracks whether the loaded JBeam parts declare any flexbody or prop meshes at all (even if currently hidden)
  const jbeamDefinesFlexbodies = useMemo(() => {
    if (!jbeamParts) return false;
    for (const pKey of Object.keys(jbeamParts).filter((k) => k !== '__meta')) {
      const part = jbeamParts[pKey];
      if (!part) continue;
      for (const table of [part.flexbodies, part.props]) {
        if (!table) continue;
        const rows = Array.isArray(table) ? table : Object.values(table);
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const rawMesh = row.mesh || row['0'] || (Array.isArray(row) ? row[0] : null);
          if (
            rawMesh &&
            typeof rawMesh === 'string' &&
            rawMesh.toLowerCase() !== 'mesh' &&
            rawMesh.replace(/^['"]|['"]$/g, '').trim()
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }, [jbeamParts]);

  return {
    PART_FLEXBODY_PALETTE,
    flexbodyAssociations,
    partsAndFlexbodiesData,
    isolatedPartKeys,
    setIsolatedPartKeys,
    soloFileGroupKey,
    setSoloFileGroupKey,
    soloFamilyKey,
    setSoloFamilyKey,
    soloPartKey,
    setSoloPartKey,
    hiddenFlexbodyNames,
    setHiddenFlexbodyNames,
    soloFlexbodyName,
    setSoloFlexbodyName,
    expandedFileGroupKeys,
    setExpandedFileGroupKeys,
    expandedFamilyKeys,
    setExpandedFamilyKeys,
    expandedPartKeys,
    setExpandedPartKeys,
    explorerSearchQuery,
    setExplorerSearchQuery,
    soloFlexbodyPartKeys,
    hasActiveIsolation,
    clearAllIsolation,
    toggleHideUnhideAll,
    isPartVisible,
    toggleFileGroupVisibility,
    toggleSoloFileGroup,
    toggleExpandFileGroup,
    toggleFamilyVisibility,
    toggleSoloFamily,
    toggleExpandFamily,
    togglePartVisibility,
    toggleSoloPart,
    toggleFlexbodyVisibility,
    toggleSoloFlexbody,
    toggleExpandPart,
    filteredFileGroups,
    filteredFamilies,
    totalFilteredVariants,
    totalFilteredFlexbodies,
    activeMatchingMeshNames,
    jbeamDefinesFlexbodies
  };
}
