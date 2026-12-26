import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  Anvil,
  Box,
  Check,
  ChevronDown,
  Feather,
  Flame,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ModLoaderType } from '../../types';

export interface TactileButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'play' | 'install';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  subtitle?: string;
  icon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<TactileButtonProps['size']>, string> = {
  sm: 'min-h-[34px] px-3 py-1.5 text-xs',
  md: 'min-h-[38px] px-3.5 py-2 text-sm',
  lg: 'min-h-[42px] px-4.5 py-2.5 text-sm',
  xl: 'min-h-[52px] px-6 py-3 text-base',
};

const VARIANT_CLASSES: Record<
  NonNullable<TactileButtonProps['variant']>,
  string
> = {
  primary: 'ui-btn-primary',
  secondary: 'ui-btn-secondary',
  danger: 'ui-btn-danger',
  ghost: 'ui-btn-ghost',
  play: 'ui-btn-play',
  install: 'ui-btn-install',
};

export const TactileButton: React.FC<TactileButtonProps> = ({
  variant = 'primary',
  size = 'md',
  subtitle,
  icon,
  rightIcon,
  loading = false,
  fullWidth = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}) => {
  const hasLabel =
    children !== undefined && children !== null && children !== '';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={clsx(
        'ui-btn',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        subtitle ? 'flex-col gap-0.5 py-3' : 'flex-row items-center justify-center',
        className,
      )}
      {...rest}
    >
      <span className="inline-flex items-center justify-center gap-2 leading-tight text-center">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        ) : (
          icon && (
            <span className="shrink-0 inline-flex items-center justify-center">
              {icon}
            </span>
          )
        )}
        {hasLabel && (
          <span className="inline-flex items-center justify-center">
            {children}
          </span>
        )}
        {!loading && rightIcon && (
          <span className="shrink-0 inline-flex items-center justify-center">
            {rightIcon}
          </span>
        )}
      </span>
      {subtitle && (
        <span className="font-mono-tech text-[11px] font-medium opacity-85 tracking-normal text-center">
          {subtitle}
        </span>
      )}
    </button>
  );
};

export interface QuestSearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  shortcutHint?: string;
  icon?: React.ReactNode;
  onClear?: () => void;
  containerClassName?: string;
}

export const QuestSearchInput = React.forwardRef<
  HTMLInputElement,
  QuestSearchInputProps
>(
  (
    {
      value,
      onChange,
      shortcutHint = 'Ctrl+K',
      icon,
      onClear,
      containerClassName,
      className,
      placeholder,
      id,
      name,
      ...rest
    },
    ref,
  ) => {
    const generatedId = React.useId();
    return (
      <div className={clsx('ui-search-quest', containerClassName)}>
        <span
          className="shrink-0 inline-flex items-center"
          style={{ color: 'var(--ui-text-muted)' }}
        >
          {icon ?? <Search className="h-4 w-4" />}
        </span>
        <input
          ref={ref}
          id={id ?? generatedId}
          name={name ?? 'search'}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={rest['aria-label'] ?? placeholder ?? 'Search'}
          className={clsx(
            'w-full bg-transparent border-0 outline-none text-sm placeholder:opacity-65',
            className,
          )}
          style={{ color: 'var(--ui-text-primary)' }}
          {...rest}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              onClear?.();
            }}
            className="shrink-0 p-0.5 rounded opacity-70 hover:opacity-100 transition-opacity"
            style={{ color: 'var(--ui-text-secondary)' }}
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {shortcutHint && (
          <kbd
            className="hidden sm:inline-flex shrink-0 items-center px-1.5 py-0.5 text-[10px] font-mono-tech font-semibold"
            style={{
              background: 'var(--ui-bg-surface)',
              color: 'var(--ui-text-muted)',
              border: '1px solid var(--ui-border-color)',
              borderRadius: 'var(--ui-radius-control)',
            }}
          >
            {shortcutHint}
          </kbd>
        )}
      </div>
    );
  },
);
QuestSearchInput.displayName = 'QuestSearchInput';

export interface UiverseCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  elevated?: boolean;
  prismatic?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_CLASSES: Record<NonNullable<UiverseCardProps['padding']>, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-6',
};

export const UiverseCard: React.FC<UiverseCardProps> = ({
  interactive = false,
  elevated = false,
  prismatic = false,
  padding = 'md',
  className,
  children,
  ...rest
}) => {
  return (
    <div
      className={clsx(
        elevated ? 'ui-panel' : 'ui-card',
        interactive && 'ui-card-interactive',
        prismatic && 'ui-prismatic-edge',
        PADDING_CLASSES[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
};

export interface UiverseToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export const UiverseToggle: React.FC<UiverseToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  className,
}) => {
  const generatedId = React.useId();
  const controlId = id ?? generatedId;

  return (
    <div className={clsx('flex items-center justify-between gap-3', className)}>
      {(label || description) && (
        <label
          htmlFor={controlId}
          className={clsx(
            'flex flex-col gap-0.5 select-none',
            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
          )}
        >
          {label && (
            <span
              className="text-sm font-medium leading-tight"
              style={{ color: 'var(--ui-text-primary)' }}
            >
              {label}
            </span>
          )}
          {description && (
            <span
              className="text-xs leading-snug"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              {description}
            </span>
          )}
        </label>
      )}
      <button
        id={controlId}
        type="button"
        role="switch"
        aria-checked={checked}
        data-checked={checked ? 'true' : 'false'}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={clsx('ui-toggle', disabled && 'opacity-50 cursor-not-allowed')}
      >
        <span className="ui-toggle-thumb" />
      </button>
    </div>
  );
};

export interface UiverseBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent' | 'secondary' | 'success' | 'warning' | 'danger';
  icon?: React.ReactNode;
}

export const UiverseBadge: React.FC<UiverseBadgeProps> = ({
  tone = 'neutral',
  icon,
  className,
  style,
  children,
  ...rest
}) => {
  const toneStyle: React.CSSProperties = (() => {
    switch (tone) {
      case 'accent':
        return {
          background: 'rgba(56, 189, 248, 0.12)',
          borderColor: 'rgba(56, 189, 248, 0.24)',
          color: 'var(--ui-accent)',
        };
      case 'secondary':
        return {
          background: 'rgba(129, 140, 248, 0.12)',
          borderColor: 'rgba(129, 140, 248, 0.24)',
          color: 'var(--ui-accent-secondary)',
        };
      case 'success':
        return {
          background: 'rgba(34, 197, 94, 0.12)',
          borderColor: 'rgba(34, 197, 94, 0.26)',
          color: 'var(--ui-success)',
        };
      case 'warning':
        return {
          background: 'rgba(245, 158, 11, 0.12)',
          borderColor: 'rgba(245, 158, 11, 0.28)',
          color: 'var(--ui-warning)',
        };
      case 'danger':
        return {
          background: 'rgba(239, 68, 68, 0.12)',
          borderColor: 'rgba(239, 68, 68, 0.28)',
          color: 'var(--ui-danger)',
        };
      case 'neutral':
      default:
        return {
          background: 'var(--ui-bg-elevated)',
          borderColor: 'var(--ui-border-color)',
          color: 'var(--ui-text-secondary)',
        };
    }
  })();

  return (
    <span
      className={clsx('ui-badge', className)}
      style={{ ...toneStyle, ...style }}
      {...rest}
    >
      {icon && <span className="inline-flex items-center shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};

export interface PrecisionGaugeProps {
  label: string;
  value: number;
  max: number;
  unit?: string;
  displayValue?: string;
  tone?: 'accent' | 'secondary' | 'success' | 'warning' | 'danger';
  ticks?: number;
  className?: string;
}

export const PrecisionGauge: React.FC<PrecisionGaugeProps> = ({
  label,
  value,
  max,
  unit = '',
  displayValue,
  tone = 'accent',
  ticks = 12,
  className,
}) => {
  const safeMax = max <= 0 ? 1 : max;
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const pct = Math.round(ratio * 100);

  const fillVar =
    tone === 'secondary'
      ? 'var(--ui-accent-secondary)'
      : tone === 'success'
        ? 'var(--ui-success)'
        : tone === 'warning'
          ? 'var(--ui-warning)'
          : tone === 'danger'
            ? 'var(--ui-danger)'
            : 'var(--ui-accent)';

  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span
          className="font-medium truncate"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          {label}
        </span>
        <span
          className="font-mono-tech font-semibold tabular-nums shrink-0"
          style={{ color: 'var(--ui-text-primary)' }}
        >
          {displayValue ?? `${value}${unit ? ` ${unit}` : ''}`}
        </span>
      </div>
      <div
        className="relative h-2.5 w-full overflow-hidden"
        style={{
          background: 'var(--ui-bg-elevated)',
          border: '1px solid var(--ui-border-color)',
          borderRadius: 'var(--ui-radius-pill)',
        }}
      >
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            background: fillVar,
          }}
        />
        <div className="absolute inset-0 flex justify-between pointer-events-none px-[1px]">
          {Array.from({ length: Math.max(2, ticks) }).map((_, idx) => (
            <span
              key={idx}
              className="h-full w-[1px] opacity-25"
              style={{ background: 'var(--ui-bg-canvas)' }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export interface LoaderBadgeProps {
  loader: ModLoaderType;
  version?: string | null;
  className?: string;
}

export const LoaderBadge: React.FC<LoaderBadgeProps> = ({
  loader,
  version,
  className,
}) => {
  const meta = (() => {
    switch (loader) {
      case 'Fabric':
        return {
          icon: <Feather className="h-3 w-3" />,
          tone: 'accent' as const,
        };
      case 'Quilt':
        return {
          icon: <Sparkles className="h-3 w-3" />,
          tone: 'secondary' as const,
        };
      case 'Forge':
        return {
          icon: <Anvil className="h-3 w-3" />,
          tone: 'warning' as const,
        };
      case 'NeoForge':
        return {
          icon: <Flame className="h-3 w-3" />,
          tone: 'danger' as const,
        };
      case 'Vanilla':
      default:
        return {
          icon: <Box className="h-3 w-3" />,
          tone: 'success' as const,
        };
    }
  })();

  return (
    <UiverseBadge tone={meta.tone} icon={meta.icon} className={className}>
      {loader}
      {version ? ` ${version}` : ''}
    </UiverseBadge>
  );
};

export interface UiverseSelectOption {
  value: string;
  label: string;
}

export interface UiverseSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: UiverseSelectOption[];
  placeholder?: string;
  className?: string;
  menuClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  size?: 'sm' | 'md';
}

export const UiverseSelect: React.FC<UiverseSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className,
  menuClassName,
  disabled = false,
  ariaLabel,
  size = 'md',
}) => {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    if (!rootRef.current) return;
    const rect = rootRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 240 && rect.top > spaceBelow;
    const maxW = Math.min(320, Math.max(120, window.innerWidth - 16));
    const estimatedW = Math.min(maxW, Math.max(rect.width, 180));
    const clampedLeft = Math.max(8, Math.min(rect.left, window.innerWidth - estimatedW - 8));

    if (openUp) {
      setMenuStyle({
        position: 'fixed',
        zIndex: 9999,
        left: clampedLeft,
        bottom: window.innerHeight - rect.top + 6,
        minWidth: rect.width,
        maxWidth: maxW,
        maxHeight: Math.min(240, Math.max(120, rect.top - 12)),
      });
    } else {
      setMenuStyle({
        position: 'fixed',
        zIndex: 9999,
        left: clampedLeft,
        top: rect.bottom + 6,
        minWidth: rect.width,
        maxWidth: maxW,
        maxHeight: Math.min(240, Math.max(120, spaceBelow - 12)),
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open) {
      updatePosition();
    }
    setOpen((prev) => !prev);
  };

  const selectedOption = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={clsx('relative inline-block min-w-0', className)}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={handleToggle}
        className={clsx(
          'ui-input flex items-center justify-between gap-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
          size === 'sm' ? 'min-h-[34px] px-2.5 py-1 text-xs' : 'min-h-[40px] px-3 py-2 text-xs',
        )}
        style={{
          borderColor: open ? 'var(--ui-accent)' : undefined,
          boxShadow: open ? 'var(--ui-glow-accent)' : undefined,
        }}
      >
        <span className="truncate font-medium">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={clsx(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
            open && 'rotate-180',
          )}
          style={{ color: open ? 'var(--ui-accent)' : 'var(--ui-text-muted)' }}
        />
      </button>

      {open &&
        menuStyle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            className={clsx(
              'ui-popover-enter w-max overflow-y-auto p-1.5 flex flex-col gap-0.5',
              menuClassName,
            )}
            style={{
              ...menuStyle,
              background: 'var(--ui-bg-surface)',
              backdropFilter: 'var(--ui-backdrop-blur)',
              WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
              border: 'var(--ui-border-width) solid var(--ui-border-strong)',
              borderRadius: 'var(--ui-radius-card)',
              boxShadow: 'var(--ui-shadow-card), 0 12px 28px rgba(0, 0, 0, 0.35)',
            }}
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between gap-2.5 w-full px-2.5 py-1.5 text-xs text-left transition-colors"
                  style={{
                    borderRadius: 'var(--ui-radius-control)',
                    background: active ? 'var(--ui-bg-elevated)' : 'transparent',
                    color: active ? 'var(--ui-accent)' : 'var(--ui-text-primary)',
                    fontWeight: active ? 600 : 500,
                  }}
                  onMouseEnter={(e) => {
                    if (!active) {
                      e.currentTarget.style.background = 'var(--ui-bg-elevated)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!active) {
                      e.currentTarget.style.background = 'transparent';
                    }
                  }}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-accent)' }} />
                  )}
                </button>
              );
            })}
            {options.length === 0 && (
              <div className="px-2.5 py-2 text-xs opacity-60">Empty</div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
};
