import prisma from '../../db/prisma.js';

/**
 * Result values that count as a victory for the scoreboard.
 * Forfeits (ABANDON) are intentionally excluded, matching the issue criteria:
 * only decisive X_WIN / O_WIN results add to a player's win count.
 */
const WINNING_RESULTS = ['X_WIN', 'O_WIN'];

/**
 * Gets the global ranking of players based on wins.
 *
 * Uses a single aggregation query (`groupBy winnerId`) plus one lookup of the
 * usernames, so the cost does not grow with the number of games. Only players
 * with at least one win are returned, ordered by wins descending.
 *
 * @returns {Promise<Array<{username: string, wins: number}>>}
 */
export const getRanking = async () => {
  const groupedWins = await prisma.game.groupBy({
    by: ['winnerId'],
    where: {
      winnerId: { not: null },
      result: { in: WINNING_RESULTS },
    },
    _count: { _all: true },
  });

  if (groupedWins.length === 0) {
    return [];
  }

  const winners = await prisma.user.findMany({
    where: { id: { in: groupedWins.map((row) => row.winnerId) } },
    select: { id: true, username: true },
  });

  const usernameById = new Map(winners.map((user) => [user.id, user.username]));

  return groupedWins
    .map((row) => ({
      username: usernameById.get(row.winnerId),
      wins: row._count._all,
    }))
    .sort((a, b) => b.wins - a.wins);
};
