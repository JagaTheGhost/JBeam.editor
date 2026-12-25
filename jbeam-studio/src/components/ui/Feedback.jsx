import React, { useEffect, useRef, useState } from 'react';
import { InfoIcon, CheckIcon, WarningIcon, ErrorIcon } from '../Icons.jsx';

/**
 * Lightweight CSS-only loading spinner.
 */
export function Spinner({ size = 'md', label = null, className = '' }) {
  return (
    <span
      className={`ui-spinner ui-spinner--${size} ${className}`}
      role="status"
      aria-live="polite"
    >
      <span className="ui-spinner-ring" aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  );
}

/**
 * Standardized EmptyState panel placeholder.
 */
export function EmptyState({
  icon = null,
  title,
  description = null,
  action = null,
  className = ''
}) {
  return (
    <div className={`ui-empty-state ${className}`}>
      {icon && <div className="ui-empty-icon">{icon}</div>}
      {title && <div className="ui-empty-title">{title}</div>}
      {description && <div className="ui-empty-desc">{description}</div>}
      {action}
    </div>
  );
}

/**
 * Semantic ValidationBanner ('info' | 'success' | 'warning' | 'error').
 */
export function ValidationBanner({ severity = 'info', title = null, children, className = '' }) {
  const Icon =
    severity === 'error'
      ? ErrorIcon
      : severity === 'warning'
        ? WarningIcon
        : severity === 'success'
          ? CheckIcon
          : InfoIcon;

  const isAlert = severity === 'error' || severity === 'warning';

  return (
    <div
      role={isAlert ? 'alert' : 'status'}
      className={`ui-banner ui-banner--${severity} ${className}`}
    >
      <Icon size={14} className="ui-banner-icon" />
      <div>
        {title && <div style={{ fontWeight: 600 }}>{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
}

/**
 * Declarative Tooltip wrapper leveraging app-wide GlobalTooltip portal.
 */
export function Tooltip({ content, position = 'auto', children }) {
  if (!React.isValidElement(children)) {
    return (
      <span data-tooltip={content} data-tooltip-pos={position !== 'auto' ? position : undefined}>
        {children}
      </span>
    );
  }
  return React.cloneElement(children, {
    'data-tooltip': content,
    ...(position !== 'auto' ? { 'data-tooltip-pos': position } : {})
  });
}

/**
 * Keeps a loading state visible for at least `minMs` once activated so fast
 * async operations never cause a jarring 1-frame flash.
 */
export function useMinimumLoading(isLoading, minMs = 400) {
  const [visible, setVisible] = useState(Boolean(isLoading));
  const startedAtRef = useRef(isLoading ? Date.now() : 0);

  useEffect(() => {
    if (isLoading) {
      if (!startedAtRef.current) {
        startedAtRef.current = Date.now();
      }
      setVisible(true);
      return undefined;
    }

    if (!startedAtRef.current) {
      setVisible(false);
      return undefined;
    }

    const elapsed = Date.now() - startedAtRef.current;
    const remaining = Math.max(0, minMs - elapsed);
    const timer = setTimeout(() => {
      startedAtRef.current = 0;
      setVisible(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [isLoading, minMs]);

  return visible;
}

/**
 * Scoped dark-grey loading overlay that covers only its parent pane
 * (`position: relative`), telling the user what is currently loading.
 */
export function PaneLoadingOverlay({
  isLoading,
  title = 'Loading...',
  detail = null,
  minMs = 400,
  className = ''
}) {
  const visible = useMinimumLoading(isLoading, minMs);
  if (!visible) return null;

  return (
    <div
      className={`ui-pane-loading ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={title}
    >
      <div className="ui-pane-loading-card">
        <Spinner size="md" />
        <div className="ui-pane-loading-text">
          <div className="ui-pane-loading-title">{title}</div>
          {detail && <div className="ui-pane-loading-detail">{detail}</div>}
        </div>
      </div>
    </div>
  );
}

export default Spinner;
