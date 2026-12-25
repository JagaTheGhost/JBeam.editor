import React from 'react';
import { SearchIcon, CloseIcon } from '../Icons.jsx';
import NumberStepper from '../NumberStepper.jsx';

/**
 * Canonical text / search / numeric input primitive.
 */
export const Input = React.forwardRef(function Input(
  {
    type = 'text',
    size = 'md',
    mono = false,
    invalid = false,
    readOnly = false,
    disabled = false,
    leftIcon = null,
    onClear = null,
    value,
    errorMessage = null,
    className = '',
    wrapperClassName = '',
    ...rest
  },
  ref
) {
  const isSearch = type === 'search';
  const resolvedLeftIcon = leftIcon ?? (isSearch ? <SearchIcon size={12} /> : null);
  const showClear = Boolean(
    onClear && value !== undefined && value !== null && String(value) !== ''
  );

  const inputClasses = [
    'ui-input',
    `ui-input--${size}`,
    mono || type === 'number' ? 'ui-input--mono' : '',
    resolvedLeftIcon ? 'ui-input--has-left' : '',
    showClear ? 'ui-input--has-clear' : '',
    invalid ? 'is-invalid' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={wrapperClassName}>
      <div className="ui-input-wrap">
        {resolvedLeftIcon && <span className="ui-input-icon-left">{resolvedLeftIcon}</span>}
        <input
          ref={ref}
          type={isSearch ? 'text' : type}
          value={value}
          readOnly={readOnly}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={inputClasses}
          {...rest}
        />
        {showClear && !disabled && !readOnly && (
          <button
            type="button"
            className="ui-input-clear-btn"
            onClick={onClear}
            aria-label="Clear input"
          >
            <CloseIcon size={10} />
          </button>
        )}
      </div>
      {invalid && errorMessage && (
        <div className="ui-field-error" role="alert">
          {errorMessage}
        </div>
      )}
    </div>
  );
});

/**
 * Canonical numeric stepper input (delegates to shared NumberStepper).
 */
export function NumberInput(props) {
  return <NumberStepper {...props} />;
}

export default Input;
