import assert from 'assert';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { EVENTS } from '../../../src/realtime/events.js';
import { config } from '../../../src/config/env.js';
import { clearOnline } from '../../../src/modules/users/users.service.js';
import { clearMetrics } from '../../../src/modules/admin/admin.service.js';

const ADMIN_USERNAME = 'rt_admin_user';
const USER_USERNAME = 'rt_regular_user';

/**
 * Waits for a fixed amount of time.
 * @param {number} ms - Milliseconds to wait.
 * @returns {Promise<void>}
 */
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Admin metrics over Socket.IO (integration)', function () {
  this.timeout(10000);

  let httpServer;
  let ioServer;
  let baseUrl;
  const clients = [];
  const original = config.adminUsernames;

  before((done) => {
    config.adminUsernames = [ADMIN_USERNAME];
    httpServer = http.createServer(app);
    ioServer = createSocketServer(httpServer);
    httpServer.listen(0, () => {
      baseUrl = `http://localhost:${httpServer.address().port}`;
      done();
    });
  });

  after((done) => {
    config.adminUsernames = original;
    ioServer.close();
    httpServer.close(done);
  });

  beforeEach(() => {
    clearOnline();
    clearMetrics();
  });

  afterEach(() => {
    while (clients.length > 0) {
      clients.pop().close();
    }
    clearOnline();
  });

  /**
   * Opens an authenticated client.
   * @param {{id: string, username: string}} user - The identity to sign.
   * @returns {{client: import('socket.io-client').Socket, connected: Promise<void>}}
   */
  const openClient = (user) => {
    const client = ioClient(baseUrl, {
      auth: { token: signToken(user) },
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(client);

    return {
      client,
      connected: new Promise((resolve) => client.once('connect', resolve)),
    };
  };

  it('pushes a snapshot to an admin right after they subscribe', async () => {
    // Arrange
    const admin = openClient({ id: 'a-1', username: ADMIN_USERNAME });
    await admin.connected;

    // Act
    const metrics = new Promise((resolve) =>
      admin.client.once(EVENTS.SERVER.ADMIN_METRICS, resolve)
    );
    admin.client.emit(EVENTS.CLIENT.ADMIN_SUBSCRIBE);
    const payload = await metrics;

    // Assert
    assert.equal(typeof payload.generatedAt, 'number');
    assert.ok(Array.isArray(payload.users.list));
    assert.ok(payload.users.list.some((user) => user.isBot === true));
    assert.ok(payload.connections.current >= 1);
    assert.ok(Array.isArray(payload.games.list));
    assert.ok(Array.isArray(payload.errors.recent));
  });

  it('never streams metrics to a non-admin socket', async () => {
    // Arrange
    const user = openClient({ id: 'u-1', username: USER_USERNAME });
    await user.connected;

    // Act
    let received = false;
    user.client.on(EVENTS.SERVER.ADMIN_METRICS, () => {
      received = true;
    });
    user.client.emit(EVENTS.CLIENT.ADMIN_SUBSCRIBE);
    await delay(250);

    // Assert
    assert.equal(received, false);
  });

  it('counts the open sockets in the snapshot', async () => {
    // Arrange
    const admin = openClient({ id: 'a-1', username: ADMIN_USERNAME });
    const user = openClient({ id: 'u-1', username: USER_USERNAME });
    await Promise.all([admin.connected, user.connected]);

    // Act
    const metrics = new Promise((resolve) =>
      admin.client.once(EVENTS.SERVER.ADMIN_METRICS, resolve)
    );
    admin.client.emit(EVENTS.CLIENT.ADMIN_SUBSCRIBE);
    const payload = await metrics;

    // Assert
    assert.ok(payload.connections.current >= 2);
    assert.ok(payload.connections.total >= 2);
  });
});
