import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { getSupabaseClient } from './db';
import { isAllowedCorsOrigin } from './env';
import { fetchOrSyncProfile } from '../services/authService';
import { UserRole } from '../models/database.types';
import { logger } from '../utils/logger';

export interface SocketUserContext {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
}

let io: SocketIOServer | null = null;

const extractSocketToken = (socket: Socket): string | null => {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }

  const headerAuth = socket.handshake.headers.authorization;
  if (typeof headerAuth === 'string' && headerAuth.trim()) {
    return headerAuth.replace(/^Bearer\s+/i, '').trim();
  }

  return null;
};

export const userRoom = (userId: string): string => `user:${userId}`;
export const roleRoom = (role: UserRole): string => `role:${role}`;

export const initSocketServer = (httpServer: HttpServer): SocketIOServer => {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Socket origin ${origin ?? ''} is not allowed by CORS.`));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        next(new Error('Authentication required for real-time updates.'));
        return;
      }

      const adminClient = getSupabaseClient();
      const { data, error } = await adminClient.auth.getUser(token);
      if (error || !data.user) {
        next(new Error('Invalid or expired session token.'));
        return;
      }

      const profile = await fetchOrSyncProfile(data.user);
      const userContext: SocketUserContext = {
        userId: profile.id,
        email: profile.email,
        role: profile.role,
        fullName: profile.full_name,
      };
      (socket.data as { user?: SocketUserContext }).user = userContext;
      next();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Socket authentication failed.';
      next(new Error(message));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket.data as { user?: SocketUserContext }).user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    void socket.join(userRoom(user.userId));
    void socket.join(roleRoom(user.role));

    socket.emit('socket:ready', {
      userId: user.userId,
      role: user.role,
      connectedAt: new Date().toISOString(),
    });

    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected (${user.role}): ${socket.id} (${reason})`);
    });
  });

  return io;
};

export const getSocketServer = (): SocketIOServer | null => io;
