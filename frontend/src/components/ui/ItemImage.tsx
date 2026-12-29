import { useState } from 'react';
import { Expand, Image as ImageIcon, Loader2, RefreshCw } from 'lucide-react';
import { resolveCategoryFallbackImage } from '../../data/categories';
import { ImageLightboxModal } from './ImageLightboxModal';

interface ItemImageProps {
  src?: string | null;
  alt: string;
  category?: string | null;
  titleHint?: string | null;
  disableCategoryFallback?: boolean;
  compact?: boolean;
  className?: string;
  imgClassName?: string;
  fit?: 'contain' | 'cover';
  emptyLabel?: string;
  zoomable?: boolean;
  fullUrls?: string[];
  lightboxTitle?: string;
  lightboxSubtitle?: string;
}

export function ItemImage({
  src,
  alt,
  category,
  titleHint,
  disableCategoryFallback = false,
  compact = false,
  className = 'h-44 w-full border border-swiss-line bg-swiss-surface',
  imgClassName,
  fit = 'contain',
  emptyLabel = 'No Photo Available',
  zoomable = false,
  fullUrls,
  lightboxTitle,
  lightboxSubtitle,
}: ItemImageProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const normalizedSrc = typeof src === 'string' && src.trim() ? src.trim() : null;
  const fallback =
    !normalizedSrc && !disableCategoryFallback
      ? resolveCategoryFallbackImage(category, titleHint ?? alt)
      : null;

  const isIllustrativeFallback = !normalizedSrc && Boolean(fallback);
  const displayBaseSrc = normalizedSrc ?? fallback?.url ?? null;

  const isCompactBox =
    compact ||
    className.includes('h-10') ||
    className.includes('h-12') ||
    className.includes('h-14') ||
    className.includes('h-16');

  const effectiveImgClass =
    imgClassName ??
    `h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain bg-swiss-surface'}`;

  if (!displayBaseSrc) {
    return (
      <div
        title={emptyLabel}
        aria-label={emptyLabel}
        data-image-kind="no-photo"
        className={`flex flex-col items-center justify-center gap-1 px-1.5 text-center text-swiss-muted ${className}`}
      >
        <ImageIcon className={isCompactBox ? 'h-3.5 w-3.5' : 'h-6 w-6'} />
        <span
          className={`font-mono uppercase tracking-wider ${
            isCompactBox ? 'text-[8px] leading-tight' : 'text-[10px]'
          }`}
        >
          {isCompactBox ? 'No Photo' : emptyLabel}
        </span>
      </div>
    );
  }

  const effectiveSrc =
    retryCount > 0 && normalizedSrc
      ? `${displayBaseSrc}${displayBaseSrc.includes('?') ? '&' : '?'}slf_retry=${retryCount}`
      : displayBaseSrc;
  const hasError = erroredSrc === effectiveSrc;
  const isLoaded = loadedSrc === effectiveSrc;
  const gallery =
    normalizedSrc && fullUrls && fullUrls.filter(Boolean).length > 0
      ? fullUrls.filter(Boolean)
      : [displayBaseSrc];

  if (hasError) {
    if (isIllustrativeFallback) {
      return (
        <div
          title={emptyLabel}
          aria-label={emptyLabel}
          data-image-kind="no-photo"
          className={`flex flex-col items-center justify-center gap-1 px-1.5 text-center text-swiss-muted ${className}`}
        >
          <ImageIcon className={isCompactBox ? 'h-3.5 w-3.5' : 'h-6 w-6'} />
          <span
            className={`font-mono uppercase tracking-wider ${
              isCompactBox ? 'text-[8px] leading-tight' : 'text-[10px]'
            }`}
          >
            {isCompactBox ? 'No Photo' : emptyLabel}
          </span>
        </div>
      );
    }

    return (
      <div
        title="Image unavailable"
        data-image-kind="error-photo"
        className={`flex flex-col items-center justify-center gap-1.5 px-2 text-center text-swiss-muted ${className}`}
      >
        <ImageIcon className="h-5 w-5 text-swiss-red" />
        {!isCompactBox && (
          <>
            <span className="font-mono text-[10px] uppercase tracking-wider text-swiss-red">
              Image unavailable
            </span>
            <button
              type="button"
              onClick={() => {
                setErroredSrc(null);
                setRetryCount((c) => c + 1);
              }}
              className="inline-flex items-center gap-1 border border-swiss-black bg-white px-2 py-0.5 font-mono text-[10px] uppercase text-swiss-black hover:bg-swiss-surface"
            >
              <RefreshCw className="h-2.5 w-2.5" />
              <span>Retry</span>
            </button>
          </>
        )}
      </div>
    );
  }

  const illustrativeBannerText = fallback
    ? `Illustrative Category Photo (${fallback.categoryLabel}) — Not an actual photograph of this item`
    : null;

  const content = (
    <div
      className={`group relative overflow-hidden ${className}`}
      title={illustrativeBannerText ?? alt}
      data-image-kind={isIllustrativeFallback ? 'illustrative-category' : 'uploaded-photo'}
    >
      {!isLoaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-swiss-surface">
          <Loader2 className={`${isCompactBox ? 'h-3.5 w-3.5' : 'h-5 w-5'} animate-spin text-swiss-muted`} />
        </div>
      )}
      <img
        src={effectiveSrc}
        alt={isIllustrativeFallback && fallback ? `${alt} (illustrative ${fallback.categoryLabel} category image)` : alt}
        loading="eager"
        decoding="async"
        onLoad={() => setLoadedSrc(effectiveSrc)}
        onError={() => setErroredSrc(effectiveSrc)}
        className={`${effectiveImgClass} transition-opacity duration-200 ${
          isLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {isIllustrativeFallback && isLoaded && (
        isCompactBox ? (
          <span className="pointer-events-none absolute left-0.5 top-0.5 bg-swiss-black/85 px-1 py-0.5 font-mono text-[8px] font-bold uppercase leading-none text-white">
            REF
          </span>
        ) : (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 border-t border-swiss-black/20 bg-white/95 px-2.5 py-1">
            <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-wide text-swiss-black">
              Illustrative Category Image · Not Actual Object
            </span>
          </div>
        )
      )}
      {zoomable && isLoaded && !isCompactBox && (
        <span
          className={`pointer-events-none absolute right-2 inline-flex items-center gap-1 border border-swiss-black bg-white/95 px-2 py-1 font-mono text-[10px] font-semibold uppercase text-swiss-black opacity-90 group-hover:bg-swiss-black group-hover:text-white ${
            isIllustrativeFallback ? 'top-2' : 'bottom-2'
          }`}
        >
          <Expand className="h-3 w-3" />
          <span className="hidden sm:inline">Full View</span>
        </span>
      )}
    </div>
  );

  if (!zoomable) {
    return content;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="block w-full cursor-zoom-in text-left focus:outline-none"
        aria-label={`View full image for ${alt}`}
      >
        {content}
      </button>
      <ImageLightboxModal
        isOpen={lightboxOpen}
        images={gallery}
        title={lightboxTitle ?? alt}
        subtitle={lightboxSubtitle}
        illustrativeNotice={illustrativeBannerText}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  );
}
