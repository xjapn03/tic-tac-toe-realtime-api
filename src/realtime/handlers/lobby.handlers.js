import { EVENTS, INTERNAL_EVENTS } from '../events.js';
import { userRoom } from '../rooms.js';
import { BOT_USER_ID, isBotId } from '../../config/bot.js';

/**
 * Sends a generic error event to a single socket.
 * @param {import('socket.io').Socket} socket - The target socket.
 * @param {Error & {code?: string}} error - The error to report.
 * @returns {void}
 */
const emitError = (socket, error) => {
  socket.emit(EVENTS.SERVER.ERROR, {
    code: error.code ?? 'INTERNAL_ERROR',
    message: error.message,
  });
};

/**
 * Registers handlers for lobby functionality (invitations, matching).
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {import('socket.io').Socket} socket - The connected socket.
 * @param {object} deps - Injected dependencies (services, eventBus, etc.).
 * @returns {void}
 */
export const registerLobbyHandlers = (io, socket, deps) => {
  const { usersService, lobbyService, gameService, eventBus, inviteTtlMs } = deps;
  const { id: userId, username } = socket.data.user;

  socket.on(EVENTS.CLIENT.LOBBY_INVITE, async ({ toUserId } = {}) => {
    try {
      if (!toUserId || toUserId === userId) {
        return;
      }

      // The CPU never accepts an invitation: skip the invite handshake and
      // match the player straight into a game, reusing the same path as an
      // accepted invitation (the game layer reacts to LOBBY_MATCH).
      if (isBotId(toUserId)) {
        if (gameService?.isUserInGame?.(userId)) {
          return emitError(socket, { code: 'USER_IN_GAME', message: 'You are in a game' });
        }

        if (lobbyService.hasOutgoingInvitation(userId)) {
          return emitError(socket, {
            code: 'USER_BUSY',
            message: 'You already have a pending invitation',
          });
        }

        eventBus.emit(INTERNAL_EVENTS.LOBBY_MATCH, {
          playerXId: userId,
          playerOId: BOT_USER_ID,
        });
        return;
      }

      if (!usersService.isOnline(toUserId)) {
        return emitError(socket, { code: 'USER_OFFLINE', message: 'User is offline' });
      }

      if (gameService?.isUserInGame?.(userId)) {
        return emitError(socket, {
          code: 'USER_IN_GAME',
          message: 'You are in a game',
        });
      }

      if (gameService?.isUserInGame?.(toUserId)) {
        return emitError(socket, {
          code: 'USER_IN_GAME',
          message: 'User is in a game',
        });
      }

      // An inviter holds a single outgoing invitation at a time, but several
      // inviters may queue up for the same target (handled one at a time by
      // the invitee, oldest first).
      if (lobbyService.hasOutgoingInvitation(userId)) {
        return emitError(socket, { code: 'USER_BUSY', message: 'You already have a pending invitation' });
      }

      const invitation = await lobbyService.createInvitation(userId, toUserId, {
        ttlMs: inviteTtlMs,
      });

      io.to(userRoom(toUserId)).emit(EVENTS.SERVER.LOBBY_INVITE_RECEIVED, {
        inviteId: invitation.id,
        fromUsername: username,
      });
    } catch (error) {
      emitError(socket, error);
    }
  });

  socket.on(EVENTS.CLIENT.LOBBY_INVITE_ACCEPT, async ({ inviteId } = {}) => {
    try {
      // On success the service emits an internal LOBBY_MATCH; the game layer
      // (T-08) reacts by creating the game and emitting game:started/game:state.
      await lobbyService.acceptInvitation(inviteId, userId);
    } catch (error) {
      emitError(socket, error);
    }
  });

  socket.on(EVENTS.CLIENT.LOBBY_INVITE_DECLINE, async ({ inviteId } = {}) => {
    try {
      const invitation = await lobbyService.declineInvitation(inviteId, userId);

      io.to(userRoom(invitation.fromUserId)).emit(EVENTS.SERVER.LOBBY_INVITE_DECLINED, {
        inviteId: invitation.id,
        toUsername: username,
      });
    } catch (error) {
      emitError(socket, error);
    }
  });
};
