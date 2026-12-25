import React from 'react';
import { Spinner } from './Feedback.jsx';

/**
 * Canonical desktop button primitive.
 * Variants: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'toolbar'
 * Sizes: 'sm' (22px) | 'md' (24px) | 'lg' (28px)
 */
export const Button = React.forwardRef(function Button(
  {
    variant = 'secondary',
    size = 'md',
    active = false,
    loading = false,
    disabled = false,
    icon = null,
    rightIcon = null,
    type = 'button',
    className = '',
    children,
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;
  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    active ? 'is-active' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading ? <Spinner size="sm" /> : icon}
      {children}
      {rightIcon}
    </button>
  );
});

/**
 * Square icon-only button primitive.
 * Enforces an accessible name via `ariaLabel` / `aria-label`.
 */
export const IconButton = React.forwardRef(function IconButton(
  {
    icon,
    ariaLabel,
    tooltip,
    variant = 'ghost',
    size = 'md',
    active = false,
    disabled = false,
    type = 'button',
    className = '',
    ...rest
  },
  ref
) {
  const classes = [
    'ui-btn',
    'ui-icon-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    active ? 'is-active' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-label={ariaLabel || rest['aria-label'] || tooltip}
      data-tooltip={tooltip}
      className={classes}
      {...rest}
    >
      {icon}
    </button>
  );
});

export default Button;
