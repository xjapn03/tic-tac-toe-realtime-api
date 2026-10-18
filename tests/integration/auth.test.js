import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import prisma from '../../src/db/prisma.js';
import { logger } from '../../src/config/logger.js';
import { verifyToken } from '../../src/modules/auth/token.util.js';

const USERNAME_PREFIX = 'it_auth_';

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

describe('Auth REST API (integration)', function () {
  this.timeout(15000);

  let databaseAvailable = true;

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Auth integration tests skipped: database unavailable (${error.message})`);
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
  });

  after(async function () {
    if (databaseAvailable) {
      await prisma.user.deleteMany({ where: { username: { startsWith: USERNAME_PREFIX } } });
    }
    await prisma.$disconnect();
  });

  describe('POST /api/auth/register', () => {
    it('should create the user and return 201 with token and public user', async function () {
      // Arrange
      const username = uniqueUsername('register');
      const payload = { username, password: 'secretpassword' };

      // Act
      const res = await request(app).post('/api/auth/register').send(payload);

      // Assert
      assert.equal(res.status, 201);
      assert.equal(typeof res.body.token, 'string');
      assert.deepEqual(Object.keys(res.body.user).sort(), ['id', 'isAdmin', 'username']);
      assert.equal(res.body.user.username, username);
      assert.equal(res.body.user.isAdmin, false);
      assert.equal(res.body.user.passwordHash, undefined);

      const decoded = verifyToken(res.body.token);
      assert.equal(decoded.id, res.body.user.id);
      assert.equal(decoded.username, username);

      const stored = await prisma.user.findUnique({ where: { username } });
      assert.notEqual(stored.passwordHash, 'secretpassword');
    });

    it('should return 400 when the username is already taken', async function () {
      // Arrange
      const username = uniqueUsername('duplicate');
      await request(app).post('/api/auth/register').send({ username, password: 'secretpassword' });

      // Act
      const res = await request(app)
        .post('/api/auth/register')
        .send({ username, password: 'anotherpassword' });

      // Assert
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Username already taken');
    });

    it('should return 400 when the password is missing', async function () {
      // Arrange
      const username = uniqueUsername('nopassword');

      // Act
      const res = await request(app).post('/api/auth/register').send({ username });

      // Assert
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Password is required');
    });

    it('should return 400 when the username does not satisfy the rules', async function () {
      // Act
      const res = await request(app)
        .post('/api/auth/register')
        .send({ username: 'ab', password: 'secretpassword' });

      // Assert
      assert.equal(res.status, 400);
      assert.match(res.body.error, /between 3 and 20 characters/);
    });

    it('should return 400 when the body is empty', async function () {
      // Act
      const res = await request(app).post('/api/auth/register').send({});

      // Assert
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Username is required');
    });
  });

  describe('POST /api/auth/login', () => {
    it('should authenticate a registered user and return 200 with token and user', async function () {
      // Arrange
      const username = uniqueUsername('login');
      const password = 'secretpassword';
      await request(app).post('/api/auth/register').send({ username, password });

      // Act
      const res = await request(app).post('/api/auth/login').send({ username, password });

      // Assert
      assert.equal(res.status, 200);
      assert.equal(typeof res.body.token, 'string');
      assert.equal(res.body.user.username, username);
      assert.equal(res.body.user.passwordHash, undefined);
    });

    it('should return 401 when the password is wrong', async function () {
      // Arrange
      const username = uniqueUsername('wrongpass');
      await request(app).post('/api/auth/register').send({ username, password: 'secretpassword' });

      // Act
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username, password: 'wrongpassword' });

      // Assert
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Invalid credentials');
    });

    it('should return 401 when the user does not exist', async function () {
      // Act
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: uniqueUsername('ghost'), password: 'secretpassword' });

      // Assert
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Invalid credentials');
    });

    it('should return 400 when the body is empty', async function () {
      // Act
      const res = await request(app).post('/api/auth/login').send({});

      // Assert
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Username is required');
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return the authenticated user profile with a valid token', async function () {
      // Arrange
      const username = uniqueUsername('me');
      const registerRes = await request(app)
        .post('/api/auth/register')
        .send({ username, password: 'secretpassword' });
      const { token, user } = registerRes.body;

      // Act
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

      // Assert
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { user: { id: user.id, username, isAdmin: false } });
    });

    it('should return 401 when the Authorization header is missing', async function () {
      // Act
      const res = await request(app).get('/api/auth/me');

      // Assert
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Unauthorized');
    });

    it('should return 401 when the token is invalid', async function () {
      // Act
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not.a.real.token');

      // Assert
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Unauthorized');
    });
  });
});
