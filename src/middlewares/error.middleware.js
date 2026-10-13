import { logger } from '../config/logger.js';

/**
 * Global Express error handler.
 * Honours the status code carried by known errors (e.g. HttpError) and falls
 * back to 500 with an opaque message so internals are never leaked.
 */
export const errorHandler = (err, req, res, next) => {
  const status = err.status || 500;
  const message = status >= 500 ? 'Internal Server Error' : err.message;

  if (status >= 500) {
    logger.error(err.message, { stack: err.stack });
  } else {
    logger.warn(`${req.method} ${req.url} -> ${status} ${message}`);
  }

  res.status(status).json({ error: message });
};

