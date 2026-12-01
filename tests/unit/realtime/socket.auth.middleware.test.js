import assert from 'assert';
import jwt from 'jsonwebtoken';
import { socketAuthMiddleware } from '../../../src/realtime/socket.auth.middleware.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { ERROR_CODES } from '../../../src/realtime/events.js';
import { config } from '../../../src/config/env.js';

/**
 * Builds a minimal fake Socket.IO socket carrying a handshake token.
 * Only the fields the middleware reads are provided, keeping the unit test
 * independent from a real network connection.
 * @param {string|undefined} token - The token to expose in handshake.auth.
 * @returns {{handshake: {auth: {token: string|undefined}}, data: object}} The fake socket.
 */
const fakeSocket = (token) => ({
  handshake: { auth: { token } },
  data: {},
});

/**
 * Creates a capturing `next` callback so the test can inspect how the
 * middleware continued the chain (no error vs. an Error instance).
 * @returns {{next: Function, getError: () => Error|undefined, wasCalled: () => boolean}} The harness.
 */
const captureNext = () => {
  let called = false;
  let error;

  return {
    next: (err) => {
      called = true;
      error = err;
    },
    getError: () => error,
    wasCalled: () => called,
  };
};

describe('Socket Auth Middleware', () => {
  it('should call next() and attach the decoded user for a valid token', () => {
    // Arrange
    const token = signToken({ id: 'user-1', username: 'playerX' });
    const socket = fakeSocket(token);
    const harness = captureNext();

    // Act
    socketAuthMiddleware(socket, harness.next);

    // Assert
    assert.equal(harness.wasCalled(), true);
    assert.equal(harness.getError(), undefined);
    assert.deepEqual(socket.data.user, { id: 'user-1', username: 'playerX' });
  });

  it('should reject with UNAUTHORIZED when the token is missing', () => {
    // Arrange
    const socket = fakeSocket(undefined);
    const harness = captureNext();

    // Act
    socketAuthMiddleware(socket, harness.next);

    // Assert
    assert.ok(harness.getError() instanceof Error);
    assert.equal(harness.getError().message, ERROR_CODES.UNAUTHORIZED);
    assert.equal(socket.data.user, undefined);
  });

  it('should reject with UNAUTHORIZED when the token is invalid', () => {
    // Arrange
    const socket = fakeSocket('not.a.real.token');
    const harness = captureNext();

    // Act
    socketAuthMiddleware(socket, harness.next);

    // Assert
    assert.ok(harness.getError() instanceof Error);
    assert.equal(harness.getError().message, ERROR_CODES.UNAUTHORIZED);
    assert.equal(socket.data.user, undefined);
  });

  it('should reject with UNAUTHORIZED when the token has expired', () => {
    // Arrange
    const expiredToken = jwt.sign({ id: 'user-1', username: 'playerX' }, config.jwtSecret, {
      expiresIn: '-1s',
    });
    const socket = fakeSocket(expiredToken);
    const harness = captureNext();

    // Act
    socketAuthMiddleware(socket, harness.next);

    // Assert
    assert.ok(harness.getError() instanceof Error);
    assert.equal(harness.getError().message, ERROR_CODES.UNAUTHORIZED);
    assert.equal(socket.data.user, undefined);
  });
});
