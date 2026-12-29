import { RequestHandler } from 'express';
import {
  listMatches,
  recomputeAllOpenMatches,
  reviewMatch,
} from '../services/matchingService';
import { ApiError } from '../utils/ApiError';

export const getMatches: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { status, page, limit } = req.query;
  const result = await listMatches({ status, page, limit }, req.auth.profile);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const postRecomputeMatches: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const summary = await recomputeAllOpenMatches(req.auth.profile);

  res.status(200).json({
    success: true,
    message: `Evaluated ${summary.pairsEvaluated} open lost/found pairs (${summary.candidatesUpserted} matches updated).`,
    data: summary,
  });
};

export const patchMatchReview: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { status, reviewNotes } = req.body ?? {};
  const match = await reviewMatch(
    req.params.id,
    { status, reviewNotes },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: `Match marked as ${match.status}.`,
    data: {
      match,
    },
  });
};
