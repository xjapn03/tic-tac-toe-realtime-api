import { EVENTS, INTERNAL_EVENTS } from '../events.js';
import { userRoom } from '../rooms.js';
import { logger } from '../../config/logger.js';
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

        // Playing the CPU cancels the player's outstanding invitations: the
        // invitation phase ends the moment a game starts, so counterparties
        // are notified via lobby:invite:expired and their buttons unblock.
        await lobbyService.clearInvitationsInvolving([userId]);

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

      // An inviter may hold several outgoing invitations (one per target);
      // inviting the same target twice fails with INVITE_DUPLICATE (thrown by
      // the service), which the client maps to the disabled "Ya invitado"
      // button state. Several inviters may also queue for the same target.
      const invitation = await lobbyService.createInvitation(userId, toUserId, {
        ttlMs: inviteTtlMs,
      });

      // Ack the invitation to the inviter (all their sockets) so every tab
      // flips the target's button to "Ya invitado" without a resync.
      io.to(userRoom(userId)).emit(EVENTS.SERVER.LOBBY_INVITE_SENT, {
        inviteId: invitation.id,
        toUserId,
      });

      io.to(userRoom(toUserId)).emit(EVENTS.SERVER.LOBBY_INVITE_RECEIVED, {
        inviteId: invitation.id,
        fromUsername: username,
      });
    } catch (error) {
      emitError(socket, error);
    }
  });

  socket.on(EVENTS.CLIENT.LOBBY_INVITATIONS_REQUEST, async () => {
    try {
      const incoming = lobbyService.listIncomingInvitations(userId);
      const outgoing = lobbyService.listOutgoingInvitations(userId);
      const counterpartIds = [
        ...incoming.map((invitation) => invitation.fromUserId),
        ...outgoing.map((invitation) => invitation.toUserId),
      ];

      // The invitation store only keeps ids; resolve counterpart usernames so
      // the client can render names directly from the snapshot. This is
      // best-effort enrichment: the snapshot is served from the in-memory
      // store, so a database hiccup must not break it (usernames become null).
      let users = [];

      try {
        users = await usersService.getUsersByIds(counterpartIds);
      } catch (error) {
        logger.warn(`Could not resolve invitation usernames: ${error.message}`);
      }

      const usernameById = new Map(users.map((user) => [user.id, user.username]));

      socket.emit(EVENTS.SERVER.LOBBY_INVITATIONS, {
        incoming: incoming.map((invitation) => ({
          inviteId: invitation.id,
          fromUserId: invitation.fromUserId,
          fromUsername: usernameById.get(invitation.fromUserId) ?? null,
          expiresAt: invitation.expiresAt,
        })),
        outgoing: outgoing.map((invitation) => ({
          inviteId: invitation.id,
          toUserId: invitation.toUserId,
          toUsername: usernameById.get(invitation.toUserId) ?? null,
          expiresAt: invitation.expiresAt,
        })),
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
