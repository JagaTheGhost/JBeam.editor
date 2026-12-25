import React, { useMemo, useState } from 'react';
import { Button, Checkbox, EmptyState, ValidationBanner } from '../../components/ui/index.js';
import { CustomSelect } from '../../components/CustomSelect.jsx';
import { CheckIcon, InfoIcon, ReloadIcon } from '../../components/Icons.jsx';

const SEVERITY_OPTIONS = [
  { value: 'all', label: 'All Severities' },
  { value: 'fatal', label: 'Fatal' },
  { value: 'error', label: 'Error' },
  { value: 'warn', label: 'Warning' },
  { value: 'info', label: 'Info' }
];

export function DiagnosticPreview({
  context,
  entries = [],
  severityFilter = 'all',
  onChangeSeverityFilter,
  excludedIndices = new Set(),
  onToggleExcludeEntry,
  onSetExcludedIndices,
  includeContext = true,
  onToggleIncludeContext,
  onExportLogs,
  exportStatus = null,
  onRefresh
}) {
  const [expandedStacks, setExpandedStacks] = useState(() => new Set());
  const [copied, setCopied] = useState(false);

  const severityCounts = useMemo(() => {
    const counts = { fatal: 0, error: 0, warn: 0, info: 0 };
    for (const e of entries) {
      if (e?.level && counts[e.level] !== undefined) {
        counts[e.level] += 1;
      }
    }
    return counts;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => severityFilter === 'all' || entry.level === severityFilter);
  }, [entries, severityFilter]);

  const includedCount = entries.length - excludedIndices.size;

  const handleSelectAllFiltered = () => {
    if (!onSetExcludedIndices) return;
    onSetExcludedIndices((prev) => {
      const next = new Set(prev);
      for (const { idx } of filteredEntries) next.delete(idx);
      return next;
    });
  };

  const handleDeselectAllFiltered = () => {
    if (!onSetExcludedIndices) return;
    onSetExcludedIndices((prev) => {
      const next = new Set(prev);
      for (const { idx } of filteredEntries) next.add(idx);
      return next;
    });
  };

  const handleSelectErrorsOnly = () => {
    if (!onSetExcludedIndices) return;
    const next = new Set();
    entries.forEach((entry, idx) => {
      if (entry.level !== 'fatal' && entry.level !== 'error' && entry.level !== 'warn') {
        next.add(idx);
      }
    });
    onSetExcludedIndices(next);
  };

  const toggleStack = (idx) => {
    setExpandedStacks((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleCopySummary = async () => {
    const selected = entries.filter((_, idx) => !excludedIndices.has(idx));
    const lines = [];
    if (includeContext && context) {
      lines.push(
        `JBeam.editor ${context.appVersion || 'unknown'} (${context.distributionChannel || 'unknown'}) | ` +
          `${context.platform || '-'} ${context.osRelease || ''} (${context.arch || '-'}) | ` +
          `Electron ${context.electronVersion || '-'} / Chrome ${context.chromiumVersion || '-'}`
      );
      lines.push('');
    }
    for (const e of selected) {
      lines.push(
        `[${e.ts || ''}] [${String(e.level || 'info').toUpperCase()}] [${e.subsystem || 'app'}/${e.category || 'general'}] ${e.message || ''}`
      );
      if (e.stack) lines.push(e.stack);
    }
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines.join('\n'));
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fb-diag-panel">
      <div className="fb-redaction-strip" role="status">
        <InfoIcon size={14} className="fb-redaction-icon" />
        <span>
          Redacted automatically: user paths, emails, and tokens are masked. Project files (
          <code>.jbeam</code>, <code>.dae</code>, <code>.zip</code>) are never collected.
        </span>
      </div>

      {/* Environment Context */}
      <div className="fb-section-card fb-section-card--compact">
        <div className="fb-section-header">
          <div className="fb-section-header-inline">
            <h3 className="fb-section-title">Environment Context</h3>
            <span className="fb-section-subtitle">Sent with diagnostics when enabled</span>
          </div>
          <Checkbox
            checked={includeContext}
            onChange={onToggleIncludeContext}
            label="Include context"
          />
        </div>

        {context ? (
          <div className={`fb-context-grid ${!includeContext ? 'is-muted' : ''}`}>
            <div className="fb-context-item">
              <span className="fb-context-key">App Version</span>
              <span className="fb-context-val">{context.appVersion || 'unknown'}</span>
            </div>
            <div className="fb-context-item">
              <span className="fb-context-key">Channel</span>
              <span className="fb-context-val">{context.distributionChannel || 'unknown'}</span>
            </div>
            <div className="fb-context-item">
              <span className="fb-context-key">Electron / Chrome</span>
              <span className="fb-context-val">
                {context.electronVersion || '-'} / {context.chromiumVersion || '-'}
              </span>
            </div>
            <div className="fb-context-item">
              <span className="fb-context-key">OS / Arch</span>
              <span className="fb-context-val">
                {context.platform || '-'} {context.osRelease || ''} ({context.arch || '-'})
              </span>
            </div>
          </div>
        ) : (
          <p className="fb-muted-text">Environment context unavailable.</p>
        )}
      </div>

      {/* Log Entries Controls */}
      <div className="fb-diag-controls-card">
        <div className="fb-diag-toolbar">
          <div className="fb-diag-toolbar-left">
            <div className="fb-diag-select-wrap">
              <CustomSelect
                value={severityFilter}
                onChange={onChangeSeverityFilter}
                options={SEVERITY_OPTIONS}
                ariaLabel="Filter diagnostic logs by severity"
              />
            </div>
          </div>
          <div className="fb-diag-toolbar-actions">
            <Button
              variant="secondary"
              size="sm"
              disabled={includedCount === 0}
              onClick={handleCopySummary}
            >
              {copied ? <CheckIcon size={13} /> : null}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
            {onRefresh && (
              <Button variant="secondary" size="sm" onClick={onRefresh}>
                <ReloadIcon size={12} />
                <span>Refresh</span>
              </Button>
            )}
            {onExportLogs && (
              <Button variant="secondary" size="sm" onClick={onExportLogs}>
                Export...
              </Button>
            )}
          </div>
        </div>

        <div className="fb-diag-subbar">
          <div className="fb-diag-stats">
            <span className="fb-diag-count">
              Showing {filteredEntries.length} of {entries.length} ({includedCount} selected)
            </span>
            <span className="fb-diag-pills">
              {severityCounts.fatal + severityCounts.error > 0 && (
                <span className="fb-stat-pill fb-stat--error">
                  {severityCounts.fatal + severityCounts.error}{' '}
                  {severityCounts.fatal + severityCounts.error === 1 ? 'error' : 'errors'}
                </span>
              )}
              {severityCounts.warn > 0 && (
                <span className="fb-stat-pill fb-stat--warn">
                  {severityCounts.warn} {severityCounts.warn === 1 ? 'warning' : 'warnings'}
                </span>
              )}
              <span className="fb-stat-pill">{severityCounts.info} info</span>
            </span>
          </div>
          {onSetExcludedIndices && entries.length > 0 && (
            <div className="fb-diag-bulk-actions">
              <Button variant="ghost" size="sm" onClick={handleSelectAllFiltered}>
                Select All
              </Button>
              <Button variant="ghost" size="sm" onClick={handleSelectErrorsOnly}>
                Errors &amp; Warnings Only
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDeselectAllFiltered}>
                Deselect All
              </Button>
            </div>
          )}
        </div>
      </div>

      {exportStatus && (
        <ValidationBanner severity={exportStatus.type}>{exportStatus.message}</ValidationBanner>
      )}

      {/* Log List (flows cleanly without nested scrollbar) */}
      <div className="fb-log-list" role="region" aria-label="Sanitized diagnostic log entries">
        {filteredEntries.length === 0 ? (
          <EmptyState
            title="No diagnostic entries match this filter"
            description="Adjust your search or severity filter, or refresh to load recent events."
          />
        ) : (
          filteredEntries.map(({ entry, idx }) => {
            const isExcluded = excludedIndices.has(idx);
            const isStackExpanded = expandedStacks.has(idx);
            return (
              <div
                key={`${entry.ts}-${idx}`}
                className={`fb-log-row ${isExcluded ? 'is-excluded' : ''}`}
              >
                <div className="fb-log-row-top">
                  <Checkbox
                    checked={!isExcluded}
                    onChange={() => onToggleExcludeEntry?.(idx)}
                    ariaLabel={`Include log entry ${entry.message}`}
                  />
                  <span className={`fb-severity-badge fb-severity--${entry.level}`}>
                    {entry.level}
                  </span>
                  <span className="fb-log-subsystem">
                    {entry.subsystem}
                    {entry.category ? ` / ${entry.category}` : ''}
                  </span>
                  <div className="fb-log-row-right">
                    {entry.stack && (
                      <button
                        type="button"
                        className="fb-log-stack-toggle"
                        onClick={() => toggleStack(idx)}
                      >
                        {isStackExpanded ? 'Hide stack' : 'Show stack'}
                      </button>
                    )}
                    <span className="fb-log-ts">
                      {entry.ts ? new Date(entry.ts).toLocaleTimeString() : ''}
                    </span>
                  </div>
                </div>
                <div className="fb-log-message">{entry.message}</div>
                {entry.stack && isStackExpanded && (
                  <pre className="fb-log-stack">{entry.stack}</pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default DiagnosticPreview;
