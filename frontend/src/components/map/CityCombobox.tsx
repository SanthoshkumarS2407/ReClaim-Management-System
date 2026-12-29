import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, X } from 'lucide-react';
import { CityPreset, TAMIL_NADU_CITIES } from '../../data/locations';

interface CityComboboxProps {
  id?: string;
  value: string;
  onChange: (cityName: string, preset?: CityPreset) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function CityCombobox({
  id,
  value,
  onChange,
  placeholder = 'Select or type city (e.g., Salem, Chennai)...',
  ariaLabel = 'City',
  disabled = false,
  className = '',
}: CityComboboxProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const query = value.trim().toLowerCase();
  const filtered = query
    ? TAMIL_NADU_CITIES.filter(
        (c) =>
          c.name.toLowerCase().includes(query) ||
          c.state.toLowerCase().includes(query),
      )
    : TAMIL_NADU_CITIES;

  const exactPreset = TAMIL_NADU_CITIES.some(
    (c) => c.name.toLowerCase() === query,
  );

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value, undefined);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className="w-full border border-swiss-black bg-white py-2 pl-3 pr-14 text-sm text-swiss-black focus:border-swiss-red focus:outline-none disabled:bg-swiss-surface"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('', undefined);
                setOpen(false);
              }}
              aria-label="Clear city"
              className="p-1 text-swiss-muted hover:text-swiss-red"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Toggle city options"
            className="p-1 text-swiss-muted hover:text-swiss-black disabled:opacity-50"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 divide-y divide-swiss-line overflow-y-auto border border-swiss-black bg-white shadow-lg"
        >
          {filtered.map((city) => (
            <button
              key={city.name}
              type="button"
              role="option"
              aria-selected={value.trim().toLowerCase() === city.name.toLowerCase()}
              onClick={() => {
                onChange(city.name, city);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-swiss-surface"
            >
              <span className="flex items-center gap-1.5 font-medium text-swiss-black">
                <MapPin className="h-3 w-3 shrink-0 text-swiss-red" />
                <span>{city.name}</span>
              </span>
              <span className="font-mono text-[10px] uppercase text-swiss-muted">
                {city.state}
              </span>
            </button>
          ))}

          {value.trim() && !exactPreset && (
            <button
              type="button"
              onClick={() => {
                onChange(value.trim(), undefined);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between bg-swiss-surface px-3 py-2 text-left font-mono text-[11px] text-swiss-black hover:bg-white"
            >
              <span>Use custom city: &ldquo;{value.trim()}&rdquo;</span>
              <span className="text-swiss-red">Manual</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
