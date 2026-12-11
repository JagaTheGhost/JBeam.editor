import { useState, useRef, useEffect, useCallback, startTransition } from 'react';
import { validateJBeamDocument } from '../features/jbeam/jbeamValidator.js';
import { decodeWithMeta } from '../features/jbeam/sjsonParser.js';

/**
 * Manages debounced JBeam document validation (including cross-tab node resolution)
 * and Monaco editor diagnostic markers.
 */
export function useJBeamValidation({
  tabs,
  activeTab,
  activeTabId,
  activeTabRef,
  workspaceIndex,
  compositeVehicleParts,
  visualMeshSubnames,
  visualMeshName,
  strictValidation,
  editorRef,
  monacoRef
}) {
  const [validationResult, setValidationResult] = useState({
    isValid: true,
    problems: [],
    parts: {}
  });
  const validationResultRef = useRef(validationResult);
  const debounceTimerRef = useRef(null);
  const bgDecodedCacheRef = useRef(new Map());
  const activeValidationCacheRef = useRef(new Map());
  const lastTabIdRef = useRef(null);

  useEffect(() => {
    validationResultRef.current = validationResult;
  }, [validationResult]);

  // Evict closed tabs from validation caches so detached dataBundles do not accumulate
  useEffect(() => {
    const liveIds = new Set((tabs || []).map((t) => t.id));
    for (const k of bgDecodedCacheRef.current.keys()) {
      if (!liveIds.has(k)) bgDecodedCacheRef.current.delete(k);
    }
    for (const k of activeValidationCacheRef.current.keys()) {
      if (!liveIds.has(k)) activeValidationCacheRef.current.delete(k);
    }
  }, [tabs]);

  const runValidation = useCallback(
    (content, filePath = 'document.jbeam') => {
      const curId = activeTabRef.current?.id || activeTabId;
      const bgSig =
        tabs && tabs.length > 1
          ? tabs
              .filter((t) => t.id !== curId)
              .map((t) => `${t.id}:${t.content?.length || 0}`)
              .join('|')
          : '';
      const cachedVal = curId ? activeValidationCacheRef.current.get(curId) : null;
      if (
        cachedVal &&
        cachedVal.content === content &&
        cachedVal.filePath === filePath &&
        cachedVal.workspaceIndex === workspaceIndex &&
        cachedVal.compositeVehicleParts === compositeVehicleParts &&
        cachedVal.visualMeshSubnames === visualMeshSubnames &&
        cachedVal.visualMeshName === visualMeshName &&
        cachedVal.strictValidation === Boolean(strictValidation) &&
        cachedVal.bgSig === bgSig
      ) {
        const res = cachedVal.result;
        validationResultRef.current = res;
        startTransition(() => {
          setValidationResult(res);
        });
        if (monacoRef.current && editorRef.current) {
          const model = editorRef.current.getModel();
          if (model) {
            const markers = (res.problems || []).map((p) => {
              let severity = monacoRef.current.MarkerSeverity.Warning;
              if (p.severity === 'error') severity = monacoRef.current.MarkerSeverity.Error;
              else if (p.severity === 'info') severity = monacoRef.current.MarkerSeverity.Info;
              return {
                severity,
                message: p.message,
                startLineNumber: p.line || 1,
                startColumn: p.column || 1,
                endLineNumber: p.endLine || p.line || 1,
                endColumn: p.endColumn || p.column + 5 || 5
              };
            });
            monacoRef.current.editor.setModelMarkers(model, 'jbeam-validator', markers);
          }
        }
        return;
      }

      const openTabsNodes = {};
      if (tabs && tabs.length > 1) {
        for (const t of tabs) {
          if (t.id === curId || !t.content || typeof t.content !== 'string') continue;
          try {
            const cached = bgDecodedCacheRef.current.get(t.id);
            let tabNodes = cached && cached.content === t.content ? cached.nodes : null;
            if (!tabNodes) {
              tabNodes = {};
              const parsed = decodeWithMeta(t.content, t.filePath || t.title, false);
              if (parsed?.data) {
                for (const pKey of Object.keys(parsed.data).filter((k) => k !== '__meta')) {
                  const p = parsed.data[pKey];
                  if (p?.nodes) {
                    const nRows = Array.isArray(p.nodes) ? p.nodes : Object.values(p.nodes);
                    for (const r of nRows) {
                      if (!r || typeof r !== 'object') continue;
                      const nid = r.id || r['0'] || (Array.isArray(r) ? r[0] : null);
                      if (nid && typeof nid === 'string' && nid.toLowerCase() !== 'id') {
                        tabNodes[nid] = {
                          partName: pKey,
                          tabTitle: t.title,
                          nodeId: nid
                        };
                      }
                    }
                  }
                }
              }
              bgDecodedCacheRef.current.set(t.id, { content: t.content, nodes: tabNodes });
            }
            Object.assign(openTabsNodes, tabNodes);
          } catch (_) {
            // Ignore unparseable background tabs
          }
        }
      }

      let assembledNodes = compositeVehicleParts?.nodes;
      if (!assembledNodes && compositeVehicleParts && typeof compositeVehicleParts === 'object') {
        assembledNodes = {};
        for (const pKey of Object.keys(compositeVehicleParts)) {
          if (pKey === '__meta') continue;
          const pNodes = compositeVehicleParts[pKey]?.nodes;
          if (pNodes && typeof pNodes === 'object') {
            for (const nk of Object.keys(pNodes)) {
              if (nk === '__meta') continue;
              const nObj = pNodes[nk];
              if (nObj && typeof nObj === 'object') {
                assembledNodes[nk] = nObj.partOrigin
                  ? nObj
                  : { ...nObj, partOrigin: nObj.__partName || pKey };
              }
            }
          }
        }
      }

      const res = validateJBeamDocument(content, filePath, {
        workspaceIndex,
        assembledNodes,
        compositeVehicleParts,
        daeSubmeshNames: visualMeshSubnames,
        daeFileName: visualMeshName,
        openTabsNodes,
        strictReferences: Boolean(strictValidation)
      });
      if (curId) {
        activeValidationCacheRef.current.set(curId, {
          content,
          filePath,
          workspaceIndex,
          compositeVehicleParts,
          visualMeshSubnames,
          visualMeshName,
          strictValidation: Boolean(strictValidation),
          bgSig,
          result: res
        });
      }
      validationResultRef.current = res;
      startTransition(() => {
        setValidationResult(res);
      });

      if (monacoRef.current && editorRef.current) {
        const model = editorRef.current.getModel();
        if (model) {
          const markers = (res.problems || []).map((p) => {
            let severity = monacoRef.current.MarkerSeverity.Warning;
            if (p.severity === 'error') severity = monacoRef.current.MarkerSeverity.Error;
            else if (p.severity === 'info') severity = monacoRef.current.MarkerSeverity.Info;

            return {
              severity,
              message: p.message,
              startLineNumber: p.line || 1,
              startColumn: p.column || 1,
              endLineNumber: p.endLine || p.line || 1,
              endColumn: p.endColumn || p.column + 5 || 5
            };
          });
          monacoRef.current.editor.setModelMarkers(model, 'jbeam-validator', markers);
        }
      }
    },
    [
      tabs,
      activeTabId,
      activeTabRef,
      workspaceIndex,
      compositeVehicleParts,
      visualMeshSubnames,
      visualMeshName,
      strictValidation,
      editorRef,
      monacoRef
    ]
  );

  useEffect(() => {
    if (activeTab) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      const switchedTab = lastTabIdRef.current !== activeTab.id;
      lastTabIdRef.current = activeTab.id;
      if (switchedTab) {
        runValidation(activeTab.content, activeTab.filePath || activeTab.title);
      } else {
        debounceTimerRef.current = setTimeout(() => {
          runValidation(activeTab.content, activeTab.filePath || activeTab.title);
        }, 200);
      }
    } else {
      lastTabIdRef.current = null;
      setValidationResult({ isValid: true, problems: [], parts: {} });
    }
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [activeTab?.id, activeTab?.content, activeTab?.filePath, runValidation]);

  return {
    validationResult,
    setValidationResult,
    validationResultRef,
    runValidation
  };
}
