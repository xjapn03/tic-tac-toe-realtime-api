/**
 * @typedef {object} Invitation
 * @property {string} id
 * @property {string} fromUserId
 * @property {string} toUserId
 * @property {number} expiresAt
 */

/**
 * Creates an invitation from one user to another.
 * @param {string} fromUserId
 * @param {string} toUserId
 * @returns {Promise<Invitation>}
 */
export const createInvitation = async (fromUserId, toUserId) => {
  throw new Error('Not implemented');
};

/**
 * Accepts an invitation.
 * @param {string} invitationId
 * @param {string} userId
 * @returns {Promise<object>} The new game details.
 */
export const acceptInvitation = async (invitationId, userId) => {
  throw new Error('Not implemented');
};

/**
 * Declines an invitation.
 * @param {string} invitationId
 * @param {string} userId
 * @returns {Promise<void>}
 */
export const declineInvitation = async (invitationId, userId) => {
  throw new Error('Not implemented');
};

/**
 * Expires an invitation.
 * @param {string} invitationId
 * @returns {Promise<void>}
 */
export const expireInvitation = async (invitationId) => {
  throw new Error('Not implemented');
};
