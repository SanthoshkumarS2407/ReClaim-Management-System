import { RequestHandler } from 'express';
import {
  getSanitizedDiscoveryItemDetail,
  searchNearbyDiscovery,
} from '../services/discoveryService';
import { ApiError } from '../utils/ApiError';

export const getNearbyDiscovery: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const result = await searchNearbyDiscovery(req.query, req.auth.profile);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const getDiscoveryItemDetail: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const detail = await getSanitizedDiscoveryItemDetail(
    req.params.itemType,
    req.params.id,
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    data: detail,
  });
};
