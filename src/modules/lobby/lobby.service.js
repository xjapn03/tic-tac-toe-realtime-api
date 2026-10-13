import { randomUUID } from 'node:crypto';
import { eventBus } from '../../realtime/event-bus.js';
import { ERROR_CODES, INTERNAL_EVENTS } from '../../realtime/events.js';

/**
 * @typedef {object} Invitation
 * @property {string} id
 * @property {string} fromUserId
 * @property {string} toUserId
 * @property {number} expiresAt
 */

/**
 * How long a pending invitation stays valid before it auto-expires.
 * @type {number}
 */
const DEFAULT_TTL_MS = 30_000;

/**
 * Domain error for lobby failures. Carries a WebSocket error `code` so the
 * handler can surface it through `error:event`.
 */
export class LobbyError extends Error {
  /**
   * @param {string} code - One of ERROR_CODES.
   * @param {string} message - Human readable message.
   */
  constructor(code, message) {
    super(message);
    this.name = 'LobbyError';
    this.code = code;
  }
}

/**
 * In-memory pending invitations, keyed by id.
 * @type {Map<string, Invitation>}
 */
const invitations = new Map();

/**
 * Pending expiry timers, keyed by invitation id.
 * @type {Map<string, NodeJS.Timeout>}
 */
const timers = new Map();

/**
 * Clears a scheduled expiry timer, if any.
 * @param {string} invitationId - The invitation id.
 * @returns {void}
 */
const clearTimer = (invitationId) => {
  const timer = timers.get(invitationId);

  if (timer) {
    clearTimeout(timer);
    timers.delete(invitationId);
  }
};

/**
 * Expires an invitation: removes it and notifies the rest of the system via the
 * internal EventBus (the socket layer turns it into a `lobby:invite:expired`).
 * @param {string} invitationId - The invitation id.
 * @returns {Promise<Invitation|null>} The expired invitation, or null if unknown.
 */
export const expireInvitation = async (invitationId) => {
  const invitation = invitations.get(invitationId);

  if (!invitation) {
    return null;
  }

  clearTimer(invitationId);
  invitations.delete(invitationId);
  eventBus.emit(INTERNAL_EVENTS.INVITE_EXPIRED, { invitation });

  return invitation;
};

/**
 * Creates an invitation from one user to another and schedules its expiry.
 * @param {string} fromUserId - The inviter id.
 * @param {string} toUserId - The invitee id.
 * @param {{ttlMs?: number}} [options] - Optional TTL override (mostly for tests).
 * @returns {Promise<Invitation>} The created invitation.
 */
export const createInvitation = async (fromUserId, toUserId, options = {}) => {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;

  /** @type {Invitation} */
  const invitation = {
    id: randomUUID(),
    fromUserId,
    toUserId,
    expiresAt: Date.now() + ttlMs,
  };

  invitations.set(invitation.id, invitation);

  const timer = setTimeout(() => {
    void expireInvitation(invitation.id);
  }, ttlMs);
  // Do not keep the event loop alive just for a pending invitation.
  timer.unref?.();
  timers.set(invitation.id, timer);

  return invitation;
};

/**
 * Gets a pending invitation by id.
 * @param {string} invitationId - The invitation id.
 * @returns {Invitation|null} The invitation, or null if unknown.
 */
export const getInvitation = (invitationId) => invitations.get(invitationId) ?? null;

/**
 * Finds a pending invitation where the user is either the inviter or invitee.
 * Used to enforce the single-invitation (USER_BUSY) rule.
 * @param {string} userId - The user id.
 * @returns {Invitation|null} The pending invitation, or null if none.
 */
export const findPendingFor = (userId) =>
  Array.from(invitations.values()).find(
    (invitation) => invitation.fromUserId === userId || invitation.toUserId === userId
  ) ?? null;

/**
 * Validates that an invitation exists, has not expired and belongs to the
 * invitee. Shared by accept and decline.
 * @param {string} invitationId - The invitation id.
 * @param {string} userId - The user performing the action.
 * @returns {Invitation} The valid invitation.
 * @throws {LobbyError} INVITE_NOT_FOUND or INVITE_EXPIRED.
 */
const requirePendingInvitationFor = (invitationId, userId) => {
  const invitation = invitations.get(invitationId);

  if (!invitation) {
    throw new LobbyError(ERROR_CODES.INVITE_NOT_FOUND, 'Invitation not found');
  }

  if (Date.now() >= invitation.expiresAt) {
    clearTimer(invitationId);
    invitations.delete(invitationId);
    throw new LobbyError(ERROR_CODES.INVITE_EXPIRED, 'Invitation expired');
  }

  if (invitation.toUserId !== userId) {
    // Opaque on purpose: a non-invitee must not learn the invitation exists.
    throw new LobbyError(ERROR_CODES.INVITE_NOT_FOUND, 'Invitation not found');
  }

  return invitation;
};

/**
 * Accepts an invitation. The inviter plays X and the invitee plays O.
 * Emits an internal `LOBBY_MATCH` event so the game layer (T-08) can create the
 * game and emit `game:started` / `game:state`.
 * @param {string} invitationId - The invitation id.
 * @param {string} userId - The accepting (invitee) user id.
 * @returns {Promise<object>} The match details.
 * @throws {LobbyError} INVITE_NOT_FOUND or INVITE_EXPIRED.
 */
export const acceptInvitation = async (invitationId, userId) => {
  const invitation = requirePendingInvitationFor(invitationId, userId);

  clearTimer(invitationId);
  invitations.delete(invitationId);

  const match = {
    invitationId,
    playerXId: invitation.fromUserId,
    playerOId: invitation.toUserId,
  };

  eventBus.emit(INTERNAL_EVENTS.LOBBY_MATCH, match);

  return match;
};

/**
 * Declines an invitation.
 * @param {string} invitationId - The invitation id.
 * @param {string} userId - The declining (invitee) user id.
 * @returns {Promise<Invitation>} The declined invitation.
 * @throws {LobbyError} INVITE_NOT_FOUND or INVITE_EXPIRED.
 */
export const declineInvitation = async (invitationId, userId) => {
  const invitation = requirePendingInvitationFor(invitationId, userId);

  clearTimer(invitationId);
  invitations.delete(invitationId);

  return invitation;
};

/**
 * Clears all invitations and timers. Only intended for tests.
 * @returns {void}
 */
export const clearInvitations = () => {
  for (const invitationId of timers.keys()) {
    clearTimer(invitationId);
  }
  invitations.clear();
};
