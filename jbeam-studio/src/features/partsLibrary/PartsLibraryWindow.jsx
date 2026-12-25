import React, { useEffect, useMemo, useState } from 'react';
import { PartsLibraryWorkspace } from './PartsLibraryWorkspace.jsx';
import { decodeWithMeta } from '../jbeam/sjsonParser.js';
import {
  MinimizeIcon,
  MaximizeIcon,
  RestoreIcon,
  CloseIcon
} from '../../components/Icons.jsx';

export function PartsLibraryWindow() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [activeVehicleRef, setActiveVehicleRef] = useState(null);

  const params = useMemo(() => {
    const sp = new URLSearchParams(window.location.search);
    return {
      workspacePath: sp.get('workspacePath') || '',
      beamngFolder: sp.get('beamngFolder') || '',
      viewportBg: sp.get('viewportBg') || 'editorGray'
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!params.workspacePath || !window.jbeamAPI?.scanVehicle) {
      setActiveVehicleRef(null);
      return undefined;
    }
    window.jbeamAPI
      .scanVehicle(params.workspacePath)
      .then((files) => {
        if (!active || !Array.isArray(files)) return;
        const nodes = [];
        const beams = [];
        for (const f of files) {
          if (!f?.path?.toLowerCase().endsWith('.jbeam') || !f?.content) continue;
          try {
            const bundle = decodeWithMeta(f.content, f.path, false);
            const data = bundle?.data;
            if (!data || typeof data !== 'object') continue;
            for (const [k, part] of Object.entries(data)) {
              if (k === '__meta' || !part || typeof part !== 'object') continue;
              if (Array.isArray(part.nodes)) {
                for (let i = 1; i < part.nodes.length; i++) {
                  const row = part.nodes[i];
                  if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
                  const x = Number(row[1]?.value ?? row[1]);
                  const y = Number(row[2]?.value ?? row[2]);
                  const z = Number(row[3]?.value ?? row[3]);
                  if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
                    nodes.push({ id: row[0], x, y, z });
                  }
                }
              }
              if (Array.isArray(part.beams)) {
                for (let i = 1; i < part.beams.length; i++) {
                  const row = part.beams[i];
                  if (!Array.isArray(row)) continue;
                  const id1 = typeof row[0] === 'string' ? row[0] : row[0]?.value;
                  const id2 = typeof row[1] === 'string' ? row[1] : row[1]?.value;
                  if (typeof id1 === 'string' && typeof id2 === 'string') {
                    beams.push({ id1, id2 });
                  }
                }
              }
            }
          } catch {
            /* ignore unparseable jbeam */
          }
        }
        if (active) {
          setActiveVehicleRef(nodes.length > 0 ? { nodes, beams } : null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [params.workspacePath]);

  useEffect(() => {
    if (!window.jbeamAPI) return undefined;
    if (typeof window.jbeamAPI.isMaximized === 'function') {
      window.jbeamAPI
        .isMaximized()
        .then((v) => setIsMaximized(Boolean(v)))
        .catch(() => {});
    }
    if (typeof window.jbeamAPI.onWindowMaximizedChange === 'function') {
      return window.jbeamAPI.onWindowMaximizedChange((val) => {
        setIsMaximized(Boolean(val));
      });
    }
    return undefined;
  }, []);

  return (
    <div className="pl-window-shell">
      <header className="pl-window-titlebar">
        <div className="pl-window-brand">
          <img src="./icons/logo.png" alt="JBeam.editor" className="pl-window-logo" />
          <span className="pl-window-title">
            JBeam<span className="pl-window-title-ext">.editor</span>
            <span className="pl-window-title-sep">—</span>
            <span className="pl-window-title-sub">Parts Library</span>
          </span>
        </div>

        <div className="pl-window-controls window-controls-group">
          <button
            type="button"
            className="window-control-btn minimize"
            title="Minimize"
            aria-label="Minimize"
            onClick={() => window.jbeamAPI?.minimizeWindow?.()}
          >
            <MinimizeIcon size={12} />
          </button>
          <button
            type="button"
            className="window-control-btn maximize"
            title={isMaximized ? 'Restore' : 'Maximize'}
            aria-label={isMaximized ? 'Restore' : 'Maximize'}
            onClick={() => window.jbeamAPI?.maximizeWindow?.()}
          >
            {isMaximized ? <RestoreIcon size={11} /> : <MaximizeIcon size={11} />}
          </button>
          <button
            type="button"
            className="window-control-btn close"
            title="Close"
            aria-label="Close"
            onClick={() => window.jbeamAPI?.closeWindow?.()}
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </header>

      <div className="pl-window-body">
        <PartsLibraryWorkspace
          isActive={true}
          isViewportDetached={false}
          workspacePath={params.workspacePath}
          beamngFolder={params.beamngFolder}
          viewportBg={params.viewportBg}
          activeVehicleRef={activeVehicleRef}
          leftWidth={270}
          rightWidth={420}
        />
      </div>
    </div>
  );
}

export default PartsLibraryWindow;
