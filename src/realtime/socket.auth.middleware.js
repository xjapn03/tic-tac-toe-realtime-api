import { verifyToken } from '../modules/auth/token.util.js';
import { ERROR_CODES } from './events.js';

/**
 * Socket.IO middleware to authenticate connections via JWT.
 *
 * The token travels in the handshake payload (`io(url, { auth: { token } })`)
 * instead of the URL/query string, keeping it out of logs and history. On
 * success the decoded identity is stored on `socket.data.user` so later
 * handlers can trust it without re-verifying the token.
 *
 * @param {import('socket.io').Socket} socket - The socket connection.
 * @param {Function} next - The next function to call. Receives an Error to reject.
 */
export const socketAuthMiddleware = (socket, next) => {
  const token = socket?.handshake?.auth?.token;

  if (!token) {
    // The client compares this exact message in its `connect_error` handler.
    return next(new Error(ERROR_CODES.UNAUTHORIZED));
  }

  try {
    const payload = verifyToken(token);

    socket.data.user = { id: payload.id, username: payload.username };
    return next();
  } catch {
    // Invalid signature, malformed or expired token: same opaque rejection on purpose
    // so a client cannot distinguish which failure occurred.
    return next(new Error(ERROR_CODES.UNAUTHORIZED));
  }
};
