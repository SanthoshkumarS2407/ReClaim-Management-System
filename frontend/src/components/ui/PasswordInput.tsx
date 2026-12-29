import { InputHTMLAttributes, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
}

export function PasswordInput({
  id,
  label,
  error,
  hint,
  className = '',
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`w-full border bg-white px-3.5 py-2.5 pr-11 text-sm text-swiss-black placeholder:text-neutral-400 focus:outline-none ${
            error
              ? 'border-swiss-red focus:border-swiss-red'
              : 'border-swiss-black focus:border-swiss-red'
          } ${className}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          {...props}
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center border-l border-swiss-line text-swiss-muted transition-colors hover:bg-swiss-surface hover:text-swiss-black"
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {error ? (
        <p id={`${id}-error`} className="font-mono text-[11px] text-swiss-red">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="font-mono text-[11px] text-swiss-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
