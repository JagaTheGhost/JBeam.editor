import { useState, useCallback, useMemo, useEffect } from 'react';

/**
 * Manages Collada (.dae) visual mesh discovery, loading, submesh spawning,
 * opacity/wireframe controls, and highlighting for the 3D viewport.
 */
export function useDaeMeshManager({
  workspacePath,
  workspaceFiles,
  setWorkspaceFiles,
  layoutMode,
  setLayoutMode,
  setRightTab,
  openSpecialTab
}) {
  const [visualMeshDaeText, setVisualMeshDaeText] = useState(null);
  const [visualMeshName, setVisualMeshName] = useState(null);
  const [highlightedSubmesh, setHighlightedSubmesh] = useState(null);
  const [hoveredSubmesh, setHoveredSubmesh] = useState(null);
  const [visualMeshSubnames, setVisualMeshSubnames] = useState([]);
  const [visualMeshSubmeshDetails, setVisualMeshSubmeshDetails] = useState({});
  const [spawnedMeshNames, setSpawnedMeshNames] = useState(new Set());
  const [selectedDaePath, setSelectedDaePath] = useState('');
  const [meshOpacity, setMeshOpacity] = useState(0.45);
  const [meshWireframe, setMeshWireframe] = useState(false);
  const [isLoadingMesh, setIsLoadingMesh] = useState(false);
  const [loadingMeshName, setLoadingMeshName] = useState('');

  const handleToggleSpawnMesh = useCallback((meshNameOrList) => {
    setSpawnedMeshNames((prev) => {
      const next = new Set(prev);
      if (Array.isArray(meshNameOrList)) {
        const allSpawned = meshNameOrList.length > 0 && meshNameOrList.every((n) => next.has(n));
        if (allSpawned) {
          meshNameOrList.forEach((n) => next.delete(n));
        } else {
          meshNameOrList.forEach((n) => next.add(n));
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
    setSpawnedMeshNames(new Set(names));
  }, []);

  const handleLoadDaeContent = useCallback(
    (daeText, fileName = 'vehicle.dae') => {
      setVisualMeshDaeText(daeText);
      setVisualMeshName(fileName);
      setHoveredSubmesh(null);
      if (layoutMode === 'code') {
        setLayoutMode('hybrid');
      }
    },
    [layoutMode, setLayoutMode]
  );

  const handleUnloadDae = useCallback(() => {
    setVisualMeshDaeText(null);
    setVisualMeshName(null);
    setHighlightedSubmesh(null);
    setHoveredSubmesh(null);
    setVisualMeshSubnames([]);
    setVisualMeshSubmeshDetails({});
    setSpawnedMeshNames(new Set());
    setSelectedDaePath('__none__');
  }, []);

  const handleHighlightSubmesh = useCallback(
    (meshName) => {
      setHighlightedSubmesh((prev) => (prev === meshName ? null : meshName));
      if (meshName) {
        setRightTab('inspector');
      }
    },
    [setRightTab]
  );

  const handleUploadDaeFile = useCallback(
    async (daeText, fileName) => {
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
        setWorkspaceFiles((prev) => [
          ...(prev || []).filter((f) => f.name !== fileName),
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
    },
    [workspacePath, setWorkspaceFiles, handleLoadDaeContent, openSpecialTab]
  );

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
    setIsLoadingMesh(true);
    setLoadingMeshName(`${discoveredDaeFiles.length} project models`);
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
    } finally {
      setIsLoadingMesh(false);
      setLoadingMeshName('');
    }
  }, [discoveredDaeFiles, layoutMode, setLayoutMode]);

  const handleSelectDiscoveredDae = useCallback(
    async (daePath) => {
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
      const fileName = daePath.split(/[\\/]/).pop();
      setIsLoadingMesh(true);
      setLoadingMeshName(fileName || '3D mesh');
      try {
        const matched = (discoveredDaeFiles || []).find(
          (d) => d.path === daePath || d.name === daePath || d.name === fileName
        );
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
      } finally {
        setIsLoadingMesh(false);
        setLoadingMeshName('');
      }
    },
    [discoveredDaeFiles, handleLoadDaeContent, handleUnloadDae, handleSelectAllDiscoveredDae]
  );

  // Auto-select and load discovered DAE files in workspace on initial load
  useEffect(() => {
    if (selectedDaePath === '__none__') return;
    if (
      discoveredDaeFiles &&
      discoveredDaeFiles.length > 0 &&
      !visualMeshDaeText &&
      !selectedDaePath
    ) {
      if (discoveredDaeFiles.length > 1 && window.jbeamAPI?.readFile) {
        setSelectedDaePath('__all__');
        handleSelectAllDiscoveredDae();
      } else {
        const daePath = discoveredDaeFiles[0].path;
        handleSelectDiscoveredDae(daePath);
      }
    }
  }, [
    discoveredDaeFiles,
    visualMeshDaeText,
    selectedDaePath,
    handleSelectDiscoveredDae,
    handleSelectAllDiscoveredDae
  ]);

  return {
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
  };
}
