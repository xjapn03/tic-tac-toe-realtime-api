import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import prisma from '../../src/db/prisma.js';
import { logger } from '../../src/config/logger.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../src/config/bot.js';
import { ensureBotUser } from '../../src/modules/games/bot.service.js';

const USERNAME_PREFIX = 'it_score_';

let usernameCounter = 0;

/**
 * Builds a unique username (<= 20 chars, matching the validation rules) so
 * tests never collide with real or leftover data.
 * @param {string} label - A short readable suffix for the scenario.
 * @returns {string} The generated username.
 */
const uniqueUsername = (label) => {
  const stamp = Date.now().toString(36).slice(-5);
  const counter = (usernameCounter++).toString(36);
  return `${USERNAME_PREFIX}${label.slice(0, 3)}_${stamp}${counter}`;
};

describe('Scoreboard REST API (integration)', function () {
  this.timeout(15000);

  let databaseAvailable = true;
  const createdUserIds = [];

  /**
   * Creates a user directly in the database.
   * @param {string} label - A short readable suffix for the username.
   * @returns {Promise<{id: string, username: string}>} The created user.
   */
  const createUser = async (label) => {
    const username = uniqueUsername(label);
    const user = await prisma.user.create({
      data: { username, passwordHash: 'not-a-real-hash' },
      select: { id: true, username: true },
    });
    createdUserIds.push(user.id);
    return user;
  };

  /**
   * Creates a finished game with an explicit winner.
   * @param {string} playerXId - The X player id.
   * @param {string} playerOId - The O player id.
   * @param {string|null} winnerId - The winner id (null for draws).
   * @param {string} result - X_WIN, O_WIN, DRAW or ABANDON.
   * @returns {Promise<object>} The created game.
   */
  const createFinishedGame = (playerXId, playerOId, winnerId, result) =>
    prisma.game.create({
      data: {
        playerXId,
        playerOId,
        winnerId,
        status: 'FINISHED',
        result,
        board: Array(9).fill(null),
        endedAt: new Date(),
      },
    });

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Scoreboard integration tests skipped: database unavailable (${error.message})`);
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
  });

  after(async function () {
    if (databaseAvailable) {
      // Games reference users, so they must go first.
      await prisma.game.deleteMany({
        where: {
          OR: [{ playerXId: { in: createdUserIds } }, { playerOId: { in: createdUserIds } }],
        },
      });
      await prisma.user.deleteMany({ where: { username: { startsWith: USERNAME_PREFIX } } });
    }
    await prisma.$disconnect();
  });

  describe('GET /api/scoreboard', () => {
    it('should return an empty leaderboard when there are no finished games', async () => {
      // Act
      const res = await request(app).get('/api/scoreboard');

      // Assert
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.leaderboard, []);
    });

    it('should rank winners by number of wins in descending order and exclude users without wins', async () => {
      // Arrange
      const alice = await createUser('alice');
      const bob = await createUser('bob');
      const carol = await createUser('carol');
      const dave = await createUser('dave');

      await createFinishedGame(alice.id, bob.id, alice.id, 'X_WIN');
      await createFinishedGame(carol.id, alice.id, alice.id, 'O_WIN');
      await createFinishedGame(bob.id, dave.id, bob.id, 'X_WIN');

      // Act
      const res = await request(app).get('/api/scoreboard');

      // Assert
      assert.equal(res.status, 200);
      const relevant = res.body.leaderboard.filter((entry) =>
        entry.username.startsWith(USERNAME_PREFIX)
      );
      assert.deepEqual(relevant, [
        { username: alice.username, wins: 2 },
        { username: bob.username, wins: 1 },
      ]);
    });

    it('should count abandoned games as wins for the player who stayed', async () => {
      // Arrange
      const winner = await createUser('abandw');
      const leaver = await createUser('abandl');
      await createFinishedGame(winner.id, leaver.id, winner.id, 'ABANDON');

      // Act
      const res = await request(app).get('/api/scoreboard');

      // Assert
      assert.equal(res.status, 200);
      const entry = res.body.leaderboard.find((item) => item.username === winner.username);
      assert.deepEqual(entry, { username: winner.username, wins: 1 });
    });

    it('should only expose username and wins for each entry', async () => {
      // Arrange
      const winner = await createUser('shape');
      const loser = await createUser('shapel');
      await createFinishedGame(winner.id, loser.id, winner.id, 'X_WIN');

      // Act
      const res = await request(app).get('/api/scoreboard');

      // Assert
      assert.equal(res.status, 200);
      const entry = res.body.leaderboard.find((item) => item.username === winner.username);
      assert.deepEqual(Object.keys(entry).sort(), ['username', 'wins']);
    });

    it('should exclude games involving the CPU from the ranking', async () => {
      // Arrange: a human who beats the CPU must not appear in the ranking.
      await ensureBotUser();
      const human = await createUser('vsbot');
      await createFinishedGame(human.id, BOT_USER_ID, human.id, 'X_WIN');

      // Act
      const res = await request(app).get('/api/scoreboard');

      // Assert
      assert.equal(res.status, 200);
      assert.equal(
        res.body.leaderboard.some((entry) => entry.username === BOT_USERNAME),
        false
      );
      assert.equal(
        res.body.leaderboard.some((entry) => entry.username === human.username),
        false
      );
    });
  });
});
