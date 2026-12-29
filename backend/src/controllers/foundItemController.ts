import { RequestHandler } from 'express';
import { extractUploadedPhotoFiles } from '../middleware/uploadMiddleware';
import {
  getFoundCatalogItemDetail,
  listFoundItems,
  registerFoundItem,
  searchFoundCatalog,
  updateFoundItem,
} from '../services/foundItemService';
import { ApiError } from '../utils/ApiError';

export const getFoundCatalog: RequestHandler = async (req, res) => {
  const {
    search,
    category,
    brand,
    color,
    location,
    city,
    area,
    state,
    country,
    landmark,
    pincode,
    lat,
    lng,
    latitude,
    longitude,
    radiusKm,
    usePreferred,
    dateFrom,
    dateTo,
    status,
    sortBy,
    sortOrder,
    page,
    limit,
  } = req.query;

  const result = await searchFoundCatalog(
    {
      search,
      category,
      brand,
      color,
      location,
      city,
      area,
      state,
      country,
      landmark,
      pincode,
      lat: lat ?? latitude,
      lng: lng ?? longitude,
      radiusKm,
      usePreferred,
      dateFrom,
      dateTo,
      status,
      sortBy,
      sortOrder,
      page,
      limit,
    },
    req.auth?.profile,
  );

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const getFoundItemDetail: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const detail = await getFoundCatalogItemDetail(req.params.id, req.auth.profile);

  res.status(200).json({
    success: true,
    data: detail,
  });
};

export const getFoundItems: RequestHandler = async (req, res) => {
  const {
    search,
    category,
    status,
    storageLocationId,
    brand,
    color,
    location,
    city,
    area,
    state,
    country,
    landmark,
    pincode,
    lat,
    lng,
    latitude,
    longitude,
    radiusKm,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    page,
    limit,
  } = req.query;

  const result = await listFoundItems(
    {
      search,
      category,
      status,
      storageLocationId,
      brand,
      color,
      location,
      city,
      area,
      state,
      country,
      landmark,
      pincode,
      lat: lat ?? latitude,
      lng: lng ?? longitude,
      radiusKm,
      dateFrom,
      dateTo,
      sortBy,
      sortOrder,
      page,
      limit,
    },
    req.auth?.profile,
  );

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const postFoundItem: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    title,
    category,
    description,
    foundLocation,
    foundAt,
    color,
    distinctiveFeatures,
    storageLocationId,
    brand,
    finderName,
    finderContact,
    latitude,
    longitude,
    locationAddress,
    city,
    area,
    state,
    country,
    landmark,
    pincode,
    locationSource,
    idempotencyKey: bodyIdempotencyKey,
  } = req.body ?? {};

  const idempotencyKey = req.header('idempotency-key') ?? bodyIdempotencyKey;

  const { item, deduplicated } = await registerFoundItem(
    {
      title,
      category,
      description,
      foundLocation,
      foundAt,
      color,
      distinctiveFeatures,
      storageLocationId,
      brand,
      finderName,
      finderContact,
      latitude,
      longitude,
      locationAddress,
      city,
      area,
      state,
      country,
      landmark,
      pincode,
      locationSource,
      idempotencyKey,
    },
    extractUploadedPhotoFiles(req),
    req.auth.profile,
  );

  res.status(deduplicated ? 200 : 201).json({
    success: true,
    deduplicated,
    message: `Found item ${item.reference_code} registered in custody.`,
    data: {
      item,
    },
  });
};

export const patchFoundItem: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { status, storageLocationId } = req.body ?? {};
  const item = await updateFoundItem(
    req.params.id,
    { status, storageLocationId },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Found item ${item.reference_code} updated.`,
    data: {
      item,
    },
  });
};
