import { RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const ALLOWED_MIME_TYPES = new Set<string>(['image/jpeg', 'image/png', 'image/webp']);

export const detectImageSignature = (
  buffer: Buffer,
): { mime: AllowedImageMime; extension: 'jpg' | 'png' | 'webp' } | null => {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', extension: 'webp' };
  }

  return null;
};

const maxFileSizeBytes = env.maxFileSizeMb * 1024 * 1024;
export const MAX_ITEM_PHOTOS = 4;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: MAX_ITEM_PHOTOS,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      callback(
        new ApiError(
          400,
          'Unsupported image format. Please upload a JPG, PNG, or WebP image.',
          'INVALID_FILE_TYPE',
        ),
      );
      return;
    }
    callback(null, true);
  },
});

export const extractUploadedPhotoFiles = (
  req: Parameters<RequestHandler>[0],
): Express.Multer.File[] => {
  const fieldMap = req.files as Record<string, Express.Multer.File[]> | undefined;
  if (fieldMap) {
    const collected: Express.Multer.File[] = [];
    if (Array.isArray(fieldMap.photo)) {
      collected.push(...fieldMap.photo);
    }
    if (Array.isArray(fieldMap.photos)) {
      collected.push(...fieldMap.photos);
    }
    if (collected.length > 0) {
      return collected.slice(0, MAX_ITEM_PHOTOS);
    }
  }
  return req.file ? [req.file] : [];
};

export const uploadItemPhotos: RequestHandler = (req, res, next) => {
  const middleware = upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'photos', maxCount: MAX_ITEM_PHOTOS },
  ]);
  middleware(req, res, (err: unknown) => {
    if (!err) {
      const collected = extractUploadedPhotoFiles(req);
      if (collected.length > 0 && !req.file) {
        req.file = collected[0];
      }
      next();
      return;
    }

    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new ApiError(
            400,
            `Image file exceeds the ${env.maxFileSizeMb} MB size limit.`,
            'FILE_TOO_LARGE',
          ),
        );
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        next(
          new ApiError(
            400,
            `You may upload at most ${MAX_ITEM_PHOTOS} images per item.`,
            'TOO_MANY_FILES',
          ),
        );
        return;
      }
      next(new ApiError(400, err.message, 'UPLOAD_ERROR'));
      return;
    }

    next(err);
  });
};

export const uploadSingleFoundPhoto: RequestHandler = uploadItemPhotos;
