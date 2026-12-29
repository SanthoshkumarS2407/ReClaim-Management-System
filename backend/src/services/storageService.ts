import crypto from 'crypto';
import { getSupabaseClient } from '../config/db';
import { env, getCloudinaryStatusSummary, isCloudinaryConfigured } from '../config/env';
import { detectImageSignature } from '../middleware/uploadMiddleware';
import { MediaAssetMetadata, ProfileRow } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapPostgresError } from '../utils/supabaseErrors';
import { recordAuditLog } from './auditService';
import {
  CLOUDINARY_FOLDERS,
  deleteCloudinaryAsset,
  deriveCloudinaryDisplayUrl,
  deriveCloudinaryThumbnailUrl,
  extractCloudinaryPublicIdFromUrl,
  isCloudinaryUrl,
  isRemoteImageUrl,
  uploadBufferToCloudinary,
} from './cloudinaryService';
import { getDemoProfileScope, isDemoActor } from './demoService';

export const FOUND_ITEM_BUCKET = 'found-item-photos';
export const LOST_ITEM_BUCKET = 'lost-item-photos';
export const CLAIM_EVIDENCE_BUCKET = 'claim-evidence';

const SIGNED_URL_TTL_SECONDS = 3600;
const readyBuckets = new Set<string>();

export const ensurePrivateBucket = async (bucketName: string): Promise<void> => {
  if (readyBuckets.has(bucketName)) {
    return;
  }

  const adminClient = getSupabaseClient();
  const { error: getErr } = await adminClient.storage.getBucket(bucketName);

  if (!getErr) {
    readyBuckets.add(bucketName);
    return;
  }

  const { error: createErr } = await adminClient.storage.createBucket(bucketName, {
    public: false,
    fileSizeLimit: env.maxFileSizeMb * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  });

  if (createErr && !createErr.message.toLowerCase().includes('already exists')) {
    throw new ApiError(
      503,
      `Unable to initialize Supabase Storage bucket: ${createErr.message}`,
      'STORAGE_BUCKET_ERROR',
    );
  }

  readyBuckets.add(bucketName);
};

export const ensureFoundItemsBucket = (): Promise<void> =>
  ensurePrivateBucket(FOUND_ITEM_BUCKET);

export const ensureLostItemsBucket = (): Promise<void> =>
  ensurePrivateBucket(LOST_ITEM_BUCKET);

const deleteBucketObject = async (bucketName: string, objectPath: string): Promise<void> => {
  try {
    const adminClient = getSupabaseClient();
    const { error } = await adminClient.storage
      .from(bucketName)
      .remove([objectPath]);

    if (error) {
      logger.warn(`Failed to delete storage object ${bucketName}/${objectPath}: ${error.message}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Storage cleanup error for ${bucketName}/${objectPath}: ${msg}`);
  }
};

const uploadItemPhotoToBucket = async (
  bucketName: string,
  objectPrefix: string,
  file: Express.Multer.File,
  referenceCode: string,
): Promise<string> => {
  const detected = detectImageSignature(file.buffer);
  if (!detected) {
    throw new ApiError(
      400,
      'Invalid image file content. Upload a genuine JPG, PNG, or WebP image.',
      'INVALID_IMAGE_SIGNATURE',
    );
  }

  await ensurePrivateBucket(bucketName);

  const adminClient = getSupabaseClient();
  const safeRef = referenceCode.replace(/[^a-zA-Z0-9-_]/g, '');
  const cleanPrefix = objectPrefix.replace(/^\/+|\/+$/g, '');
  const objectPath = `${cleanPrefix}/${safeRef}-${crypto.randomUUID()}.${detected.extension}`;

  let uploadError: { message: string } | null;
  try {
    const { error } = await adminClient.storage
      .from(bucketName)
      .upload(objectPath, file.buffer, {
        contentType: detected.mime,
        upsert: false,
      });
    uploadError = error;
  } catch (err) {
    uploadError = {
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (uploadError) {
    await deleteBucketObject(bucketName, objectPath);
    const lowerMsg = uploadError.message.toLowerCase();
    if (lowerMsg.includes('timed out') || lowerMsg.includes('timeout') || lowerMsg.includes('abort')) {
      setTimeout(() => {
        void deleteBucketObject(bucketName, objectPath);
      }, 15000).unref();
    }

    throw new ApiError(
      502,
      `Failed to upload item photo to Supabase Storage: ${uploadError.message}`,
      'STORAGE_UPLOAD_FAILED',
    );
  }

  return objectPath;
};

const createSignedBucketUrlMap = async (
  bucketName: string,
  objectPaths: string[],
): Promise<Record<string, string>> => {
  const uniquePaths = Array.from(
    new Set(objectPaths.map((p) => p.trim()).filter(Boolean)),
  );
  if (uniquePaths.length === 0) {
    return {};
  }

  const signedMap: Record<string, string> = {};
  const legacyPaths: string[] = [];

  for (const rawPath of uniquePaths) {
    if (isRemoteImageUrl(rawPath)) {
      signedMap[rawPath] = isCloudinaryUrl(rawPath)
        ? deriveCloudinaryDisplayUrl(rawPath)
        : rawPath;
    } else {
      legacyPaths.push(rawPath);
    }
  }

  if (legacyPaths.length === 0) {
    return signedMap;
  }

  try {
    await ensurePrivateBucket(bucketName);
    const adminClient = getSupabaseClient();
    const { data, error } = await adminClient.storage
      .from(bucketName)
      .createSignedUrls(legacyPaths, SIGNED_URL_TTL_SECONDS);

    if (error || !data) {
      logger.warn(`Unable to sign ${bucketName} URLs: ${error?.message ?? 'empty response'}`);
      return signedMap;
    }

    for (const entry of data) {
      if (entry.path && entry.signedUrl && !entry.error) {
        signedMap[entry.path] = entry.signedUrl;
      }
    }
    return signedMap;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Signed URL generation failed for ${bucketName}: ${msg}`);
    return signedMap;
  }
};

export const uploadFoundItemPhoto = (
  file: Express.Multer.File,
  referenceCode: string,
): Promise<string> =>
  uploadItemPhotoToBucket(FOUND_ITEM_BUCKET, 'found-items', file, referenceCode);

export const deleteFoundItemPhoto = (objectPath: string): Promise<void> =>
  deleteBucketObject(FOUND_ITEM_BUCKET, objectPath);

export const createSignedPhotoUrlMap = (
  objectPaths: string[],
): Promise<Record<string, string>> =>
  createSignedBucketUrlMap(FOUND_ITEM_BUCKET, objectPaths);

export const uploadLostItemPhoto = (
  file: Express.Multer.File,
  reporterId: string,
  referenceCode: string,
): Promise<string> =>
  uploadItemPhotoToBucket(
    LOST_ITEM_BUCKET,
    `lost-items/${reporterId}`,
    file,
    referenceCode,
  );

export const deleteLostItemPhoto = (objectPath: string): Promise<void> =>
  deleteBucketObject(LOST_ITEM_BUCKET, objectPath);

export const createSignedLostPhotoUrlMap = (
  objectPaths: string[],
): Promise<Record<string, string>> =>
  createSignedBucketUrlMap(LOST_ITEM_BUCKET, objectPaths);

export const uploadClaimEvidencePhoto = (
  file: Express.Multer.File,
  claimantId: string,
  claimCode: string,
): Promise<string> =>
  uploadItemPhotoToBucket(
    CLAIM_EVIDENCE_BUCKET,
    `claims/${claimantId}`,
    file,
    claimCode,
  );

export const deleteClaimEvidencePhoto = (objectPath: string): Promise<void> =>
  deleteBucketObject(CLAIM_EVIDENCE_BUCKET, objectPath);

export const createSignedClaimEvidenceUrlMap = (
  objectPaths: string[],
): Promise<Record<string, string>> =>
  createSignedBucketUrlMap(CLAIM_EVIDENCE_BUCKET, objectPaths);

export interface UploadedMediaPair {
  storedValue: string;
  metadata: MediaAssetMetadata;
}

export interface ResolvedMediaAsset {
  provider: 'cloudinary' | 'supabase';
  url: string;
  thumbnailUrl: string;
  publicId: string | null;
}

export const isMissingMetadataColumnError = (err: { code?: string; message?: string } | null): boolean => {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('image_metadata') ||
    msg.includes('supporting_document_metadata')
  );
};

export const uploadMediaBatch = async (options: {
  domain: 'lost' | 'found' | 'claim';
  files: Express.Multer.File[];
  referenceCode: string;
  ownerId: string;
}): Promise<{ storedValues: string[]; metadataList: MediaAssetMetadata[] }> => {
  const storedValues: string[] = [];
  const metadataList: MediaAssetMetadata[] = [];

  for (let i = 0; i < options.files.length; i += 1) {
    const file = options.files[i];
    const detected = detectImageSignature(file.buffer);
    if (!detected) {
      await cleanupUploadedMediaBatch(
        options.domain === 'found'
          ? FOUND_ITEM_BUCKET
          : options.domain === 'lost'
            ? LOST_ITEM_BUCKET
            : CLAIM_EVIDENCE_BUCKET,
        storedValues,
        metadataList,
      );
      throw new ApiError(
        400,
        'Invalid image file content. Upload genuine JPG, PNG, or WebP images.',
        'INVALID_IMAGE_SIGNATURE',
      );
    }

    try {
      if (isCloudinaryConfigured()) {
        const folder =
          options.domain === 'found'
            ? CLOUDINARY_FOLDERS.foundItems
            : options.domain === 'lost'
              ? CLOUDINARY_FOLDERS.lostItems
              : CLOUDINARY_FOLDERS.claimEvidence;
        const hint = `${options.referenceCode}-${options.ownerId.slice(0, 8)}-${i + 1}-${crypto.randomUUID().slice(0, 8)}`;
        const asset = await uploadBufferToCloudinary({
          buffer: file.buffer,
          folder,
          publicIdHint: hint,
          tags: [options.domain, options.referenceCode],
        });
        storedValues.push(asset.secure_url ?? '');
        metadataList.push(asset);
      } else {
        const objectPath =
          options.domain === 'found'
            ? await uploadFoundItemPhoto(file, options.referenceCode)
            : options.domain === 'lost'
              ? await uploadLostItemPhoto(file, options.ownerId, options.referenceCode)
              : await uploadClaimEvidencePhoto(file, options.ownerId, options.referenceCode);

        storedValues.push(objectPath);
        metadataList.push({
          provider: 'supabase',
          public_id: null,
          secure_url: null,
          legacy_supabase_path: objectPath,
          format: detected.extension,
          bytes: file.buffer.length,
          uploaded_at: new Date().toISOString(),
        });
      }
    } catch (err) {
      await cleanupUploadedMediaBatch(
        options.domain === 'found'
          ? FOUND_ITEM_BUCKET
          : options.domain === 'lost'
            ? LOST_ITEM_BUCKET
            : CLAIM_EVIDENCE_BUCKET,
        storedValues,
        metadataList,
      );
      throw err;
    }
  }

  return { storedValues, metadataList };
};

export const cleanupUploadedMediaBatch = async (
  fallbackBucket: string,
  storedValues: string[],
  metadataList: MediaAssetMetadata[] = [],
): Promise<void> => {
  for (let i = 0; i < storedValues.length; i += 1) {
    const meta = metadataList[i];
    const value = storedValues[i];
    if (meta?.provider === 'cloudinary' && meta.public_id) {
      await deleteCloudinaryAsset(meta.public_id);
    } else if (value && !isRemoteImageUrl(value)) {
      await deleteBucketObject(fallbackBucket, value);
    }
  }
};

export const resolveMediaPresentation = (
  rawUrls: string[],
  signedUrlMap: Record<string, string>,
  metadataList?: MediaAssetMetadata[],
): {
  signedUrls: string[];
  thumbnailUrls: string[];
  mediaAssets: ResolvedMediaAsset[];
} => {
  const signedUrls: string[] = [];
  const thumbnailUrls: string[] = [];
  const mediaAssets: ResolvedMediaAsset[] = [];

  for (let i = 0; i < rawUrls.length; i += 1) {
    const raw = rawUrls[i]?.trim();
    if (!raw) continue;
    const meta = metadataList?.[i];

    const resolvedPublicId =
      meta?.public_id ??
      (isCloudinaryUrl(raw) ? extractCloudinaryPublicIdFromUrl(raw) : null);

    if (isRemoteImageUrl(raw)) {
      const displayUrl = isCloudinaryUrl(raw)
        ? meta?.display_url || deriveCloudinaryDisplayUrl(raw)
        : raw;
      const thumbUrl = isCloudinaryUrl(raw)
        ? meta?.thumbnail_url || deriveCloudinaryThumbnailUrl(raw)
        : raw;
      signedUrls.push(displayUrl);
      thumbnailUrls.push(thumbUrl);
      mediaAssets.push({
        provider: isCloudinaryUrl(raw) ? 'cloudinary' : meta?.provider ?? 'cloudinary',
        url: displayUrl,
        thumbnailUrl: thumbUrl,
        publicId: resolvedPublicId,
      });
    } else {
      const signed = signedUrlMap[raw];
      if (signed) {
        signedUrls.push(signed);
        thumbnailUrls.push(signed);
        mediaAssets.push({
          provider: 'supabase',
          url: signed,
          thumbnailUrl: signed,
          publicId: null,
        });
      }
    }
  }

  return { signedUrls, thumbnailUrls, mediaAssets };
};

export const getMediaStorageOverview = async (actor?: ProfileRow) => {
  const adminClient = getSupabaseClient();
  const demoScope = await getDemoProfileScope();
  const demoActor = actor ? isDemoActor(actor) : false;

  const [foundRes, lostRes, claimsRes] = await Promise.all([
    adminClient.from('found_items').select('id, logged_by, image_urls'),
    adminClient.from('lost_items').select('id, reporter_id, image_urls'),
    adminClient.from('claims').select('id, claimant_id, supporting_document_urls'),
  ]);

  if (foundRes.error) throw mapPostgresError(foundRes.error, 'Failed to inspect found item media.');
  if (lostRes.error) throw mapPostgresError(lostRes.error, 'Failed to inspect lost item media.');
  if (claimsRes.error) throw mapPostgresError(claimsRes.error, 'Failed to inspect claim media.');

  const classify = (urls: string[]) => {
    let cloudinaryCount = 0;
    let supabaseCount = 0;
    for (const u of urls) {
      if (!u) continue;
      if (isCloudinaryUrl(u) || isRemoteImageUrl(u)) cloudinaryCount += 1;
      else supabaseCount += 1;
    }
    return { cloudinaryCount, supabaseCount };
  };

  let cloudinaryAssets = 0;
  let legacySupabaseAssets = 0;
  let recordsWithLegacyAssets = 0;

  for (const row of foundRes.data ?? []) {
    if (demoScope.idSet.has(row.logged_by) !== demoActor) continue;
    const c = classify(row.image_urls ?? []);
    cloudinaryAssets += c.cloudinaryCount;
    legacySupabaseAssets += c.supabaseCount;
    if (c.supabaseCount > 0) recordsWithLegacyAssets += 1;
  }
  for (const row of lostRes.data ?? []) {
    if (demoScope.idSet.has(row.reporter_id) !== demoActor) continue;
    const c = classify(row.image_urls ?? []);
    cloudinaryAssets += c.cloudinaryCount;
    legacySupabaseAssets += c.supabaseCount;
    if (c.supabaseCount > 0) recordsWithLegacyAssets += 1;
  }
  for (const row of claimsRes.data ?? []) {
    if (demoScope.idSet.has(row.claimant_id) !== demoActor) continue;
    const c = classify(row.supporting_document_urls ?? []);
    cloudinaryAssets += c.cloudinaryCount;
    legacySupabaseAssets += c.supabaseCount;
    if (c.supabaseCount > 0) recordsWithLegacyAssets += 1;
  }

  return {
    cloudinary: getCloudinaryStatusSummary(),
    counts: {
      cloudinaryAssets,
      legacySupabaseAssets,
      recordsWithLegacyAssets,
    },
  };
};

export const migrateLegacyMediaToCloudinary = async (
  actor: ProfileRow,
  options?: { dryRun?: boolean; limit?: number },
) => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin cannot migrate production or legacy storage assets.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }
  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      400,
      'Cloudinary credentials are not configured in backend/.env. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET first.',
      'CLOUDINARY_NOT_CONFIGURED',
    );
  }

  const dryRun = Boolean(options?.dryRun);
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);
  const adminClient = getSupabaseClient();
  const demoScope = await getDemoProfileScope();

  let scanned = 0;
  let migrated = 0;
  let verified = 0;
  const failures: Array<{ table: string; id: string; reason: string }> = [];

  const migrateTable = async (opts: {
    table: 'found_items' | 'lost_items' | 'claims';
    ownerColumn: 'logged_by' | 'reporter_id' | 'claimant_id';
    urlColumn: 'image_urls' | 'supporting_document_urls';
    metaColumn: 'image_metadata' | 'supporting_document_metadata';
    bucket: string;
    folder: string;
    domain: string;
    refColumn: 'reference_code' | 'claim_code';
  }) => {
    const { data, error } = await adminClient.from(opts.table).select('*').limit(200);
    if (error || !data) return;

    for (const row of data as Array<Record<string, unknown>>) {
      if (migrated >= limit) break;
      const ownerId = String(row[opts.ownerColumn] ?? '');
      if (demoScope.idSet.has(ownerId)) continue;

      const urls = (row[opts.urlColumn] as string[] | undefined) ?? [];
      if (!urls.some((u) => u && !isRemoteImageUrl(u))) continue;

      scanned += 1;
      const id = String(row.id);
      const refCode = String(row[opts.refColumn] ?? id.slice(0, 8));
      const existingMeta = (row[opts.metaColumn] as MediaAssetMetadata[] | undefined) ?? [];

      const nextUrls: string[] = [];
      const nextMeta: MediaAssetMetadata[] = [];
      let changed = false;

      for (let i = 0; i < urls.length; i += 1) {
        const entry = urls[i];
        if (!entry || isRemoteImageUrl(entry)) {
          if (entry) {
            nextUrls.push(entry);
            if (existingMeta[i]) nextMeta.push(existingMeta[i]);
          }
          continue;
        }

        if (dryRun) {
          nextUrls.push(entry);
          migrated += 1;
          continue;
        }

        try {
          const { data: downloaded, error: dlErr } = await adminClient.storage
            .from(opts.bucket)
            .download(entry);
          if (dlErr || !downloaded) {
            failures.push({
              table: opts.table,
              id,
              reason: dlErr?.message ?? 'Supabase Storage download returned empty blob.',
            });
            nextUrls.push(entry);
            continue;
          }

          const buffer = Buffer.from(await downloaded.arrayBuffer());
          const uploaded = await uploadBufferToCloudinary({
            buffer,
            folder: opts.folder,
            publicIdHint: `${refCode}-migrated-${i + 1}`,
            tags: ['migrated-from-supabase', opts.domain, refCode],
          });

          const headRes = await fetch(uploaded.secure_url ?? '', { method: 'HEAD' });
          if (!headRes.ok) {
            await deleteCloudinaryAsset(uploaded.public_id ?? '');
            failures.push({
              table: opts.table,
              id,
              reason: `Cloudinary URL verification failed (HTTP ${headRes.status}).`,
            });
            nextUrls.push(entry);
            continue;
          }

          verified += 1;
          changed = true;
          nextUrls.push(uploaded.secure_url ?? entry);
          nextMeta.push({ ...uploaded, legacy_supabase_path: entry });
        } catch (err) {
          failures.push({
            table: opts.table,
            id,
            reason: err instanceof Error ? err.message : String(err),
          });
          nextUrls.push(entry);
        }
      }

      if (changed && !dryRun) {
        const payload: Record<string, unknown> = {
          [opts.urlColumn]: nextUrls,
          [opts.metaColumn]: nextMeta,
        };
        const { error: updErr } = await adminClient.from(opts.table).update(payload).eq('id', id);
        if (updErr && isMissingMetadataColumnError(updErr)) {
          await adminClient
            .from(opts.table)
            .update({ [opts.urlColumn]: nextUrls })
            .eq('id', id);
        }
        migrated += 1;
      }
    }
  };

  await migrateTable({
    table: 'found_items',
    ownerColumn: 'logged_by',
    urlColumn: 'image_urls',
    metaColumn: 'image_metadata',
    bucket: FOUND_ITEM_BUCKET,
    folder: CLOUDINARY_FOLDERS.foundItems,
    domain: 'found',
    refColumn: 'reference_code',
  });
  await migrateTable({
    table: 'lost_items',
    ownerColumn: 'reporter_id',
    urlColumn: 'image_urls',
    metaColumn: 'image_metadata',
    bucket: LOST_ITEM_BUCKET,
    folder: CLOUDINARY_FOLDERS.lostItems,
    domain: 'lost',
    refColumn: 'reference_code',
  });
  await migrateTable({
    table: 'claims',
    ownerColumn: 'claimant_id',
    urlColumn: 'supporting_document_urls',
    metaColumn: 'supporting_document_metadata',
    bucket: CLAIM_EVIDENCE_BUCKET,
    folder: CLOUDINARY_FOLDERS.claimEvidence,
    domain: 'claim',
    refColumn: 'claim_code',
  });

  if (!dryRun && migrated > 0) {
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_MIGRATE_LEGACY_MEDIA',
      entityType: 'storage',
      metadata: {
        scanned,
        migrated,
        verified,
        failureCount: failures.length,
        supabaseObjectsRetained: true,
      },
    });
  }

  return {
    dryRun,
    scanned,
    migrated,
    verified,
    supabaseObjectsRetained: true,
    failures,
  };
};
