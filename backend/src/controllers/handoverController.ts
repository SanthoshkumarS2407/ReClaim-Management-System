import { RequestHandler } from 'express';
import { listHandovers, recordHandover } from '../services/handoverService';
import { ApiError } from '../utils/ApiError';

export const getHandovers: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { search, scope, page, limit } = req.query;
  const result = await listHandovers(
    { search, scope, page, limit },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const postHandover: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    claimId,
    foundItemReferenceCode,
    verificationMethod,
    recipientIdReference,
    verificationCode,
    notes,
  } = req.body ?? {};

  const handover = await recordHandover(
    {
      claimId,
      foundItemReferenceCode,
      verificationMethod,
      recipientIdReference,
      verificationCode,
      notes,
    },
    req.auth.profile,
  );

  res.status(201).json({
    success: true,
    message: 'Handover completed and recovery status updated.',
    data: {
      handover,
    },
  });
};
