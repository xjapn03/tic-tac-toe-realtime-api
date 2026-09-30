import assert from 'assert';
import jwt from 'jsonwebtoken';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
} from '../../../src/modules/auth/token.util.js';
import { config } from '../../../src/config/env.js';

describe('Auth Token & Password Utilities (token.util.js)', () => {
  describe('hashPassword', () => {
    it('should hash a plain text password into a bcrypt string', async () => {
      const password = 'mySecretPassword123';
      const hash = await hashPassword(password);

      assert.strictEqual(typeof hash, 'string');
      assert.notStrictEqual(hash, password);
      // Bcrypt hash starts with $2a$, $2b$, or $2y$
      assert.match(hash, /^\$2[aby]\$\d{2}\$/);
    });

    it('should generate distinct hashes for the same password due to salting', async () => {
      const password = 'testPassword';
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);

      assert.notStrictEqual(hash1, hash2);
    });
  });

  describe('verifyPassword', () => {
    it('should return true when plain text password matches the hash', async () => {
      const password = 'correctPassword';
      const hash = await hashPassword(password);

      const isValid = await verifyPassword(password, hash);
      assert.strictEqual(isValid, true);
    });

    it('should return false when plain text password does not match the hash', async () => {
      const password = 'correctPassword';
      const wrongPassword = 'wrongPassword';
      const hash = await hashPassword(password);

      const isValid = await verifyPassword(wrongPassword, hash);
      assert.strictEqual(isValid, false);
    });
  });

  describe('signToken', () => {
    it('should sign a valid JWT token with the expected payload', () => {
      const payload = { id: 'user-uuid-1234', username: 'playerX' };
      const token = signToken(payload);

      assert.strictEqual(typeof token, 'string');
      const parts = token.split('.');
      assert.strictEqual(parts.length, 3);

      const decoded = jwt.decode(token);
      assert.strictEqual(decoded.id, payload.id);
      assert.strictEqual(decoded.username, payload.username);
    });
  });

  describe('verifyToken', () => {
    it('should verify and decode a valid token', () => {
      const payload = { id: 'user-uuid-5678', username: 'playerO' };
      const token = signToken(payload);

      const decoded = verifyToken(token);
      assert.strictEqual(decoded.id, payload.id);
      assert.strictEqual(decoded.username, payload.username);
      assert.ok(decoded.iat);
      assert.ok(decoded.exp);
    });

    it('should throw an error if the token has been tampered with', () => {
      const payload = { id: 'user-uuid-1', username: 'playerX' };
      const token = signToken(payload);
      const tamperedToken = token.slice(0, -5) + 'abcde';

      assert.throws(() => {
        verifyToken(tamperedToken);
      }, /invalid signature|jwt malformed/i);
    });

    it('should throw an error if the token is expired', () => {
      const payload = { id: 'user-uuid-1', username: 'playerX' };
      const expiredToken = jwt.sign(payload, config.jwtSecret, {
        expiresIn: '-1s',
      });

      assert.throws(() => {
        verifyToken(expiredToken);
      }, /jwt expired/i);
    });
  });
});
