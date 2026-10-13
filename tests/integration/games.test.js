import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import prisma from '../../src/db/prisma.js';
import { logger } from '../../src/config/logger.js';
import { signToken } from '../../src/modules/auth/token.util.js';
import * as repository from '../../src/modules/games/game.repository.js';

const USERNAME_PREFIX = 'it_games_';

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

describe('Games REST API (integration)', function () {
  this.timeout(15000);

  let databaseAvailable = true;
  const createdUserIds = [];

  /**
   * Creates a user directly in the database and signs a token for it.
   * Bootstrapping through Prisma (instead of /register) keeps these tests
   * focused on the games module.
   * @param {string} label - A short readable suffix for the username.
   * @returns {Promise<{id: string, username: string, token: string}>} The user and its token.
   */
  const createUser = async (label) => {
    const username = uniqueUsername(label);
    const user = await prisma.user.create({
      data: { username, passwordHash: 'not-a-real-hash' },
      select: { id: true, username: true },
    });
    createdUserIds.push(user.id);
    return { ...user, token: signToken({ id: user.id, username: user.username }) };
  };

  /**
   * Creates a game row with an explicit start time so ordering assertions are
   * deterministic.
   * @param {string} playerXId - The X player id.
   * @param {string} playerOId - The O player id.
   * @param {object} [overrides] - Extra fields to merge into the record.
   * @returns {Promise<object>} The created game.
   */
  const createGame = (playerXId, playerOId, overrides = {}) =>
    prisma.game.create({
      data: {
        playerXId,
        playerOId,
        status: 'IN_PROGRESS',
        board: Array(9).fill(null),
        ...overrides,
      },
    });

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Games integration tests skipped: database unavailable (${error.message})`);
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

  describe('GET /api/games/history', () => {
    it('should return 401 when the Authorization header is missing', async () => {
      // Act
      const res = await request(app).get('/api/games/history');

      // Assert
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Unauthorized');
    });

    it('should return an empty list when the user has no games', async () => {
      // Arrange
      const user = await createUser('empty');

      // Act
      const res = await request(app)
        .get('/api/games/history')
        .set('Authorization', `Bearer ${user.token}`);

      // Assert
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.games, []);
    });

    it("should return only the authenticated user's games ordered by startedAt desc", async () => {
      // Arrange
      const user = await createUser('order');
      const other = await createUser('other');
      const another = await createUser('third');
      const older = await createGame(user.id, other.id, {
        startedAt: new Date('2026-01-01T10:00:00Z'),
      });
      const newer = await createGame(other.id, user.id, {
        startedAt: new Date('2026-01-02T10:00:00Z'),
      });
      // Game between two other users: must not appear in the authenticated user's history.
      await createGame(other.id, another.id, { startedAt: new Date('2026-01-03T10:00:00Z') });

      // Act
      const res = await request(app)
        .get('/api/games/history')
        .set('Authorization', `Bearer ${user.token}`);

      // Assert
      assert.equal(res.status, 200);
      assert.equal(res.body.games.length, 2);
      assert.deepEqual(
        res.body.games.map((game) => game.id),
        [newer.id, older.id]
      );
    });
  });

  describe('GET /api/games/:id', () => {
    it('should return 200 with the game detail including players', async () => {
      // Arrange
      const playerX = await createUser('detailx');
      const playerO = await createUser('detailo');
      const game = await createGame(playerX.id, playerO.id);

      // Act
      const res = await request(app)
        .get(`/api/games/${game.id}`)
        .set('Authorization', `Bearer ${playerX.token}`);

      // Assert
      assert.equal(res.status, 200);
      assert.equal(res.body.game.id, game.id);
      assert.equal(res.body.game.status, 'IN_PROGRESS');
      assert.equal(res.body.game.playerX.username, playerX.username);
      assert.equal(res.body.game.playerO.username, playerO.username);
      assert.equal(res.body.game.playerX.passwordHash, undefined);
    });

    it('should return 404 when the game does not exist', async () => {
      // Arrange
      const user = await createUser('missing');

      // Act
      const res = await request(app)
        .get('/api/games/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${user.token}`);

      // Assert
      assert.equal(res.status, 404);
      assert.equal(res.body.error, 'Game not found');
    });

    it('should return 401 when the Authorization header is missing', async () => {
      // Act
      const res = await request(app).get(
        '/api/games/00000000-0000-0000-0000-000000000000'
      );

      // Assert
      assert.equal(res.status, 401);
    });
  });

  describe('game.repository', () => {
    it('create should persist an IN_PROGRESS game for the given players', async () => {
      // Arrange
      const playerX = await createUser('repox');
      const playerO = await createUser('repoo');
      const board = Array(9).fill(null);

      // Act
      const game = await repository.create(playerX.id, playerO.id, board);

      // Assert
      assert.equal(game.status, 'IN_PROGRESS');
      assert.equal(game.playerXId, playerX.id);
      assert.equal(game.playerOId, playerO.id);
      assert.deepEqual(game.board, board);
      assert.equal(game.result, null);
      assert.equal(game.winnerId, null);
    });

    it('finish should store status, result, winner, finalBoard and endedAt', async () => {
      // Arrange
      const playerX = await createUser('finx');
      const playerO = await createUser('fino');
      const game = await repository.create(playerX.id, playerO.id, Array(9).fill(null));
      const finalBoard = ['X', 'X', 'X', null, null, null, null, null, null];

      // Act
      const finished = await repository.finish(
        game.id,
        'FINISHED',
        'X_WIN',
        playerX.id,
        finalBoard
      );

      // Assert
      assert.equal(finished.status, 'FINISHED');
      assert.equal(finished.result, 'X_WIN');
      assert.equal(finished.winnerId, playerX.id);
      assert.deepEqual(finished.board, finalBoard);
      assert.ok(finished.endedAt instanceof Date);
    });

    it('findById should return null for an unknown id', async () => {
      // Act
      const found = await repository.findById('00000000-0000-0000-0000-000000000000');

      // Assert
      assert.equal(found, null);
    });

    it('listByUser should return games where the user plays as X or O', async () => {
      // Arrange
      const user = await createUser('list');
      const other = await createUser('listo');
      const asX = await createGame(user.id, other.id);
      const asO = await createGame(other.id, user.id);

      // Act
      const games = await repository.listByUser(user.id);

      // Assert
      assert.deepEqual(
        games.map((game) => game.id).sort(),
        [asX.id, asO.id].sort()
      );
    });
  });
});
