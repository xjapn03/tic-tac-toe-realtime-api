import { EVENTS } from '../events.js';

/**
 * Broadcasts the current online user list to every connected socket.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {object} usersService - The presence service (addOnline/removeOnline/listOnline).
 * @returns {Promise<void>}
 */
const broadcastOnline = async (io, usersService) => {
  const users = await usersService.listOnline();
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
 * @param {object} deps - Injected dependencies (usersService, eventBus, etc.).
 * @returns {void}
 */
export const registerPresenceHandlers = (io, socket, deps) => {
  const { usersService } = deps;
  const { id, username } = socket.data.user;

  usersService.addOnline({ id, username }, socket.id);
  broadcastOnline(io, usersService);

  socket.on('disconnect', () => {
    usersService.removeOnline(socket.id);
    broadcastOnline(io, usersService);
  });
};
