import { RequestHandler } from 'express';
import {
  createManagedUser,
  createManagedUserAccountOnly,
  exportAdminCsvReport,
  listAuditLogs,
  listManagedUsers,
  updateUserRoleAndStatus,
} from '../services/adminService';
import {
  getMediaStorageOverview,
  migrateLegacyMediaToCloudinary,
} from '../services/storageService';
import {
  ensureDemoSandboxData,
  isDemoActor,
  removeDemoDatasetRecords,
} from '../services/demoService';
import { ApiError } from '../utils/ApiError';

export const getUsers: RequestHandler = async (req, res) => {
  const { role, search } = req.query;
  const users = await listManagedUsers({ role, search }, req.auth?.profile);

  res.status(200).json({
    success: true,
    data: {
      users,
    },
  });
};

export const createUser: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { email, password, fullName, phone, department, role } = req.body ?? {};
  const { profile, emailConfirmed } = await createManagedUser(
    { email, password, fullName, phone, department, role },
    req.auth.profile,
  );

  res.status(201).json({
    success: true,
    message: `Account created with ${profile.role} role.`,
    data: {
      user: profile,
      emailConfirmed,
    },
  });
};

export const createStandardUser: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { email, password, fullName, phone, department, role } = req.body ?? {};
  const { profile, emailConfirmed } = await createManagedUserAccountOnly(
    { email, password, fullName, phone, department, role },
    req.auth.profile,
  );

  res.status(201).json({
    success: true,
    message: `Confirmed USER account created for ${profile.email}.`,
    data: {
      user: profile,
      emailConfirmed,
    },
  });
};

export const patchUserRole: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { role, isActive, is_active } = req.body ?? {};
  const updated = await updateUserRoleAndStatus(
    req.params.id,
    { role, isActive: isActive ?? is_active },
    req.auth.profile,
  );

  res.status(200).json({
    success: true,
    message: 'User role and status updated successfully.',
    data: {
      user: updated,
    },
  });
};

export const getAuditLogs: RequestHandler = async (req, res) => {
  const { search, action, entityType, page, limit } = req.query;
  const result = await listAuditLogs(
    {
      search,
      action,
      entityType,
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

export const getAdminReportExport: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { filename, csv } = await exportAdminCsvReport(
    req.query.dataset,
    req.auth.profile,
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
};

export const getAdminMediaStatus: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const overview = await getMediaStorageOverview(req.auth.profile);

  res.status(200).json({
    success: true,
    data: overview,
  });
};

export const postMigrateLegacyMedia: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { dryRun, limit } = req.body ?? {};
  const result = await migrateLegacyMediaToCloudinary(req.auth.profile, {
    dryRun: Boolean(dryRun),
    limit: typeof limit === 'number' ? limit : undefined,
  });

  res.status(200).json({
    success: true,
    message: result.dryRun
      ? `Dry run inspected ${result.scanned} record(s) with legacy Supabase paths.`
      : `Migrated ${result.migrated} record(s) to Cloudinary (original Supabase files retained).`,
    data: result,
  });
};

export const postSeedDemoDataset: RequestHandler = async (req, res) => {
  if (!req.auth || isDemoActor(req.auth.profile)) {
    throw new ApiError(403, 'Only a real ADMIN account can seed the Tamil Nadu demo dataset.');
  }
  await ensureDemoSandboxData();
  res.status(200).json({
    success: true,
    message: 'Tamil Nadu demo dataset synchronized cleanly without duplicates.',
  });
};

export const deleteDemoDataset: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }
  const mode = req.query.mode === 'ALL_DEMO_RECORDS' ? 'ALL_DEMO_RECORDS' : 'TN_SAMPLE_ONLY';
  const result = await removeDemoDatasetRecords(req.auth.profile, mode);
  res.status(200).json({
    success: true,
    message: `Removed ${result.removedLostCount} demo lost & ${result.removedFoundCount} demo found items; production records preserved.`,
    data: result,
  });
};
