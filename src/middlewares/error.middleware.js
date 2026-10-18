import { logger } from '../config/logger.js';
import { eventBus } from '../realtime/event-bus.js';
import { INTERNAL_EVENTS } from '../realtime/events.js';
import { recordError } from '../modules/admin/admin.service.js';

/**
 * Global Express error handler.
 * Honours the status code carried by known errors (e.g. HttpError) and falls
 * back to 500 with an opaque message so internals are never leaked.
 * Server-side (5xx) failures are also fed to the admin metrics error buffer;
 * only non-sensitive fields (method, url, status, message) are kept.
 */
// eslint-disable-next-line no-unused-vars -- Express only treats a 4-arg function as an error handler.
export const errorHandler = (err, req, res, next) => {
  const status = err.status || 500;
  const message = status >= 500 ? 'Internal Server Error' : err.message;

  if (status >= 500) {
    logger.error(err.message, { stack: err.stack });
    recordError({
      source: 'rest',
      status,
      method: req.method,
      url: req.originalUrl ?? req.url,
      message: err.message,
    });
    eventBus.emit(INTERNAL_EVENTS.ERROR_RAISED);
  } else {
    logger.warn(`${req.method} ${req.url} -> ${status} ${message}`);
  }

  res.status(status).json({ error: message });
};
