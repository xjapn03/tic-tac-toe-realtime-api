import assert from 'assert';
import jwt from 'jsonwebtoken';
import { requireAuth } from '../../../src/modules/auth/auth.middleware.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { config } from '../../../src/config/env.js';

/**
 * Builds a minimal Express-like response stub.
 * @returns {object} The response stub recording status and body.
 */
const createResponse = () => {
  const res = { statusCode: null, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
};

describe('Auth Middleware (requireAuth)', () => {
  it('should call next() and inject the payload when the token is valid', () => {
    // Arrange
    const payload = { id: 'user-uuid-1', username: 'playerX' };
    const token = signToken(payload);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = createResponse();
    let nextCalled = false;
    const next = () => {
      nextCalled = true;
    };

    // Act
    requireAuth(req, res, next);

    // Assert
    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, null);
    assert.equal(req.user.id, payload.id);
    assert.equal(req.user.username, payload.username);
  });

  it('should accept a lowercase bearer scheme', () => {
    // Arrange
    const token = signToken({ id: 'user-uuid-2', username: 'playerO' });
    const req = { headers: { authorization: `bearer ${token}` } };
    const res = createResponse();
    let nextCalled = false;

    // Act
    requireAuth(req, res, () => {
      nextCalled = true;
    });

    // Assert
    assert.equal(nextCalled, true);
    assert.equal(req.user.username, 'playerO');
  });

  it('should respond 401 when the Authorization header is missing', () => {
    // Arrange
    const req = { headers: {} };
    const res = createResponse();
    let nextCalled = false;

    // Act
    requireAuth(req, res, () => {
      nextCalled = true;
    });

    // Assert
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Unauthorized');
  });

  it('should respond 401 when the scheme is not Bearer', () => {
    // Arrange
    const token = signToken({ id: 'user-uuid-3', username: 'playerX' });
    const req = { headers: { authorization: `Basic ${token}` } };
    const res = createResponse();

    // Act
    requireAuth(req, res, () => assert.fail('next should not be called'));

    // Assert
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Unauthorized');
  });

  it('should respond 401 when the header has no token', () => {
    // Arrange
    const req = { headers: { authorization: 'Bearer' } };
    const res = createResponse();

    // Act
    requireAuth(req, res, () => assert.fail('next should not be called'));

    // Assert
    assert.equal(res.statusCode, 401);
  });

  it('should respond 401 when the token signature is tampered', () => {
    // Arrange
    const token = signToken({ id: 'user-uuid-4', username: 'playerX' });
    const tamperedToken = token.slice(0, -5) + 'abcde';
    const req = { headers: { authorization: `Bearer ${tamperedToken}` } };
    const res = createResponse();

    // Act
    requireAuth(req, res, () => assert.fail('next should not be called'));

    // Assert
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Unauthorized');
  });

  it('should respond 401 when the token is expired', () => {
    // Arrange
    const expiredToken = jwt.sign(
      { id: 'user-uuid-5', username: 'playerX' },
      config.jwtSecret,
      { expiresIn: '-1s' }
    );
    const req = { headers: { authorization: `Bearer ${expiredToken}` } };
    const res = createResponse();

    // Act
    requireAuth(req, res, () => assert.fail('next should not be called'));

    // Assert
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error, 'Unauthorized');
  });

  it('should respond 401 when the header is not a string', () => {
    // Arrange
    const req = { headers: { authorization: ['Bearer token'] } };
    const res = createResponse();

    // Act
    requireAuth(req, res, () => assert.fail('next should not be called'));

    // Assert
    assert.equal(res.statusCode, 401);
  });
});
