import { EVENTS, INTERNAL_EVENTS } from './events.js';
import { eventBus } from './event-bus.js';
import { recordError } from '../modules/admin/admin.service.js';

/**
 * Emits an `error:event` to a single socket AND feeds the admin metrics error
 * buffer. Centralising both here (instead of duplicating the emit in every
 * handler) keeps the dashboard instrumented without scattering bookkeeping.
 * @param {import('socket.io').Socket} socket - The target socket.
 * @param {Error & {code?: string}} error - The error to report.
 * @returns {void}
 */
export const emitSocketError = (socket, error) => {
  const code = error?.code ?? 'INTERNAL_ERROR';
  const message = error?.message ?? 'Unexpected error';

  recordError({ source: 'socket', code, message });
  eventBus.emit(INTERNAL_EVENTS.ERROR_RAISED);

  socket.emit(EVENTS.SERVER.ERROR, { code, message });
};
