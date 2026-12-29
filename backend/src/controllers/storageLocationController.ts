import { RequestHandler } from 'express';
import {
  createStorageLocation,
  listStorageLocations,
  updateStorageLocation,
} from '../services/storageLocationService';
import { isDemoActor } from '../services/demoService';
import { ApiError } from '../utils/ApiError';

export const getStorageLocations: RequestHandler = async (req, res) => {
  const includeInactive =
    req.query.includeInactive === 'true' && req.auth?.profile.role === 'ADMIN';
  const locations = await listStorageLocations({
    includeInactive,
    isDemo: Boolean(req.auth && isDemoActor(req.auth.profile)),
  });

  res.status(200).json({
    success: true,
    data: {
      locations,
    },
  });
};

export const postStorageLocation: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { code, name, building, floorOrZone, description, capacity } = req.body ?? {};
  const location = await createStorageLocation(
    { code, name, building, floorOrZone, description, capacity },
    req.auth.profile,
  );

  res.status(201).json({
    success: true,
    message: `Storage location ${location.code} created.`,
    data: {
      location,
    },
  });
};

export const patchStorageLocation: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { name, building, floorOrZone, description, capacity, isActive } =
    req.body ?? {};
  const location = await updateStorageLocation(
    req.params.id,
    { name, building, floorOrZone, description, capacity, isActive },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Storage location ${location.code} updated.`,
    data: {
      location,
    },
  });
};
