import assert from 'assert';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { EVENTS } from '../../../src/realtime/events.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../../src/config/bot.js';
import { clearOnline } from '../../../src/modules/users/users.service.js';

describe('Presence over Socket.IO (integration)', function () {
  this.timeout(10000);

  let httpServer;
  let ioServer;
  let baseUrl;
  const clients = [];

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

  beforeEach(() => clearOnline());

  afterEach(() => {
    while (clients.length > 0) {
      clients.pop().close();
    }
    clearOnline();
  });

  /**
   * Opens a client and registers both promises up-front to avoid missing the
   * events that Socket.IO may deliver immediately after the handshake.
   * @param {{id: string, username: string}} user - The identity to sign.
   * @returns {{client: import('socket.io-client').Socket, connected: Promise<void>, online: Promise<object>}}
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
      online: new Promise((resolve) =>
        client.once(EVENTS.SERVER.USERS_ONLINE, resolve)
      ),
    };
  };

  /**
   * Waits for the next users:online broadcast after this call.
   * @param {import('socket.io-client').Socket} client - The client to listen on.
   * @returns {Promise<object>} The payload.
   */
  const nextOnline = (client) =>
    new Promise((resolve) => client.once(EVENTS.SERVER.USERS_ONLINE, resolve));

  it('sends the online list with the CPU first and the client itself on connect', async () => {
    // Arrange
    const alice = openClient({ id: 'p-alice', username: 'p_alice' });

    // Act
    await alice.connected;
    const payload = await alice.online;

    // Assert
    assert.deepEqual(payload.users, [
      { id: BOT_USER_ID, username: BOT_USERNAME, status: 'online', isBot: true },
      { id: 'p-alice', username: 'p_alice', status: 'online' },
    ]);
  });

  it('broadcasts the updated list to everyone when someone connects', async () => {
    // Arrange
    const alice = openClient({ id: 'p-alice', username: 'p_alice' });
    await alice.connected;
    await alice.online;

    // Act
    const aliceUpdate = nextOnline(alice.client);
    const bob = openClient({ id: 'p-bob', username: 'p_bob' });
    await bob.connected;
    const [alicePayload, bobPayload] = await Promise.all([aliceUpdate, bob.online]);

    // Assert
    const expected = [BOT_USER_ID, 'p-alice', 'p-bob'].sort();
    assert.deepEqual(alicePayload.users.map((u) => u.id).sort(), expected);
    assert.deepEqual(bobPayload.users.map((u) => u.id).sort(), expected);
  });

  it('broadcasts the updated list when a client disconnects', async () => {
    // Arrange
    const alice = openClient({ id: 'p-alice', username: 'p_alice' });
    await alice.connected;
    await alice.online;

    const aliceSeesBoth = nextOnline(alice.client);
    const bob = openClient({ id: 'p-bob', username: 'p_bob' });
    await bob.connected;
    await Promise.all([aliceSeesBoth, bob.online]);

    // Act
    const aliceAfterLeave = nextOnline(alice.client);
    bob.client.close();
    const payload = await aliceAfterLeave;

    // Assert
    assert.deepEqual(payload.users, [
      { id: BOT_USER_ID, username: BOT_USERNAME, status: 'online', isBot: true },
      { id: 'p-alice', username: 'p_alice', status: 'online' },
    ]);
  });
});
