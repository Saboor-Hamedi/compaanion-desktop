import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface BentoSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface BentoSelectProps<T extends string = string> {
  value: T;
  options: Array<BentoSelectOption<T>>;
  onChange: (value: T) => void;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  shape?: 'pill' | 'rounded';
  align?: 'left' | 'right';
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
  openUpward: boolean;
}

export function BentoSelect<T extends string = string>({
  value,
  options,
  onChange,
  id,
  ariaLabel,
  placeholder = 'Select…',
  disabled = false,
  size = 'md',
  shape = 'pill',
  align = 'left',
  className = '',
}: BentoSelectProps<T>) {
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const rowHeight = size === 'sm' ? 32 : 36;
    const estimatedMenuHeight = Math.min(options.length * rowHeight + 10, 260);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedMenuHeight + 16 && rect.top > spaceBelow;
    const minWidth = Math.max(rect.width, 136);

    let left = align === 'right' ? rect.right - minWidth : rect.left;
    left = Math.max(10, Math.min(left, window.innerWidth - minWidth - 10));

    setPos({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      minWidth,
      openUpward,
    });
  }, [align, options.length, size]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightedIndex(idx >= 0 ? idx : options.findIndex((o) => !o.disabled));
  }, [open, options, updatePosition, value]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          for (let step = 1; step <= options.length; step++) {
            const next = (prev + step + options.length) % options.length;
            if (!options[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          for (let step = 1; step <= options.length; step++) {
            const next = (prev - step + options.length) % options.length;
            if (!options[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const chosen = options[highlightedIndex];
        if (chosen && !chosen.disabled) {
          onChange(chosen.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const handleWindowChange = () => updatePosition();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange, true);
    };
  }, [highlightedIndex, onChange, open, options, updatePosition]);

  const triggerSizing =
    size === 'sm'
      ? 'h-8 px-3 text-xs gap-1.5'
      : 'h-9 px-3.5 text-sm gap-2';
  const optionSizing =
    size === 'sm'
      ? 'h-8 px-2.5 text-xs'
      : 'h-9 px-3 text-sm';
  const triggerRadius = shape === 'pill' ? 'rounded-full' : 'rounded-xl';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`bento-input inline-flex cursor-pointer items-center justify-between font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 ${triggerSizing} ${triggerRadius} ${className}`}
        style={{
          backgroundColor: open ? 'var(--bg-surface)' : undefined,
          borderColor: open
            ? 'color-mix(in srgb, var(--accent-brand) 55%, var(--border-strong))'
            : undefined,
          boxShadow: open
            ? '0 0 0 3px color-mix(in srgb, var(--accent-brand) 14%, transparent)'
            : undefined,
        }}
      >
        <span className="truncate text-left" style={{ color: 'var(--text-primary)' }}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-secondary)' }}
          aria-hidden="true"
        />
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="bento-select-popover fixed z-[90] max-h-64 overflow-y-auto p-1"
            style={{
              top: pos.openUpward ? undefined : pos.top,
              bottom: pos.openUpward ? window.innerHeight - pos.top : undefined,
              left: pos.left,
              width: pos.minWidth,
              minWidth: pos.minWidth,
              maxWidth: 'min(320px, calc(100vw - 20px))',
            }}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl text-left font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${optionSizing}`}
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--tint-accent-bg)'
                      : isHighlighted
                      ? 'var(--bg-muted)'
                      : 'transparent',
                    color: isSelected ? 'var(--accent-brand)' : 'var(--text-primary)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{opt.label}</p>
                    {opt.description && (
                      <p
                        className="mt-0.5 truncate text-[11px] font-normal"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {opt.description}
                      </p>
                    )}
                  </div>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--accent-brand)' }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
