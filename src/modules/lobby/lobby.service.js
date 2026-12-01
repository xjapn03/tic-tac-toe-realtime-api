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
 * Recently expired invitation ids ("tombstones"). The auto-expiry timer deletes
 * the invitation, but a client that was slow to click "Accept" must learn that
 * the invitation EXPIRED rather than "not found", so the id is remembered for a
 * short grace window after expiry.
 * @type {Map<string, NodeJS.Timeout>}
 */
const recentlyExpired = new Map();

/**
 * How long an expired invitation id is remembered for tombstone purposes.
 * @type {number}
 */
const TOMBSTONE_TTL_MS = 60_000;

/**
 * Remembers an invitation id as expired so late accept/decline attempts can be
 * told apart from unknown ids.
 * @param {string} invitationId - The expired invitation id.
 * @returns {void}
 */
const tombstone = (invitationId) => {
  const existing = recentlyExpired.get(invitationId);

  if (existing) {
    clearTimeout(existing);
  }

  const timer = setTimeout(() => recentlyExpired.delete(invitationId), TOMBSTONE_TTL_MS);
  // Do not keep the event loop alive just for a tombstone.
  timer.unref?.();
  recentlyExpired.set(invitationId, timer);
};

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
  tombstone(invitationId);
  eventBus.emit(INTERNAL_EVENTS.INVITE_EXPIRED, { invitation });

  return invitation;
};

/**
 * Creates an invitation from one user to another and schedules its expiry.
 * An inviter may hold several outgoing invitations (one per target); inviting
 * the same target twice while the first invitation is still pending fails with
 * INVITE_DUPLICATE so clients can just disable the button.
 * @param {string} fromUserId - The inviter id.
 * @param {string} toUserId - The invitee id.
 * @param {{ttlMs?: number}} [options] - Optional TTL override (mostly for tests).
 * @returns {Promise<Invitation>} The created invitation.
 * @throws {LobbyError} INVITE_DUPLICATE when the target is already invited.
 */
export const createInvitation = async (fromUserId, toUserId, options = {}) => {
  if (hasOutgoingInvitationTo(fromUserId, toUserId)) {
    throw new LobbyError(
      ERROR_CODES.INVITE_DUPLICATE,
      'You already have a pending invitation to this user'
    );
  }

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
 * Tells whether the user already has a pending invitation in flight TO a
 * specific target. Enforces the "one invitation per pair" rule: the same
 * inviter may queue invitations for several different targets, but never
 * duplicates one for the same target.
 * @param {string} fromUserId - The inviter id.
 * @param {string} toUserId - The invitee id.
 * @returns {boolean} True when a pending fromUserId -> toUserId invitation exists.
 */
export const hasOutgoingInvitationTo = (fromUserId, toUserId) =>
  Array.from(invitations.values()).some(
    (invitation) => invitation.fromUserId === fromUserId && invitation.toUserId === toUserId
  );

/**
 * Lists the pending invitations sent by a user, oldest first.
 * @param {string} userId - The inviter id.
 * @returns {Array<Invitation>} The outgoing invitations.
 */
export const listOutgoingInvitations = (userId) =>
  pendingSorted((invitation) => invitation.fromUserId === userId);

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
 * flight for the new opponent (outgoing included), notifying each counterpart
 * via INVITE_EXPIRED so their clients can unblock the "already invited" state.
 * @param {Array<string>} userIds - The users to clear invitations for.
 * @returns {Promise<void>}
 */
export const clearInvitationsInvolving = async (userIds) => {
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
    // Distinguish "expired a moment ago" from "never existed": a client that
    // was slow to act on an expired invitation gets the precise INVITE_EXPIRED
    // code (and its user-facing "ya se venció" message) instead of NOT_FOUND.
    if (recentlyExpired.has(invitationId)) {
      throw new LobbyError(ERROR_CODES.INVITE_EXPIRED, 'Invitation expired');
    }

    throw new LobbyError(ERROR_CODES.INVITE_NOT_FOUND, 'Invitation not found');
  }

  if (Date.now() >= invitation.expiresAt) {
    clearTimer(invitationId);
    invitations.delete(invitationId);
    tombstone(invitationId);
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
  await clearInvitationsInvolving([invitation.fromUserId, invitation.toUserId]);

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
  for (const [invitationId, timer] of recentlyExpired) {
    clearTimeout(timer);
    recentlyExpired.delete(invitationId);
  }
  invitations.clear();
};
