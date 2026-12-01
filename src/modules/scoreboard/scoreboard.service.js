import prisma from '../../db/prisma.js';

/**
 * Gets the global ranking of players based on wins.
 *
 * A "win" is any finished game where `winnerId` is set: this covers decisive
 * results (`X_WIN`/`O_WIN`) **and** forfeits (`ABANDON`), where the player who
 * stayed is the winner. Draws have `winnerId === null` and are excluded.
 *
 * Games involving the CPU are ignored entirely (neither the CPU nor the human
 * who played it scores), so bot matches never inflate the ranking.
 *
 * Uses a single aggregation query (`groupBy winnerId`) plus one lookup of the
 * usernames, so the cost does not grow with the number of games. Only players
 * with at least one win are returned, ordered by wins descending.
 *
 * @returns {Promise<Array<{username: string, wins: number}>>}
 */
export const getRanking = async () => {
  const bots = await prisma.user.findMany({
    where: { isBot: true },
    select: { id: true },
  });
  const botIds = bots.map((bot) => bot.id);

  const groupedWins = await prisma.game.groupBy({
    by: ['winnerId'],
    where: {
      winnerId: { not: null },
      playerXId: { notIn: botIds },
      playerOId: { notIn: botIds },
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
