import { useRef, useCallback, useEffect } from 'react';
import { registerJBeamLanguage, setSymmetryGetter } from '../jbeam/monacoJBeam.js';
import { resolveHoveredJBeamElement, resolveElementsInLineRange } from '../jbeam/hoverProvider.js';

/**
 * Manages Monaco Editor lifecycle, cursor/selection sync to 3D & Inspector,
 * live code-hover focus, and editor content change recording.
 */
export function useMonacoController({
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
  setScrollTopLine = null,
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
}) {
  const monacoDisposablesRef = useRef([]);
  const monacoHoverRafRef = useRef(0);

  useEffect(() => {
    return () => {
      if (monacoHoverRafRef.current) {
        cancelAnimationFrame(monacoHoverRafRef.current);
        monacoHoverRafRef.current = 0;
      }
      for (const d of monacoDisposablesRef.current) {
        try {
          d?.dispose?.();
        } catch (_) {}
      }
      monacoDisposablesRef.current = [];
    };
  }, []);

  const handleEditorWillMount = useCallback((monaco) => {
    registerJBeamLanguage(monaco);
  }, []);

  const handleEditorDidMount = useCallback(
    (editor, monaco) => {
      editorRef.current = editor;
      monacoRef.current = monaco;
      setSymmetryGetter(() => symmetryEnabledRef.current);

      for (const d of monacoDisposablesRef.current) {
        try {
          d?.dispose?.();
        } catch (_) {}
      }
      monacoDisposablesRef.current = [];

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
              const pName =
                el.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
              let resolvedBeam = el.beamData;
              if (!resolvedBeam && validationResultRef.current?.parts?.[pName]?.beams) {
                const partBeams = validationResultRef.current.parts[pName].beams;
                if (el.beamKey && partBeams[el.beamKey]) {
                  resolvedBeam = partBeams[el.beamKey];
                } else if (el.id1 && el.id2) {
                  for (const b of Object.values(partBeams)) {
                    if (
                      (b['id1:'] === el.id1 && b['id2:'] === el.id2) ||
                      (b['id1:'] === el.id2 && b['id2:'] === el.id1)
                    ) {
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
              const pName =
                el.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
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
          const res = resolveElementsInLineRange(
            model,
            startLine,
            endLine,
            validationResultRef.current
          );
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
            const nodeIds = mergedResolved.nodes.map((n) => n.id);
            setSelectedNodeId(nodeIds[0]);
            setMultiSelectedNodes(nodeIds);
            setSelectedBeamInfo(null);
            setSelectedSurfaceInfo(null);
          } else if (mergedResolved.beams.length > 0) {
            const b = mergedResolved.beams[0];
            const pName =
              b.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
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
            const pName =
              t.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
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
            const pName =
              q.partName || Object.keys(validationResultRef.current?.parts || {})[0] || 'main';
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
          const element = resolveHoveredJBeamElement(
            model,
            pos.lineNumber,
            pos.column,
            validationResultRef.current
          );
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

      const syncScrollAndSticky = () => {
        if (!setScrollTopLine) return;
        const topLine = editor.getVisibleRanges?.()?.[0]?.startLineNumber;
        const stickyEl = editor.getDomNode?.()?.querySelector('.sticky-widget');
        const stickyHeight = stickyEl ? stickyEl.offsetHeight : 0;
        const layout = editor.getLayoutInfo?.();
        const lineHeight =
          monaco?.editor?.EditorOption?.lineHeight !== undefined
            ? editor.getOption(monaco.editor.EditorOption.lineHeight)
            : 19;
        const fontSize =
          monaco?.editor?.EditorOption?.fontSize !== undefined
            ? editor.getOption(monaco.editor.EditorOption.fontSize)
            : 13;
        if (typeof topLine === 'number' && topLine >= 1) {
          setScrollTopLine({
            line: topLine,
            stickyHeight,
            lineNumbersLeft: layout?.lineNumbersLeft ?? 0,
            lineNumbersWidth: layout?.lineNumbersWidth ?? 40,
            contentLeft: layout?.contentLeft ?? 60,
            contentWidth: layout?.contentWidth ?? 400,
            lineHeight,
            fontSize
          });
        }
      };

      const scrollDisposable = setScrollTopLine
        ? editor.onDidScrollChange(syncScrollAndSticky)
        : null;
      const layoutDisposable = setScrollTopLine
        ? editor.onDidLayoutChange(syncScrollAndSticky)
        : null;

      if (setScrollTopLine) {
        requestAnimationFrame(syncScrollAndSticky);
      }

      monacoDisposablesRef.current = [
        selDisposable,
        moveDisposable,
        leaveDisposable,
        scrollDisposable,
        layoutDisposable
      ].filter(Boolean);

      if (activeTab) {
        runValidation(activeTab.content, activeTab.filePath || activeTab.title);
      }
    },
    [
      editorRef,
      monacoRef,
      symmetryEnabledRef,
      isSelectingFromViewportRef,
      validationResultRef,
      activeTab,
      runValidation,
      setCursorPos,
      setScrollTopLine,
      setCodeSelectedElements,
      setCodeHoveredElement,
      setSelectedNodeId,
      setMultiSelectedNodes,
      setSelectedBeamInfo,
      setSelectedSurfaceInfo,
      setRightSidebarOpen,
      setRightTab
    ]
  );

  const handleEditorChange = useCallback(
    (newContent) => {
      if (newContent === undefined) return;
      const curId = activeTabIdRef.current || activeTabId;
      const curTabs = tabsRef.current || tabs || [];
      const target = curTabs.find((t) => t.id === curId);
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

      const updatedTabs = curTabs.map((tab) =>
        tab.id === curId ? { ...tab, content: newContent, isDirty: true } : tab
      );
      if (tabsRef.current) tabsRef.current = updatedTabs;
      setTabs(updatedTabs);
    },
    [
      activeTabId,
      activeTabIdRef,
      tabs,
      tabsRef,
      setTabs,
      isApplyingHistoryRef,
      historyManagerRef,
      bumpHistoryVersion
    ]
  );

  return {
    monacoDisposablesRef,
    monacoHoverRafRef,
    handleEditorWillMount,
    handleEditorDidMount,
    handleEditorChange
  };
}
