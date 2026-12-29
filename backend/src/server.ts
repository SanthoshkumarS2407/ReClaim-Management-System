import http from 'http';
import { createApp } from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';
import { initSocketServer } from './config/socket';
import { logger } from './utils/logger';

const startServer = async (): Promise<void> => {
  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer);

  await connectDatabase();

  httpServer.listen(env.port, () => {
    logger.info(`Backend server listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    io.close();
    httpServer.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
};

void startServer().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  logger.error(`Failed to start server: ${message}`);
  process.exit(1);
});
