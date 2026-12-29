import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Expand, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { optimizeItemImage } from '../../lib/imageOptimization';
import { formatFileSize } from '../../lib/uploadHelpers';
import { ImageLightboxModal } from './ImageLightboxModal';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface SelectedPhotoItem {
  id: string;
  file: File;
  originalSize: number;
  previewUrl: string;
  optimizing: boolean;
}

interface MultiPhotoPickerProps {
  id: string;
  label: string;
  disabled?: boolean;
  maxFiles?: number;
  onChange: (files: File[], isOptimizing: boolean, error: string | null) => void;
}

export function MultiPhotoPicker({
  id,
  label,
  disabled = false,
  maxFiles = 4,
  onChange,
}: MultiPhotoPickerProps) {
  const [items, setItems] = useState<SelectedPhotoItem[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<SelectedPhotoItem[]>([]);
  const tokenRef = useRef(0);
  const onChangeRef = useRef(onChange);
  const shouldSyncParentRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    itemsRef.current = items;
    if (!shouldSyncParentRef.current) return;
    shouldSyncParentRef.current = false;
    onChangeRef.current(
      items.map((i) => i.file),
      items.some((i) => i.optimizing),
      localError,
    );
  }, [items, localError]);

  useEffect(() => {
    return () => {
      for (const entry of itemsRef.current) {
        URL.revokeObjectURL(entry.previewUrl);
      }
    };
  }, []);

  const clearAll = () => {
    tokenRef.current += 1;
    for (const entry of itemsRef.current) {
      URL.revokeObjectURL(entry.previewUrl);
    }
    shouldSyncParentRef.current = true;
    setItems([]);
    setLocalError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeOne = (entryId: string) => {
    const removed = items.find((i) => i.id === entryId);
    if (removed) {
      URL.revokeObjectURL(removed.previewUrl);
    }
    const next = items.filter((i) => i.id !== entryId);
    shouldSyncParentRef.current = true;
    setItems(next);
    setLocalError(null);
  };

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(event.target.files ?? []);
    if (chosen.length === 0) return;

    const availableSlots = maxFiles - items.length;
    if (availableSlots <= 0) {
      const msg = `Maximum of ${maxFiles} photos reached. Remove one before adding more.`;
      setLocalError(msg);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    const batch = chosen.slice(0, availableSlots);
    for (const f of batch) {
      if (!ALLOWED_IMAGE_TYPES.has(f.type)) {
        const msg = `Unsupported format for "${f.name}". Upload JPG, PNG, or WebP images.`;
        setLocalError(msg);
        onChangeRef.current(
          items.map((i) => i.file),
          false,
          msg,
        );
        if (inputRef.current) inputRef.current.value = '';
        return;
      }
      if (f.size > MAX_PHOTO_BYTES) {
        const msg = `"${f.name}" exceeds the 5 MB upload limit.`;
        setLocalError(msg);
        onChangeRef.current(
          items.map((i) => i.file),
          false,
          msg,
        );
        if (inputRef.current) inputRef.current.value = '';
        return;
      }
    }

    const currentToken = tokenRef.current;
    const newEntries: SelectedPhotoItem[] = batch.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      originalSize: file.size,
      previewUrl: URL.createObjectURL(file),
      optimizing: true,
    }));

    const combined = [...items, ...newEntries];
    shouldSyncParentRef.current = true;
    setLocalError(null);
    setItems(combined);
    if (inputRef.current) inputRef.current.value = '';

    for (const entry of newEntries) {
      void optimizeItemImage(entry.file).then((result) => {
        if (tokenRef.current !== currentToken) return;
        shouldSyncParentRef.current = true;
        setItems((prev) =>
          prev.map((row) =>
            row.id === entry.id
              ? { ...row, file: result.file, optimizing: false }
              : row,
          ),
        );
      });
    }
  };

  return (
    <div className="min-w-0 space-y-3 border border-swiss-black bg-swiss-surface p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-swiss-black"
        >
          {label} (Max {maxFiles} · 5 MB each · JPG/PNG/WebP)
        </label>
        {items.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={clearAll}
            className="inline-flex items-center gap-1 font-mono text-xs uppercase text-swiss-red hover:underline"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear All ({items.length})</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <label
          htmlFor={id}
          className={`inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 border border-swiss-black bg-white px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-swiss-black hover:bg-swiss-black hover:text-white sm:w-auto ${
            disabled ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          <ImagePlus className="h-4 w-4" />
          <span>{items.length > 0 ? 'Add Another Photo' : 'Select Item Photos'}</span>
        </label>
        <input
          ref={inputRef}
          id={id}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={disabled}
          onChange={handleFileSelect}
          className="sr-only"
        />

        {items.length === 0 && (
          <p className="font-mono text-xs text-swiss-muted">
            Select up to {maxFiles} clear photos to preview before upload.
          </p>
        )}
      </div>

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {items.map((entry, idx) => (
            <div
              key={entry.id}
              className="relative border border-swiss-black bg-white p-2"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeOne(entry.id)}
                aria-label={`Remove ${entry.file.name}`}
                className="absolute right-1 top-1 z-10 border border-swiss-black bg-white p-1 text-swiss-black hover:bg-swiss-red hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewIndex(idx)}
                className="group relative block h-28 w-full cursor-zoom-in overflow-hidden border border-swiss-line bg-swiss-surface p-1"
                title="Click to preview full photo"
              >
                <img
                  src={entry.previewUrl}
                  alt={entry.file.name}
                  className="h-full w-full object-contain"
                />
                <span className="pointer-events-none absolute bottom-1 right-1 border border-swiss-black bg-white/95 p-1 text-swiss-black opacity-90 group-hover:bg-swiss-black group-hover:text-white">
                  <Expand className="h-3 w-3" />
                </span>
              </button>
              <div className="mt-1.5 font-mono text-[10px]">
                <p className="truncate font-semibold text-swiss-black">
                  {entry.file.name}
                </p>
                <p className="flex items-center gap-1 text-swiss-muted">
                  {entry.optimizing && <Loader2 className="h-3 w-3 animate-spin text-swiss-red" />}
                  <span>
                    {formatFileSize(entry.file.size)}
                    {!entry.optimizing && entry.file.size < entry.originalSize
                      ? ` (from ${formatFileSize(entry.originalSize)})`
                      : ''}
                  </span>
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {localError && <p className="font-mono text-[11px] text-swiss-red">{localError}</p>}

      <ImageLightboxModal
        isOpen={previewIndex !== null}
        images={items.map((i) => i.previewUrl)}
        initialIndex={previewIndex ?? 0}
        title="Selected Photo Preview"
        subtitle={items[previewIndex ?? 0]?.file.name}
        onClose={() => setPreviewIndex(null)}
      />
    </div>
  );
}
