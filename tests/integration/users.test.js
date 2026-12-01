import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import prisma from '../../src/db/prisma.js';
import { logger } from '../../src/config/logger.js';
import { signToken, verifyToken } from '../../src/modules/auth/token.util.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../src/config/bot.js';
import { addOnline, clearOnline, listOnline } from '../../src/modules/users/users.service.js';

describe('GET /api/users/online (integration)', () => {
  const token = signToken({ id: 'u-route', username: 'route_user' });

  beforeEach(() => clearOnline());
  after(() => clearOnline());

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/users/online');

    assert.equal(res.status, 401);
  });

  it('returns the currently online users with the CPU first', async () => {
    addOnline({ id: 'u-1', username: 'alice' }, 's1');

    const res = await request(app)
      .get('/api/users/online')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      users: [
        { id: BOT_USER_ID, username: BOT_USERNAME, isBot: true },
        { id: 'u-1', username: 'alice' },
      ],
    });
  });
});


const USERNAME_PREFIX = 'it_user_';
const createdUserIds = [];

let nameCounter = 0;

/**
 * Builds a unique username (<= 20 chars, matching the validation rules).
 * @param {string} label - A short readable suffix.
 * @returns {string} The generated username.
 */
const createName = (label) => {
  const stamp = Date.now().toString(36).slice(-5);
  const counter = (nameCounter++).toString(36);
  return `${USERNAME_PREFIX}${label.slice(0, 4)}_${stamp}${counter}`;
};

/**
 * Creates a user in the database with a signed token.
 * @param {string} label - A short readable suffix.
 * @returns {Promise<{id: string, username: string, token: string}>} The created user.
 */
const createUser = async (label) => {
  const username = createName(label);
  const user = await prisma.user.create({
    data: { username, passwordHash: 'not-a-real-hash' },
    select: { id: true, username: true },
  });
  createdUserIds.push(user.id);
  return { ...user, token: signToken(user) };
};

describe('PUT /api/users/me (integration)', function () {
  this.timeout(10000);

  let databaseAvailable = true;

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Users profile integration tests skipped: database unavailable (${error.message})`);
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
    clearOnline();
  });

  after(async function () {
    if (databaseAvailable && createdUserIds.length > 0) {
      await prisma.game.deleteMany({
        where: {
          OR: [{ playerXId: { in: createdUserIds } }, { playerOId: { in: createdUserIds } }],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
    clearOnline();
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).put('/api/users/me').send({ username: 'new_name' });

    assert.equal(res.status, 401);
  });

  it('rejects usernames that violate the validation rules', async () => {
    const dbUser = await createUser('rulebreak');

    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${dbUser.token}`)
      .send({ username: 'x!' });

    assert.equal(res.status, 400);
  });

  it('renames the user and returns a fresh token', async () => {
    const dbUser = await createUser('renamee');
    const newName = createName('renamed');

    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${dbUser.token}`)
      .send({ username: newName });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, { id: dbUser.id, username: newName, isAdmin: false });
    assert.ok(res.body.token);

    const decoded = verifyToken(res.body.token);
    assert.equal(decoded.username, newName);

    const persisted = await prisma.user.findUnique({ where: { id: dbUser.id } });
    assert.equal(persisted.username, newName);
  });

  it('returns 409 when the username is already taken', async () => {
    const occupied = await createUser('occupied');
    const dbUser = await createUser('occupier');

    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${dbUser.token}`)
      .send({ username: occupied.username });

    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'Username already taken');
  });

  it('mirrors the rename on the online presence registry', async () => {
    const dbUser = await createUser('mirroring');
    addOnline({ id: dbUser.id, username: dbUser.username }, 'sock-mirror');

    const newName = createName('renamed');

    await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${dbUser.token}`)
      .send({ username: newName });

    const entry = (await listOnline()).find((user) => user.id === dbUser.id);
    assert.equal(entry.id, dbUser.id);
    assert.equal(entry.username, newName);
  });
});

describe('DELETE /api/users/me (integration)', function () {
  this.timeout(10000);

  let databaseAvailable = true;

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Users delete tests skipped: database unavailable (${error.message})`);
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).delete('/api/users/me');

    assert.equal(res.status, 401);
  });

  it('deletes the account and cascades its games away', async function () {
    const ghost = await createUser('ghost');
    const survivor = await createUser('survivor');

    // A finished game between them: ghost wins as X.
    const game = await prisma.game.create({
      data: {
        playerXId: ghost.id,
        playerOId: survivor.id,
        winnerId: ghost.id,
        status: 'FINISHED',
        result: 'X_WIN',
        board: [],
      },
    });

    const res = await request(app)
      .delete('/api/users/me')
      .set('Authorization', `Bearer ${ghost.token}`);

    assert.equal(res.status, 204);

    const deletedUser = await prisma.user.findUnique({ where: { id: ghost.id } });
    assert.equal(deletedUser, null);

    const cascadeGame = await prisma.game.findUnique({ where: { id: game.id } });
    assert.equal(cascadeGame, null);

    // The survivor and games NOT involving the deleted user remain untouched.
    const survivingUser = await prisma.user.findUnique({ where: { id: survivor.id } });
    assert.ok(survivingUser);
  });
});
