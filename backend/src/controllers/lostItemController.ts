import { RequestHandler } from 'express';
import { extractUploadedPhotoFiles } from '../middleware/uploadMiddleware';
import {
  getLostItemById,
  listLostItems,
  reportLostItem,
  searchLostCatalog,
  updateLostItem,
} from '../services/lostItemService';
import { ApiError } from '../utils/ApiError';

export const getLostCatalog: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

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

  const result = await searchLostCatalog(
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
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const getLostItems: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    search,
    category,
    status,
    scope,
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
  } = req.query;
  const items = await listLostItems(
    {
      search,
      category,
      status,
      scope,
      city,
      area,
      state,
      country,
      landmark,
      pincode,
      lat: lat ?? latitude,
      lng: lng ?? longitude,
      radiusKm,
    },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    data: {
      items,
    },
  });
};

export const getLostItem: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const item = await getLostItemById(req.params.id, req.auth.profile);

  res.status(200).json({
    success: true,
    data: {
      item,
    },
  });
};

export const postLostItem: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    title,
    category,
    description,
    brand,
    color,
    lostLocation,
    lostAt,
    distinctiveFeatures,
    contactNote,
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

  const { item, deduplicated } = await reportLostItem(
    {
      title,
      category,
      description,
      brand,
      color,
      lostLocation,
      lostAt,
      distinctiveFeatures,
      contactNote,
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
    message: `Lost item report ${item.reference_code} submitted successfully.`,
    data: {
      item,
    },
  });
};

export const patchLostItem: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    status,
    title,
    description,
    lostLocation,
    brand,
    color,
    distinctiveFeatures,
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
  } = req.body ?? {};

  const item = await updateLostItem(
    req.params.id,
    {
      status,
      title,
      description,
      lostLocation,
      brand,
      color,
      distinctiveFeatures,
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
    },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Lost item report ${item.reference_code} updated.`,
    data: {
      item,
    },
  });
};
