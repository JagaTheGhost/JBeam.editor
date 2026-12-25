import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  ErrorIcon,
  WarningIcon,
  InfoIcon,
  CheckIcon,
  ReloadIcon,
  SearchIcon,
  CloseIcon
} from '../../components/Icons.jsx';
import { parseLogContent, filterLogEntries, getLogSummary } from '../logparser/logProcessor.js';
import './problemsPanel.css';

export function ProblemsPanel({
  problems = [],
  onNavigateToProblem,
  logEntries = [],
  onLoadLogContent = null,
  onClose = null
}) {
  const [activeTab, setActiveTab] = useState('problems');
  const [problemSearch, setProblemSearch] = useState('');
  const [selectedProblemSeverities, setSelectedProblemSeverities] = useState([
    'error',
    'warning',
    'info'
  ]);
  const [logSearch, setLogSearch] = useState('');
  const [selectedLevels, setSelectedLevels] = useState(['error', 'warning', 'info']);
  const [vehicleOnly, setVehicleOnly] = useState(false);
  const [internalLogEntries, setInternalLogEntries] = useState([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState('');
  const [logSourceMeta, setLogSourceMeta] = useState(null);
  const hasAutoLoadedRef = useRef(false);

  const problemsTabRef = useRef(null);
  const logTabRef = useRef(null);

  const refreshGameLog = useCallback(async () => {
    const api = window?.jbeamAPI;
    if (!api?.readBeamngGameLog) {
      setLogError('Direct game log access requires the desktop app.');
      return;
    }
    setLogLoading(true);
    setLogError('');
    try {
      const res = await api.readBeamngGameLog();
      if (res?.success && typeof res.content === 'string') {
        const parsed = parseLogContent(res.content);
        setInternalLogEntries(parsed);
        if (onLoadLogContent) onLoadLogContent(parsed);
        setLogSourceMeta({
          path: res.path,
          mtimeMs: res.mtimeMs
        });
      } else {
        setLogError(res?.error || 'Could not locate beamng.log in your BeamNG.drive folder.');
      }
    } catch (err) {
      setLogError(err?.message || 'Failed to read beamng.log.');
    } finally {
      setLogLoading(false);
    }
  }, [onLoadLogContent]);

  // Automatically fetch BeamNG.drive logs directly when switching to the Game Log tab
  useEffect(() => {
    if (activeTab === 'log' && !hasAutoLoadedRef.current) {
      hasAutoLoadedRef.current = true;
      refreshGameLog();
    }
  }, [activeTab, refreshGameLog]);

  const handleToggleProblemSeverity = (sev) => {
    setSelectedProblemSeverities((prev) => {
      if (prev.includes(sev)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== sev);
      }
      return [...prev, sev];
    });
  };

  const filteredProblems = useMemo(() => {
    const q = (problemSearch || '').trim().toLowerCase();
    return problems.filter((p) => {
      const sev = p.severity || 'warning';
      if (!selectedProblemSeverities.includes(sev)) return false;
      if (!q) return true;
      return (
        (p.message && p.message.toLowerCase().includes(q)) ||
        (p.source && p.source.toLowerCase().includes(q))
      );
    });
  }, [problems, selectedProblemSeverities, problemSearch]);

  const effectiveLogEntries = useMemo(() => {
    return logEntries.length > 0 ? logEntries : internalLogEntries;
  }, [logEntries, internalLogEntries]);

  const filteredLogs = useMemo(() => {
    return filterLogEntries(effectiveLogEntries, {
      search: logSearch,
      levels: selectedLevels,
      vehicleOnly
    });
  }, [effectiveLogEntries, logSearch, selectedLevels, vehicleOnly]);

  const logSummary = useMemo(() => getLogSummary(effectiveLogEntries), [effectiveLogEntries]);

  const handleToggleLevel = (levelId) => {
    setSelectedLevels((prev) => {
      if (prev.includes(levelId)) {
        if (prev.length === 1) return prev;
        return prev.filter((l) => l !== levelId);
      }
      return [...prev, levelId];
    });
  };

  const errorCount = problems.filter((p) => p.severity === 'error').length;
  const warningCount = problems.filter((p) => p.severity === 'warning').length;
  const infoCount = problems.filter((p) => p.severity === 'info').length;

  const handleSubtabKeyDown = (e) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowLeft' ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      e.preventDefault();
      const next =
        e.key === 'Home'
          ? 'problems'
          : e.key === 'End'
            ? 'log'
            : activeTab === 'problems'
              ? 'log'
              : 'problems';
      setActiveTab(next);
      (next === 'problems' ? problemsTabRef : logTabRef).current?.focus();
    }
  };

  return (
    <div className="dp-root">
      {/* Unified Top Bar: JBeam Diagnostics | BeamNG Game Log + Close */}
      <div className="dp-topbar">
        <div className="dp-tabs" role="tablist" aria-label="Diagnostics Views">
          <button
            ref={problemsTabRef}
            type="button"
            role="tab"
            aria-selected={activeTab === 'problems'}
            tabIndex={activeTab === 'problems' ? 0 : -1}
            onClick={() => setActiveTab('problems')}
            onKeyDown={handleSubtabKeyDown}
            className={`dp-tab ${activeTab === 'problems' ? 'is-active' : ''}`}
          >
            <span>JBeam Diagnostics</span>
            <span className={`dp-tab-count ${errorCount > 0 ? 'has-error' : ''}`}>
              {problems.length}
            </span>
          </button>
          <button
            ref={logTabRef}
            type="button"
            role="tab"
            aria-selected={activeTab === 'log'}
            tabIndex={activeTab === 'log' ? 0 : -1}
            onClick={() => setActiveTab('log')}
            onKeyDown={handleSubtabKeyDown}
            className={`dp-tab ${activeTab === 'log' ? 'is-active' : ''}`}
          >
            <span>BeamNG Game Log</span>
            <span className={`dp-tab-count ${logSummary.errors > 0 ? 'has-error' : ''}`}>
              {effectiveLogEntries.length > 0
                ? `${logSummary.errors}E / ${logSummary.warnings}W`
                : '0'}
            </span>
          </button>
        </div>

        <div className="dp-topbar-right">
          {activeTab === 'problems' ? (
            <>
              <div className="dp-sev-group">
                {errorCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={selectedProblemSeverities.includes('error')}
                    onClick={() => handleToggleProblemSeverity('error')}
                    className={`dp-sev-pill is-error ${selectedProblemSeverities.includes('error') ? 'active' : ''}`}
                    title="Toggle errors"
                  >
                    <ErrorIcon size={11} />
                    <span>{errorCount}</span>
                  </button>
                )}
                {warningCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={selectedProblemSeverities.includes('warning')}
                    onClick={() => handleToggleProblemSeverity('warning')}
                    className={`dp-sev-pill is-warning ${selectedProblemSeverities.includes('warning') ? 'active' : ''}`}
                    title="Toggle warnings"
                  >
                    <WarningIcon size={11} />
                    <span>{warningCount}</span>
                  </button>
                )}
                {infoCount > 0 && (
                  <button
                    type="button"
                    aria-pressed={selectedProblemSeverities.includes('info')}
                    onClick={() => handleToggleProblemSeverity('info')}
                    className={`dp-sev-pill is-info ${selectedProblemSeverities.includes('info') ? 'active' : ''}`}
                    title="Toggle notices"
                  >
                    <InfoIcon size={11} />
                    <span>{infoCount}</span>
                  </button>
                )}
              </div>
              <div className="dp-search-wrap">
                <SearchIcon size={11} className="dp-search-icon" />
                <input
                  type="text"
                  value={problemSearch ?? ''}
                  onChange={(e) => setProblemSearch(e.target.value)}
                  placeholder="Filter diagnostics..."
                  aria-label="Filter diagnostics"
                  className="dp-search-input"
                />
                {problemSearch && (
                  <button
                    type="button"
                    className="dp-search-clear"
                    onClick={() => setProblemSearch('')}
                    aria-label="Clear filter"
                  >
                    <CloseIcon size={10} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="dp-sev-group">
                <button
                  type="button"
                  aria-pressed={selectedLevels.includes('error')}
                  onClick={() => handleToggleLevel('error')}
                  className={`dp-sev-pill is-error ${selectedLevels.includes('error') ? 'active' : ''}`}
                  title="Toggle errors"
                >
                  <span>E {logSummary.errors}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={selectedLevels.includes('warning')}
                  onClick={() => handleToggleLevel('warning')}
                  className={`dp-sev-pill is-warning ${selectedLevels.includes('warning') ? 'active' : ''}`}
                  title="Toggle warnings"
                >
                  <span>W {logSummary.warnings}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={selectedLevels.includes('info')}
                  onClick={() => handleToggleLevel('info')}
                  className={`dp-sev-pill is-info ${selectedLevels.includes('info') ? 'active' : ''}`}
                  title="Toggle info"
                >
                  <span>I {logSummary.info}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={vehicleOnly}
                  onClick={() => setVehicleOnly((v) => !v)}
                  className={`dp-sev-pill ${vehicleOnly ? 'active' : ''}`}
                  title="Filter only vehicle physics, powertrain, and flexmesh entries"
                >
                  <span>Vehicle</span>
                </button>
              </div>
              <div className="dp-search-wrap">
                <SearchIcon size={11} className="dp-search-icon" />
                <input
                  type="text"
                  value={logSearch ?? ''}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter game log..."
                  aria-label="Filter game log"
                  className="dp-search-input"
                />
                {logSearch && (
                  <button
                    type="button"
                    className="dp-search-clear"
                    onClick={() => setLogSearch('')}
                    aria-label="Clear filter"
                  >
                    <CloseIcon size={10} />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={refreshGameLog}
                disabled={logLoading}
                className="dp-icon-btn"
                title={
                  logSourceMeta?.path
                    ? `Refresh from ${logSourceMeta.path}`
                    : 'Fetch latest beamng.log directly from BeamNG.drive'
                }
                aria-label="Refresh BeamNG game log"
              >
                <ReloadIcon size={12} className={logLoading ? 'dp-spin' : ''} />
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="dp-icon-btn dp-close-btn"
              title="Close Panel (Ctrl+`)"
              aria-label="Close Panel"
            >
              <CloseIcon size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="dp-body">
        {activeTab === 'problems' ? (
          problems.length === 0 ? (
            <div className="dp-empty">
              <CheckIcon size={15} className="dp-empty-ok" />
              <span>No syntax or structural issues detected in this JBeam file.</span>
            </div>
          ) : filteredProblems.length === 0 ? (
            <div className="dp-empty">
              <span>No diagnostics match the active filter.</span>
            </div>
          ) : (
            <div className="dp-list">
              {filteredProblems.map((problem, idx) => {
                const isError = problem.severity === 'error';
                const isInfo = problem.severity === 'info';
                const rowClass = isError ? 'is-error' : isInfo ? 'is-info' : 'is-warning';
                return (
                  <div
                    key={idx}
                    role="button"
                    tabIndex={0}
                    className={`dp-row ${rowClass}`}
                    onClick={() => onNavigateToProblem && onNavigateToProblem(problem)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigateToProblem && onNavigateToProblem(problem);
                      }
                    }}
                    title="Click to jump to source code location"
                  >
                    <span className="dp-row-icon">
                      {isError ? (
                        <ErrorIcon size={12} />
                      ) : isInfo ? (
                        <InfoIcon size={12} />
                      ) : (
                        <WarningIcon size={12} />
                      )}
                    </span>
                    <span className="dp-row-source">{problem.source || 'Validator'}</span>
                    <span className="dp-row-msg">{problem.message}</span>
                    <span className="dp-row-loc">
                      Ln {problem.line}, Col {problem.column}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        ) : logLoading && effectiveLogEntries.length === 0 ? (
          <div className="dp-empty">
            <ReloadIcon size={14} className="dp-spin" />
            <span>Reading beamng.log directly from BeamNG.drive…</span>
          </div>
        ) : logError && effectiveLogEntries.length === 0 ? (
          <div className="dp-empty">
            <WarningIcon size={14} className="dp-empty-warn" />
            <span>{logError}</span>
            <button type="button" className="dp-retry-btn" onClick={refreshGameLog}>
              Retry
            </button>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="dp-empty">
            <InfoIcon size={14} />
            <span>
              {effectiveLogEntries.length === 0
                ? 'No game log entries found yet.'
                : 'No log entries match the active filter.'}
            </span>
          </div>
        ) : (
          <div className="dp-list">
            {filteredLogs.map((entry, idx) => {
              const rowClass =
                entry.level === 'error'
                  ? 'is-error'
                  : entry.level === 'warning'
                    ? 'is-warning'
                    : 'is-info';
              return (
                <div key={idx} className={`dp-row dp-log-row ${rowClass}`}>
                  <span className="dp-log-time">{entry.timestamp.toFixed(3)}s</span>
                  <span className={`dp-log-level ${rowClass}`}>{entry.level.toUpperCase()}</span>
                  <span className="dp-row-source">{entry.origin}</span>
                  <span className="dp-row-msg">{entry.message}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default ProblemsPanel;
