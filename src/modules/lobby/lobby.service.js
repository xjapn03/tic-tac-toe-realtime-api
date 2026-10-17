import { randomUUID } from 'node:crypto';
import { eventBus } from '../../realtime/event-bus.js';
import { ERROR_CODES, INTERNAL_EVENTS } from '../../realtime/events.js';

/**
 * @typedef {object} Invitation
 * @property {string} id
 * @property {string} fromUserId
 * @property {string} toUserId
 * @property {number} createdAt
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
    createdAt: Date.now(),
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
 * Lists every pending invitation an invitation-order comparator applies to,
 * sorted oldest first so the queue has a stable head.
 * @param {(invitation: Invitation) => boolean} predicate - Match function.
 * @returns {Array<Invitation>} The matching invitations, oldest first.
 */
const pendingSorted = (predicate) =>
  Array.from(invitations.values())
    .filter(predicate)
    .sort((a, b) => a.createdAt - b.createdAt);

/**
 * Tells whether the user already has an invitation in flight as the inviter.
 * Enforces the "invite only once" rule: an inviter holds a single outgoing
 * invitation until it is accepted, declined, or expires.
 * @param {string} userId - The inviter id.
 * @returns {boolean} True when the user has a pending outgoing invitation.
 */
export const hasOutgoingInvitation = (userId) =>
  Array.from(invitations.values()).some((invitation) => invitation.fromUserId === userId);

/**
 * Lists the pending invitations addressed to a user, oldest first (the queue
 * that the invitee works through one at a time).
 * @param {string} userId - The invitee id.
 * @returns {Array<Invitation>} The queued invitations.
 */
export const listIncomingInvitations = (userId) =>
  pendingSorted((invitation) => invitation.toUserId === userId);

/**
 * Gets the invitation at the head of a user's queue (the only one that can be
 * accepted or declined at a given time).
 * @param {string} userId - The invitee id.
 * @returns {Invitation|null} The oldest pending invitation, or null if none.
 */
export const headIncomingInvitation = (userId) => listIncomingInvitations(userId)[0] ?? null;

/**
 * Expires every pending invitation involving any of the given users. Used when
 * a match starts: it drains the invitee's queue and any invitation still in
 * flight for the new opponent, notifying each counterpart via INVITE_EXPIRED.
 * @param {Array<string>} userIds - The users to clear invitations for.
 * @returns {Promise<void>}
 */
const expireInvitationsInvolving = async (userIds) => {
  const involved = new Set(userIds);
  const toExpire = Array.from(invitations.values()).filter(
    (invitation) => involved.has(invitation.fromUserId) || involved.has(invitation.toUserId)
  );

  for (const invitation of toExpire) {
    await expireInvitation(invitation.id);
  }
};

/**
 * Validates that an invitation exists, has not expired, belongs to the invitee
 * and sits at the head of their queue. Only the oldest pending invitation can be
 * acted on, so a user with a queue must handle one at a time.
 * Shared by accept and decline.
 * @param {string} invitationId - The invitation id.
 * @param {string} userId - The user performing the action.
 * @returns {Invitation} The valid invitation.
 * @throws {LobbyError} INVITE_NOT_FOUND, INVITE_EXPIRED or INVITE_NOT_HEAD.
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

  if (headIncomingInvitation(userId)?.id !== invitation.id) {
    throw new LobbyError(
      ERROR_CODES.INVITE_NOT_HEAD,
      'Another invitation is ahead in the queue'
    );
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

  // Accepting ends both players' invitation phase: drop every remaining
  // invitation to the invitee (queue) and any still in flight for the inviter.
  await expireInvitationsInvolving([invitation.fromUserId, invitation.toUserId]);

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
