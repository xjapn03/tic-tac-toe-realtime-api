import { EVENTS } from '../events.js';
import { ADMIN_ROOM } from '../rooms.js';
import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { isAdminUsername } from '../../config/admin.js';
import { getSnapshot } from '../../modules/admin/admin.service.js';

/**
 * The most recent Socket.IO server. Kept here so the (process-wide) periodic
 * metrics loop and the internal-event pushes always target the live server,
 * even if several servers are created across a test run.
 * @type {import('socket.io').Server|null}
 */
let metricsIo = null;

/**
 * Handle of the periodic metrics interval, if one is running.
 * @type {NodeJS.Timeout|null}
 */
let metricsInterval = null;

/**
 * Builds the current snapshot and emits `admin:metrics` to the admin room.
 * Failures are logged, never thrown: metrics must not break gameplay.
 * @param {import('socket.io').Server} [io] - The target server (defaults to the latest).
 * @returns {Promise<void>}
 */
export const pushAdminMetrics = async (io = metricsIo) => {
  if (!io) {
    return;
  }

  try {
    const snapshot = await getSnapshot();

    io.to(ADMIN_ROOM).emit(EVENTS.SERVER.ADMIN_METRICS, snapshot);
  } catch (error) {
    logger.error(`Failed to build admin metrics: ${error.message}`);
  }
};

/**
 * Starts the periodic `admin:metrics` push, once per process. Skipped in tests
 * to keep them deterministic (the subscribe path still pushes on demand).
 * @param {import('socket.io').Server} io - The created Socket.IO server.
 * @returns {void}
 */
export const startAdminMetrics = (io) => {
  metricsIo = io;

  if (metricsInterval || config.nodeEnv === 'test') {
    return;
  }

  metricsInterval = setInterval(() => pushAdminMetrics(), config.adminMetricsIntervalMs);
  // Do not let the metrics loop keep the process alive on its own.
  metricsInterval.unref?.();
};

/**
 * Stops the periodic metrics push. Only intended for tests/shutdown.
 * @returns {void}
 */
export const stopAdminMetrics = () => {
  if (metricsInterval) {
    clearInterval(metricsInterval);
    metricsInterval = null;
  }
};

/**
 * Registers admin-only realtime handlers on a socket.
 *
 * `admin:subscribe` is a no-op for non-admins (they never join the room), and
 * answers an admin with an immediate snapshot so the panel never waits a full
 * interval for its first render.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {import('socket.io').Socket} socket - The connected socket.
 * @returns {void}
 */
export const registerAdminHandlers = (io, socket) => {
  socket.on(EVENTS.CLIENT.ADMIN_SUBSCRIBE, async () => {
    if (!isAdminUsername(socket.data.user?.username)) {
      return;
    }

    socket.join(ADMIN_ROOM);

    try {
      socket.emit(EVENTS.SERVER.ADMIN_METRICS, await getSnapshot());
    } catch (error) {
      logger.error(`Failed to build admin metrics: ${error.message}`);
    }
  });

  socket.on(EVENTS.CLIENT.ADMIN_UNSUBSCRIBE, () => {
    socket.leave(ADMIN_ROOM);
  });
};
