export interface OptimizedImageResult {
  file: File;
  originalSize: number;
  optimizedSize: number;
  wasOptimized: boolean;
}

const OPTIMIZATION_SIZE_THRESHOLD_BYTES = 350 * 1024;
const MAX_DIMENSION_PX = 1600;
const WEBP_QUALITY = 0.84;
const JPEG_QUALITY = 0.86;

const replaceExtension = (filename: string, ext: string): string => {
  const base = filename.replace(/\.[^.]+$/, '');
  return `${base || 'found-item-photo'}.${ext}`;
};

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });

const loadDrawableDimensions = async (
  file: File,
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> => {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode selected image.'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
};

/**
 * Downscales and re-encodes oversized photos in the browser (preserving
 * aspect ratio up to 1600px) so multi-megabyte raw PNGs upload reliably
 * over slow links while small files pass through untouched.
 */
export const optimizeItemImage = async (
  file: File,
): Promise<OptimizedImageResult> => {
  const unchanged: OptimizedImageResult = {
    file,
    originalSize: file.size,
    optimizedSize: file.size,
    wasOptimized: false,
  };

  if (typeof document === 'undefined' || file.size === 0) {
    return unchanged;
  }

  let drawable: Awaited<ReturnType<typeof loadDrawableDimensions>> | null = null;
  try {
    drawable = await loadDrawableDimensions(file);
    const { width, height } = drawable;
    if (width <= 0 || height <= 0) {
      return unchanged;
    }

    const needsResize = width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX;
    const needsCompression = file.size > OPTIMIZATION_SIZE_THRESHOLD_BYTES;
    if (!needsResize && !needsCompression) {
      return unchanged;
    }

    const scale = needsResize
      ? MAX_DIMENSION_PX / Math.max(width, height)
      : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return unchanged;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    drawable.draw(ctx, targetWidth, targetHeight);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);
    const candidateBlob =
      webpBlob && webpBlob.type === 'image/webp'
        ? webpBlob
        : await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);

    if (!candidateBlob || candidateBlob.size === 0 || candidateBlob.size >= file.size) {
      return unchanged;
    }

    const ext = candidateBlob.type === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([candidateBlob], replaceExtension(file.name, ext), {
      type: candidateBlob.type,
      lastModified: file.lastModified,
    });

    return {
      file: optimizedFile,
      originalSize: file.size,
      optimizedSize: optimizedFile.size,
      wasOptimized: true,
    };
  } catch {
    return unchanged;
  } finally {
    drawable?.cleanup();
  }
};

export const optimizeFoundItemImage = optimizeItemImage;
