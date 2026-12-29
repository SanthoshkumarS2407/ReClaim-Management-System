import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { env, isCloudinaryConfigured } from '../config/env';
import { detectImageSignature } from '../middleware/uploadMiddleware';
import { MediaAssetMetadata } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';

export const CLOUDINARY_FOLDERS = {
  lostItems: 'smart-lost-found/lost-items',
  foundItems: 'smart-lost-found/found-items',
  claimEvidence: 'smart-lost-found/claim-evidence',
} as const;

let configuredSignature = '';

const ensureCloudinaryClient = (): void => {
  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      503,
      'Cloudinary credentials are not configured on the backend server.',
      'CLOUDINARY_NOT_CONFIGURED',
    );
  }

  const nextSignature = `${env.cloudinary.cloudName}:${env.cloudinary.apiKey}`;
  if (configuredSignature !== nextSignature) {
    cloudinary.config({
      cloud_name: env.cloudinary.cloudName,
      api_key: env.cloudinary.apiKey,
      api_secret: env.cloudinary.apiSecret,
      secure: true,
    });
    configuredSignature = nextSignature;
  }
};

export const isCloudinaryUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname === 'res.cloudinary.com' || parsed.hostname.endsWith('.cloudinary.com');
  } catch {
    return false;
  }
};

export const isRemoteImageUrl = (value: string): boolean => {
  const trimmed = value.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
};

export const buildCloudinaryTransformUrl = (
  secureUrl: string,
  transformation: string,
): string => {
  if (!isCloudinaryUrl(secureUrl)) {
    return secureUrl;
  }
  const marker = '/image/upload/';
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) {
    return secureUrl;
  }
  const prefix = secureUrl.slice(0, idx + marker.length);
  const remainder = secureUrl.slice(idx + marker.length);
  if (remainder.startsWith(transformation)) {
    return secureUrl;
  }
  return `${prefix}${transformation}/${remainder}`;
};

export const deriveCloudinaryThumbnailUrl = (secureUrl: string): string =>
  buildCloudinaryTransformUrl(secureUrl, 'c_fill,g_auto,w_480,h_360,q_auto,f_auto');

export const deriveCloudinaryDisplayUrl = (secureUrl: string): string =>
  buildCloudinaryTransformUrl(secureUrl, 'c_limit,w_1280,q_auto,f_auto');

export const extractCloudinaryPublicIdFromUrl = (secureUrl: string): string | null => {
  if (!isCloudinaryUrl(secureUrl)) {
    return null;
  }
  const marker = '/image/upload/';
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) {
    return null;
  }
  const tail = secureUrl.slice(idx + marker.length).split('?')[0];
  const segments = tail.split('/').filter(Boolean);
  const versionIdx = segments.findIndex((seg) => /^v\d+$/.test(seg));
  const publicIdParts =
    versionIdx !== -1 ? segments.slice(versionIdx + 1) : segments;
  if (publicIdParts.length === 0) {
    return null;
  }
  const joined = publicIdParts.join('/');
  return joined.replace(/\.[^.]+$/, '') || null;
};

export const uploadBufferToCloudinary = async (options: {
  buffer: Buffer;
  folder: string;
  publicIdHint: string;
  tags?: string[];
}): Promise<MediaAssetMetadata> => {
  ensureCloudinaryClient();

  const detected = detectImageSignature(options.buffer);
  if (!detected) {
    throw new ApiError(
      400,
      'Invalid image file content. Upload a genuine JPG, PNG, or WebP image.',
      'INVALID_IMAGE_SIGNATURE',
    );
  }

  const safeHint = options.publicIdHint.replace(/[^a-zA-Z0-9_-]/g, '-');

  const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        public_id: safeHint,
        unique_filename: true,
        overwrite: false,
        resource_type: 'image',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        tags: options.tags,
      },
      (err, result) => {
        if (err || !result) {
          reject(err ?? new Error('Empty upload response from Cloudinary.'));
          return;
        }
        resolve(result);
      },
    );
    stream.end(options.buffer);
  }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Cloudinary upload failed (${options.folder}/${safeHint}): ${message}`);
    throw new ApiError(
      502,
      `Failed to upload image to Cloudinary: ${message}`,
      'CLOUDINARY_UPLOAD_FAILED',
    );
  });

  const displayUrl = deriveCloudinaryDisplayUrl(uploaded.secure_url);
  const thumbnailUrl = deriveCloudinaryThumbnailUrl(uploaded.secure_url);

  return {
    provider: 'cloudinary',
    public_id: uploaded.public_id,
    secure_url: uploaded.secure_url,
    thumbnail_url: thumbnailUrl,
    display_url: displayUrl,
    format: uploaded.format ?? detected.extension,
    width: typeof uploaded.width === 'number' ? uploaded.width : null,
    height: typeof uploaded.height === 'number' ? uploaded.height : null,
    bytes: typeof uploaded.bytes === 'number' ? uploaded.bytes : options.buffer.length,
    uploaded_at: new Date().toISOString(),
  };
};

export const deleteCloudinaryAsset = async (publicId: string): Promise<void> => {
  if (!publicId || !isCloudinaryConfigured()) {
    return;
  }

  try {
    ensureCloudinaryClient();
    const res = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });
    if (res?.result && res.result !== 'ok' && res.result !== 'not found') {
      logger.warn(`Cloudinary destroy returned "${res.result}" for ${publicId}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Cloudinary asset deletion failed for ${publicId}: ${msg}`);
  }
};
