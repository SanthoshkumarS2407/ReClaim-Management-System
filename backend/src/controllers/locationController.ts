import { RequestHandler } from 'express';
import {
  getPreferredLocation,
  reverseGeocodeCoordinates,
  savePreferredLocation,
  searchGeocodeAddresses,
} from '../services/locationService';
import { recordAuditLog } from '../services/auditService';
import { ApiError } from '../utils/ApiError';

export const getSearchLocations: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const results = await searchGeocodeAddresses(req.query.q);
  res.status(200).json({
    success: true,
    data: {
      results,
    },
  });
};

export const getReverseLocation: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const location = await reverseGeocodeCoordinates(
    req.query.lat ?? req.query.latitude,
    req.query.lng ?? req.query.longitude,
  );
  res.status(200).json({
    success: true,
    data: {
      location,
    },
  });
};

export const getMyPreferredLocation: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const location = await getPreferredLocation(req.auth.profile);
  res.status(200).json({
    success: true,
    data: {
      location,
    },
  });
};

export const putMyPreferredLocation: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    latitude,
    longitude,
    address,
    city,
    area,
    state,
    country,
    landmark,
    pincode,
    radiusKm,
  } = req.body ?? {};

  const result = await savePreferredLocation(req.auth.profile, {
    latitude,
    longitude,
    address,
    city,
    area,
    state,
    country,
    landmark,
    pincode,
    radiusKm,
  });

  await recordAuditLog({
    actorId: req.auth.profile.id,
    actorRole: req.auth.profile.role,
    action: 'USER_SAVE_PREFERRED_LOCATION',
    entityType: 'profiles',
    entityId: req.auth.profile.id,
    metadata: {
      latitude: result.location.latitude,
      longitude: result.location.longitude,
      city: result.location.city,
      area: result.location.area,
      pincode: result.location.pincode,
      radiusKm: result.location.radiusKm,
      schemaColumnsPersisted: result.schemaColumnsPersisted,
    },
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Preferred search location saved.',
    data: result,
  });
};
