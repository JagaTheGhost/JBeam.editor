import React from 'react';
import { CheckIcon } from '../Icons.jsx';

/**
 * Accessible Checkbox supporting checked, indeterminate, and disabled states.
 */
export function Checkbox({
  id,
  checked = false,
  indeterminate = false,
  disabled = false,
  onChange,
  label = null,
  className = '',
  ariaLabel
}) {
  return (
    <label className={`ui-check-label ${disabled ? 'is-disabled' : ''} ${className}`}>
      <input
        id={id}
        type="checkbox"
        className="ui-checkbox-input"
        checked={Boolean(checked)}
        disabled={disabled}
        aria-checked={indeterminate ? 'mixed' : Boolean(checked)}
        aria-label={!label ? ariaLabel : undefined}
        onChange={(e) => onChange?.(e.target.checked, e)}
      />
      <span
        className={`ui-checkbox-box ${indeterminate ? 'is-indeterminate' : ''}`}
        aria-hidden="true"
      >
        {indeterminate ? (
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <line
              x1="2.5"
              y1="6"
              x2="9.5"
              y2="6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          checked && <CheckIcon size={11} />
        )}
      </span>
      {label && <span>{label}</span>}
    </label>
  );
}

/**
 * Accessible Toggle Switch control.
 */
export function Toggle({
  checked = false,
  disabled = false,
  onChange,
  label = null,
  ariaLabel,
  className = ''
}) {
  const button = (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={ariaLabel || (typeof label === 'string' ? label : 'Toggle')}
      disabled={disabled}
      onClick={() => !disabled && onChange?.(!checked)}
      className={`ui-toggle-btn ${checked ? 'is-checked' : ''} ${className}`}
    >
      <span className="ui-toggle-thumb" aria-hidden="true" />
    </button>
  );

  if (!label) return button;

  return (
    <label className={`ui-check-label ${disabled ? 'is-disabled' : ''}`}>
      {button}
      <span>{label}</span>
    </label>
  );
}

/**
 * Accessible RadioGroup control.
 */
export function RadioGroup({
  name,
  value,
  options = [],
  onChange,
  direction = 'column',
  disabled = false,
  ariaLabel,
  className = ''
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`ui-radio-group ${direction === 'row' ? 'ui-radio-group--row' : ''} ${className}`}
    >
      {options.map((opt) => {
        const optVal = typeof opt === 'string' ? opt : opt.value;
        const optLabel = typeof opt === 'string' ? opt : opt.label;
        const isDisabled = disabled || Boolean(opt?.disabled);
        const isChecked = value === optVal;
        return (
          <label
            key={String(optVal)}
            className={`ui-check-label ${isDisabled ? 'is-disabled' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={optVal}
              checked={isChecked}
              disabled={isDisabled}
              className="ui-checkbox-input"
              onChange={() => onChange?.(optVal)}
            />
            <span className="ui-radio-circle" aria-hidden="true">
              {isChecked && <span className="ui-radio-dot" />}
            </span>
            <span>{optLabel}</span>
          </label>
        );
      })}
    </div>
  );
}

export default Checkbox;
