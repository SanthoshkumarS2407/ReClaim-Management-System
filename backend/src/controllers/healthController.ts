import { RequestHandler } from 'express';
import { env } from '../config/env';
import { checkDatabaseConnection } from '../config/db';

export const getHealthStatus: RequestHandler = async (_req, res) => {
  const database = await checkDatabaseConnection();

  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'smart-lost-found-backend',
    environment: env.nodeEnv,
    port: env.port,
    uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    timestamp: new Date().toISOString(),
    database,
  });
};
