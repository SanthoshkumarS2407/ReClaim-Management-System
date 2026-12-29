import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';

interface ImageLightboxModalProps {
  isOpen: boolean;
  images: string[];
  initialIndex?: number;
  title: string;
  subtitle?: string;
  illustrativeNotice?: string | null;
  onClose: () => void;
}

function ImageLightboxContent({
  images,
  initialIndex,
  title,
  subtitle,
  illustrativeNotice,
  onClose,
}: Omit<ImageLightboxModalProps, 'isOpen'> & { initialIndex: number }) {
  const [index, setIndex] = useState(
    initialIndex >= 0 && initialIndex < images.length ? initialIndex : 0,
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      } else if (ev.key === 'ArrowRight' && images.length > 1) {
        setIndex((prev) => (prev + 1) % images.length);
      } else if (ev.key === 'ArrowLeft' && images.length > 1) {
        setIndex((prev) => (prev - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, onClose]);

  const safeIndex = Math.min(index, images.length - 1);
  const currentUrl = images[safeIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Full size photo for ${title}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden border border-swiss-black bg-white"
      >
        <div className="flex items-start justify-between gap-3 border-b border-swiss-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            {subtitle && (
              <p className="font-mono text-[11px] font-bold uppercase text-swiss-red">
                {subtitle}
              </p>
            )}
            <h3 className="truncate font-display text-base font-bold text-swiss-black sm:text-lg">
              {title}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {images.length > 1 && (
              <span className="border border-swiss-line bg-swiss-surface px-2 py-1 font-mono text-[11px] text-swiss-black">
                {safeIndex + 1} / {images.length}
              </span>
            )}
            <a
              href={currentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 border border-swiss-black px-2.5 py-1.5 font-mono text-[11px] uppercase text-swiss-black hover:bg-swiss-surface"
              title="Open image in new tab"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Original</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close full photo"
              className="border border-swiss-black p-1.5 text-swiss-black hover:bg-swiss-red hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-[260px] flex-1 flex-col items-center justify-center bg-swiss-surface p-3 sm:p-5">
          {illustrativeNotice && (
            <div className="mb-3 w-full border border-swiss-black bg-white px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-swiss-black">
              {illustrativeNotice}
            </div>
          )}
          <img
            src={currentUrl}
            alt={`${title} (${safeIndex + 1})`}
            className="max-h-[68vh] w-auto max-w-full object-contain"
          />

          {images.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() =>
                  setIndex((prev) => (prev - 1 + images.length) % images.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 border border-swiss-black bg-white/95 p-2 text-swiss-black hover:bg-swiss-black hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setIndex((prev) => (prev + 1) % images.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 border border-swiss-black bg-white/95 p-2 text-swiss-black hover:bg-swiss-black hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-t border-swiss-line bg-white p-3">
            {images.map((url, idx) => (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={() => setIndex(idx)}
                className={`h-14 w-16 shrink-0 overflow-hidden border bg-swiss-surface p-0.5 ${
                  safeIndex === idx
                    ? 'border-swiss-red ring-1 ring-swiss-red'
                    : 'border-swiss-line'
                }`}
              >
                <img
                  src={url}
                  alt={`${title} thumbnail ${idx + 1}`}
                  className="h-full w-full object-contain"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ImageLightboxModal({
  isOpen,
  images,
  initialIndex = 0,
  title,
  subtitle,
  illustrativeNotice,
  onClose,
}: ImageLightboxModalProps) {
  const validImages = images.filter(Boolean);
  if (!isOpen || validImages.length === 0) {
    return null;
  }

  return (
    <ImageLightboxContent
      key={`${initialIndex}-${validImages[0]}`}
      images={validImages}
      initialIndex={initialIndex}
      title={title}
      subtitle={subtitle}
      illustrativeNotice={illustrativeNotice}
      onClose={onClose}
    />
  );
}
