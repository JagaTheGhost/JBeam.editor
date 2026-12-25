/**
 * JBeam Studio - Independent Mechanical Code Viewer & Editor
 *
 * Completely decoupled from JBeam workspace's active tab:
 *   - Automatically lists & defaults to the vehicle's active mechanical files
 *     (Engine, Transmission, Differentials, Suspension, Hydros, Brakes).
 *   - Syncs live edits back to open file buffers without altering JBeam tabs.
 *   - Scrolls directly to revealed devices, properties, or sections when clicked.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { JBEAM_LANGUAGE_ID } from '../jbeam/monacoJBeam.js';
import { SaveIcon, CodeIcon, ChevronDownIcon } from '../../components/Icons.jsx';
import { Button, CustomSelect, EmptyState, Spinner } from '../../components/ui';

export function MechanicalCodeViewer({
  overview = null,
  targetParts = null,
  selectedFilePath = null,
  onSelectFilePath = null,
  revealTarget = null, // { filePath, lineNumber, searchToken, seq }
  tabs = [],
  readPartFileContent = null,
  onChangeFileText = null,
  onSaveFilePath = null,
  onBeforeMount = null,
  collapsed = false,
  onToggleCollapse = null
}) {
  const editorRef = useRef(null);
  const [diskTextCache, setDiskTextCache] = useState({});
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  // Discover all mechanical files from overview & current targetParts
  const mechanicalFiles = useMemo(() => {
    const map = new Map();
    const addPath = (fp, role) => {
      if (!fp || typeof fp !== 'string') return;
      const norm = fp.replace(/\\/g, '/').toLowerCase();
      if (!map.has(norm)) {
        map.set(norm, {
          filePath: fp,
          fileName: fp.split(/[\\/]/).pop() || fp,
          role
        });
      }
    };

    if (overview) {
      for (const dev of overview.devicesList || []) {
        if (dev.filePath) addPath(dev.filePath, dev.category || 'powertrain');
      }
      for (const pt of overview.powertrainPartsList || []) {
        if (pt.filePath) addPath(pt.filePath, 'powertrain part');
      }
      for (const sp of overview.suspensionPartsList || []) {
        if (sp.filePath) addPath(sp.filePath, sp.isBrakeOrWheel ? 'brakes/wheels' : 'suspension');
      }
      for (const h of overview.hydrosList || []) {
        if (h.filePath) addPath(h.filePath, 'steering');
      }
      for (const s of overview.suspensionList || []) {
        if (s.filePath) addPath(s.filePath, 'suspension');
      }
      for (const m of overview.mountsList || []) {
        if (m.filePath) addPath(m.filePath, 'mounts');
      }
      for (const b of overview.brakesList || []) {
        if (b.filePath) addPath(b.filePath, 'brakes');
      }
      for (const e of overview.energyList || []) {
        if (e.filePath) addPath(e.filePath, 'energy');
      }
      for (const t of overview.triggers || []) {
        if (t.filePath) addPath(t.filePath, 'trigger');
      }
      for (const l of overview.lights || []) {
        if (l.filePath) addPath(l.filePath, 'light');
      }
      for (const p of overview.props || []) {
        if (p.filePath) addPath(p.filePath, 'prop');
      }
      for (const c of overview.cameras || []) {
        if (c.filePath) addPath(c.filePath, 'camera');
      }
      for (const g of overview.glowMaps || []) {
        if (g.filePath) addPath(g.filePath, 'glowMap');
      }
    }

    // Include all loaded JBeam files from targetParts as fallback (e.g. non-vehicle props like piano)
    if (targetParts && typeof targetParts === 'object') {
      for (const [pKey, part] of Object.entries(targetParts)) {
        if (pKey === '__meta' || !part || typeof part !== 'object') continue;
        const fp = part.__filePath || part.filePath;
        if (fp) addPath(fp, typeof part.slotType === 'string' ? part.slotType : 'jbeam part');
      }
    }

    if (selectedFilePath) {
      addPath(selectedFilePath, 'selected');
    }

    const rank = (role) => {
      if (role === 'engine') return 0;
      if (role === 'gearbox' || role === 'coupling') return 1;
      if (role === 'differential' || role === 'transfercase') return 2;
      if (role === 'powertrain' || role === 'powertrain part') return 3;
      if (role === 'steering' || role === 'suspension') return 4;
      if (role === 'brakes' || role === 'brakes/wheels') return 5;
      return 6;
    };
    return Array.from(map.values()).sort((a, b) => rank(a.role) - rank(b.role));
  }, [overview, targetParts, selectedFilePath]);

  const effectiveFilePath = useMemo(() => {
    if (selectedFilePath) return selectedFilePath;
    if (mechanicalFiles.length > 0) return mechanicalFiles[0].filePath;
    return null;
  }, [selectedFilePath, mechanicalFiles]);

  // Match open tab if any (live dirty edits appear immediately)
  const matchingTab = useMemo(() => {
    if (!effectiveFilePath) return null;
    const norm = effectiveFilePath.replace(/\\/g, '/').toLowerCase();
    return (
      tabs.find((t) => t.filePath && t.filePath.replace(/\\/g, '/').toLowerCase() === norm) || null
    );
  }, [effectiveFilePath, tabs]);

  // Load file text from disk if not already in open tabs
  useEffect(() => {
    if (!effectiveFilePath || matchingTab || !readPartFileContent) return;
    const norm = effectiveFilePath.replace(/\\/g, '/').toLowerCase();
    if (diskTextCache[norm] !== undefined) return;

    let mounted = true;
    setIsLoadingFile(true);
    readPartFileContent(effectiveFilePath)
      .then((content) => {
        if (!mounted) return;
        if (typeof content === 'string') {
          setDiskTextCache((prev) => ({ ...prev, [norm]: content }));
        }
      })
      .finally(() => {
        if (mounted) setIsLoadingFile(false);
      });
    return () => {
      mounted = false;
    };
  }, [effectiveFilePath, matchingTab, readPartFileContent, diskTextCache]);

  const activeText = useMemo(() => {
    if (matchingTab) return matchingTab.content ?? '';
    if (!effectiveFilePath) return '';
    const norm = effectiveFilePath.replace(/\\/g, '/').toLowerCase();
    return diskTextCache[norm] ?? '';
  }, [matchingTab, effectiveFilePath, diskTextCache]);

  // Jump & highlight revealTarget in Monaco
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !revealTarget || !activeText) return;
    if (revealTarget.filePath && effectiveFilePath) {
      const a = revealTarget.filePath.replace(/\\/g, '/').toLowerCase();
      const b = effectiveFilePath.replace(/\\/g, '/').toLowerCase();
      if (a !== b) return;
    }

    let line = revealTarget.lineNumber;
    if ((!line || line <= 0) && revealTarget.searchToken) {
      const lines = activeText.split('\n');
      const escaped = String(revealTarget.searchToken).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`["']?${escaped}["']?`);
      for (let i = 0; i < lines.length; i++) {
        if (regex.test(lines[i])) {
          line = i + 1;
          break;
        }
      }
    }

    if (line && line > 0) {
      requestAnimationFrame(() => {
        const ed = editorRef.current;
        if (!ed) return;
        ed.revealLineInCenter(line);
        ed.setPosition({ lineNumber: line, column: 1 });
        if (ed.__mechHighlightIds) {
          ed.__mechHighlightIds = ed.deltaDecorations(ed.__mechHighlightIds, []);
        }
        ed.__mechHighlightIds = ed.deltaDecorations(
          [],
          [
            {
              range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
              options: {
                isWholeLine: true,
                className: 'mech-revealed-line-highlight'
              }
            }
          ]
        );
      });
    }
  }, [revealTarget, activeText, effectiveFilePath]);

  const editorOptions = useMemo(
    () => ({
      minimap: { enabled: false },
      fontSize: 12,
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      wordWrap: 'off',
      automaticLayout: true,
      tabSize: 2,
      renderWhitespace: 'none'
    }),
    []
  );

  return (
    <div className="mech-code-viewer-root">
      {/* Slim Independent Mechanical File Header */}
      <div className="mech-code-toolbar">
        <div className="mech-code-select-wrap">
          <CodeIcon size={12} />
          <CustomSelect
            style={{ flex: 1, minWidth: 0 }}
            value={effectiveFilePath || ''}
            onChange={(val) => onSelectFilePath?.(val || null)}
            disabled={mechanicalFiles.length === 0}
            title="Select mechanical JBeam file to view/edit (independent of JBeam workspace)"
          >
            {mechanicalFiles.length === 0 ? (
              <option value="">No mechanical .jbeam files</option>
            ) : (
              mechanicalFiles.map((f) => (
                <option key={f.filePath} value={f.filePath}>
                  {f.fileName} ({f.role})
                </option>
              ))
            )}
          </CustomSelect>
        </div>

        <div className="mech-code-actions">
          {matchingTab?.isDirty && (
            <span className="mech-code-dirty-pill" title="Modified in memory">
              Unsaved
            </span>
          )}
          {effectiveFilePath && onSaveFilePath && (
            <Button
              variant={matchingTab?.isDirty ? 'primary' : 'secondary'}
              size="sm"
              icon={<SaveIcon size={11} />}
              onClick={() => onSaveFilePath(effectiveFilePath, activeText)}
              title="Save active mechanical file (Ctrl+S)"
            >
              Save
            </Button>
          )}
          {onToggleCollapse && (
            <button
              type="button"
              className={`mech-code-collapse-btn ${collapsed ? 'is-collapsed' : ''}`}
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand code editor' : 'Collapse code editor'}
              aria-label={collapsed ? 'Expand code editor' : 'Collapse code editor'}
            >
              <ChevronDownIcon size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Independent Monaco Editor */}
      {!collapsed && (
        <div className="mech-code-editor-host">
          {!effectiveFilePath ? (
            <EmptyState
              icon={<CodeIcon size={24} />}
              title="No mechanical .jbeam file selected."
              description="Click any device, source badge, or select a file above."
            />
          ) : isLoadingFile && !activeText ? (
            <div className="assembly-loading">
              <Spinner size="sm" label={`Loading ${effectiveFilePath.split(/[\\/]/).pop()}...`} />
            </div>
          ) : (
            <Editor
              height="100%"
              path={`mech://${effectiveFilePath}`}
              language={JBEAM_LANGUAGE_ID}
              theme="jbeam-dark"
              value={activeText}
              beforeMount={onBeforeMount}
              onMount={(editor) => {
                editorRef.current = editor;
              }}
              onChange={(val) => {
                if (val === undefined || !effectiveFilePath) return;
                const norm = effectiveFilePath.replace(/\\/g, '/').toLowerCase();
                setDiskTextCache((prev) => ({ ...prev, [norm]: val }));
                onChangeFileText?.(effectiveFilePath, val);
              }}
              options={editorOptions}
            />
          )}
        </div>
      )}
    </div>
  );
}
