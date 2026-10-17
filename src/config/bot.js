/**
 * Identity of the CPU opponent.
 *
 * The bot is a real `User` row (not a virtual player) so that games against it
 * satisfy the `Game.playerOId` foreign key and their winner/cascade semantics
 * keep working. Its id is a fixed, well-known UUID so every module (presence,
 * lobby, game) can recognise the CPU without a database round-trip.
 */

/**
 * Fixed database id of the CPU account.
 * @type {string}
 */
export const BOT_USER_ID = '00000000-0000-0000-0000-0000000000c0';

/**
 * Display name of the CPU account. Must satisfy the username rules
 * (3-20 chars, letters/numbers/underscores).
 * @type {string}
 */
export const BOT_USERNAME = 'CPU';

/**
 * Tells whether an id belongs to the CPU account.
 * @param {string} [id] - The user id to test.
 * @returns {boolean} True when the id is the CPU's.
 */
export const isBotId = (id) => id === BOT_USER_ID;
