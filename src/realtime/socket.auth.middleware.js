/**
 * Socket.IO middleware to authenticate connections via JWT.
 * Reads the token from socket.handshake.auth.token.
 * @param {import('socket.io').Socket} socket - The socket connection.
 * @param {Function} next - The next function to call.
 */
export const socketAuthMiddleware = (socket, next) => {
  throw new Error('Not implemented');
};
