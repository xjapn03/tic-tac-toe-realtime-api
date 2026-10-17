import { EVENTS } from '../events.js';

/**
 * Broadcasts the current online user list to every connected socket.
 *
 * Each entry carries the user's presence status: 'online' when idle in the
 * lobby, 'in_game' when a tracked active game involves them. The game service
 * is an optional dependency so transports used in isolation degrade to plain
 * 'online' statuses instead of failing.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {object} deps - The deps of the broadcast.
 * @param {object} deps.usersService - The presence service (addOnline/removeOnline/listOnline).
 * @param {object} [deps.gameService] - The game service (isUserInGame).
 * @returns {Promise<void>}
 */
export const broadcastOnline = async (io, { usersService, gameService } = {}) => {
  const online = await usersService.listOnline();

  const users = online.map((user) => ({
    ...user,
    status: gameService?.isUserInGame?.(user.id) ? 'in_game' : 'online',
  }));

  io.emit(EVENTS.SERVER.USERS_ONLINE, { users });
};

/**
 * Registers handlers for user presence (online/offline state).
 *
 * The presence list includes every connected user, INCLUDING the one that just
 * connected (per the WebSocket contract, filtering is the client's job), and is
 * re-broadcast on both connect and disconnect.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {import('socket.io').Socket} socket - The connected socket.
 * @param {object} deps - Injected dependencies (services, eventBus, etc.).
 * @returns {void}
 */
export const registerPresenceHandlers = (io, socket, deps) => {
  const { id, username } = socket.data.user;

  deps.usersService.addOnline({ id, username }, socket.id);
  broadcastOnline(io, deps);

  socket.on('disconnect', () => {
    deps.usersService.removeOnline(socket.id);
    broadcastOnline(io, deps);
  });
};
