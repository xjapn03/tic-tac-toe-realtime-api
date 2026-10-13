import assert from 'assert';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { ERROR_CODES } from '../../../src/realtime/events.js';

describe('Socket.IO JWT handshake (integration)', function () {
  this.timeout(10000);

  let httpServer;
  let ioServer;
  let baseUrl;

  before((done) => {
    httpServer = http.createServer(app);
    ioServer = createSocketServer(httpServer);
    // Port 0 lets the OS pick a free port, so tests never collide with a dev server.
    httpServer.listen(0, () => {
      baseUrl = `http://localhost:${httpServer.address().port}`;
      done();
    });
  });

  after((done) => {
    ioServer.close();
    httpServer.close(done);
  });

  /**
   * Opens a client connection with the given auth payload.
   * @param {object} auth - The handshake auth object.
   * @returns {import('socket.io-client').Socket} The connected client.
   */
  const connectWith = (auth) =>
    ioClient(baseUrl, {
      auth,
      transports: ['websocket'],
      reconnection: false,
    });

  it('accepts the connection when the token is valid', (done) => {
    // Arrange
    const token = signToken({ id: 'user-1', username: 'playerX' });
    const client = connectWith({ token });

    // Act / Assert
    client.on('connect', () => {
      assert.equal(client.connected, true);
      client.close();
      done();
    });

    client.on('connect_error', (error) => {
      client.close();
      done(error);
    });
  });

  it('rejects the connection with UNAUTHORIZED when the token is invalid', (done) => {
    // Arrange
    const client = connectWith({ token: 'not.a.real.token' });

    // Act / Assert
    client.on('connect', () => {
      client.close();
      done(new Error('the connection should have been rejected'));
    });

    client.on('connect_error', (error) => {
      assert.equal(error.message, ERROR_CODES.UNAUTHORIZED);
      client.close();
      done();
    });
  });

  it('rejects the connection with UNAUTHORIZED when the token is missing', (done) => {
    // Arrange
    const client = connectWith({});

    // Act / Assert
    client.on('connect', () => {
      client.close();
      done(new Error('the connection should have been rejected'));
    });

    client.on('connect_error', (error) => {
      assert.equal(error.message, ERROR_CODES.UNAUTHORIZED);
      client.close();
      done();
    });
  });
});
