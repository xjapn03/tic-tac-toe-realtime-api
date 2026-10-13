import prisma from '../../db/prisma.js';

/**
 * Public player fields. Kept as a select so game queries never leak
 * sensitive columns such as `passwordHash`.
 */
const PLAYER_SELECT = { id: true, username: true };

/**
 * Relations included in every single/bulk game read so callers receive the
 * usernames of both players and of the winner in one query.
 */
const GAME_RELATIONS = {
  playerX: { select: PLAYER_SELECT },
  playerO: { select: PLAYER_SELECT },
  winner: { select: PLAYER_SELECT },
};

/**
 * Creates a game in the DB.
 * The game always starts with status `IN_PROGRESS` and an empty/initial board;
 * duration and outcome are filled in later by `finish`.
 * @param {string} playerXId
 * @param {string} playerOId
 * @param {object} initialBoard
 * @returns {Promise<object>}
 */
export const create = async (playerXId, playerOId, initialBoard) => {
  return prisma.game.create({
    data: {
      playerXId,
      playerOId,
      status: 'IN_PROGRESS',
      board: initialBoard,
    },
  });
};

/**
 * Finds a game by ID.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export const findById = async (id) => {
  return prisma.game.findUnique({
    where: { id },
    include: GAME_RELATIONS,
  });
};

/**
 * Finishes a game in the DB.
 * Records the final board and stamps `endedAt` so completed games are ordered
 * and auditable.
 * @param {string} id
 * @param {string} status - FINISHED or ABANDONED.
 * @param {string} result - X_WIN, O_WIN, DRAW or ABANDON.
 * @param {string|null} winnerId
 * @param {object} finalBoard
 * @returns {Promise<object>}
 */
export const finish = async (id, status, result, winnerId, finalBoard) => {
  return prisma.game.update({
    where: { id },
    data: {
      status,
      result,
      winnerId,
      board: finalBoard,
      endedAt: new Date(),
    },
    include: GAME_RELATIONS,
  });
};

/**
 * Lists history of games for a user.
 * Includes both roles (X and O) so a player sees every match they took part in,
 * most recent first.
 * @param {string} userId
 * @returns {Promise<Array<object>>}
 */
export const listByUser = async (userId) => {
  return prisma.game.findMany({
    where: { OR: [{ playerXId: userId }, { playerOId: userId }] },
    orderBy: { startedAt: 'desc' },
    include: GAME_RELATIONS,
  });
};
