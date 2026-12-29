import { RequestHandler } from 'express';
import { extractUploadedPhotoFiles } from '../middleware/uploadMiddleware';
import {
  addClaimEvidence,
  cancelOwnClaim,
  listClaims,
  reviewClaim,
  submitClaim,
} from '../services/claimService';
import { ApiError } from '../utils/ApiError';

export const getClaims: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { status, search, scope, page, limit } = req.query;
  const result = await listClaims(
    { status, search, scope, page, limit },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const postClaim: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const {
    foundItemId,
    lostItemId,
    matchId,
    ownershipProof,
    claimantContactPhone,
    claimantContactEmail,
    idempotencyKey: bodyKey,
  } = req.body ?? {};
  const idempotencyKey = req.header('idempotency-key') ?? bodyKey;

  const { claim, deduplicated } = await submitClaim(
    {
      foundItemId,
      lostItemId,
      matchId,
      ownershipProof,
      claimantContactPhone,
      claimantContactEmail,
      idempotencyKey,
    },
    extractUploadedPhotoFiles(req),
    req.auth.profile,
  );

  res.status(deduplicated ? 200 : 201).json({
    success: true,
    deduplicated,
    message: `Ownership claim ${claim.claim_code} submitted for review.`,
    data: {
      claim,
    },
  });
};

export const patchClaimEvidence: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { ownershipProof } = req.body ?? {};
  const claim = await addClaimEvidence(
    req.params.id,
    { ownershipProof },
    extractUploadedPhotoFiles(req),
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Updated supporting evidence on claim ${claim.claim_code}.`,
    data: {
      claim,
    },
  });
};

export const patchClaimCancel: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const claim = await cancelOwnClaim(req.params.id, req.auth.profile);

  res.status(200).json({
    success: true,
    message: `Claim ${claim.claim_code} cancelled.`,
    data: {
      claim,
    },
  });
};

export const patchClaimReview: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { action, reviewNotes, rejectionReason } = req.body ?? {};
  const claim = await reviewClaim(
    req.params.id,
    { action, reviewNotes, rejectionReason },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Claim ${claim.claim_code} updated to ${claim.status}.`,
    data: {
      claim,
    },
  });
};
