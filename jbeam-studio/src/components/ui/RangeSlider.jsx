import React from 'react';

/**
 * Unified RangeSlider primitive with optional tabular-mono value badge.
 */
export function RangeSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  showValue = true,
  suffix = '',
  decimals = 0,
  formatValue = null,
  disabled = false,
  ariaLabel,
  className = ''
}) {
  const numVal = Number(value ?? min);
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(100, ((numVal - min) / span) * 100));
  const formatted = formatValue
    ? formatValue(numVal)
    : `${decimals > 0 ? numVal.toFixed(decimals) : String(numVal)}${suffix}`;

  return (
    <div className={`ui-slider-wrap ${className}`}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={numVal}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange?.(Number(e.target.value))}
        className="ui-slider"
        style={{ '--slider-pct': `${pct}%` }}
      />
      {showValue && <span className="ui-slider-badge">{formatted}</span>}
    </div>
  );
}

export default RangeSlider;
