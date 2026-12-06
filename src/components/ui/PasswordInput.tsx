import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  disabled?: boolean;
  /** Accessible name for the field, e.g. "Password", "Current password". */
  label: string;
}

/**
 * Password field with exactly ONE reveal toggle.
 *
 * The native browser/WebView2 reveal eye (`::-ms-reveal`) is suppressed via
 * the `password-input` class in index.css, so the custom button below is the
 * only eye ever shown — no duplicate icons, on any platform.
 */
export function PasswordInput({
  value,
  onChange,
  id,
  name,
  placeholder,
  autoComplete,
  required,
  minLength,
  maxLength,
  disabled,
  label,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div
      className="relative flex items-center rounded-[5px] border transition-colors focus-within:border-[var(--accent-brand)]"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <input
        id={inputId}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        required={required}
        minLength={minLength}
        maxLength={maxLength}
        autoComplete={autoComplete}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="password-input w-full bg-transparent px-3.5 py-2.5 text-sm outline-none disabled:opacity-60"
        style={{ color: 'var(--text-primary)' }}
      />
      <button
        type="button"
        aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        aria-pressed={visible}
        aria-controls={inputId}
        disabled={disabled}
        onClick={() => setVisible((v) => !v)}
        className="mr-1 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent-brand)] disabled:opacity-50"
        style={{ color: 'var(--text-secondary)' }}
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
