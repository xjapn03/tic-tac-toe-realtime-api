import assert from 'assert';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { EVENTS, INTERNAL_EVENTS } from '../../../src/realtime/events.js';
import { eventBus } from '../../../src/realtime/event-bus.js';
import { clearInvitations } from '../../../src/modules/lobby/lobby.service.js';
import { clearOnline } from '../../../src/modules/users/users.service.js';

/**
 * Starts an HTTP+Socket.IO server on a random port.
 * @param {object} [overrides] - Dependency overrides for the socket server.
 * @returns {Promise<{httpServer: import('http').Server, ioServer: import('socket.io').Server, baseUrl: string}>}
 */
const startServer = (overrides) =>
  new Promise((resolve) => {
    const httpServer = http.createServer(app);
    const ioServer = createSocketServer(httpServer, overrides);
    httpServer.listen(0, () => {
      resolve({ httpServer, ioServer, baseUrl: `http://localhost:${httpServer.address().port}` });
    });
  });

describe('Lobby invitations over Socket.IO (integration)', function () {
  this.timeout(10000);

  let httpServer;
  let ioServer;
  let baseUrl;
  const clients = [];

  before(async () => {
    ({ httpServer, ioServer, baseUrl } = await startServer());
  });

  after((done) => {
    ioServer.close();
    httpServer.close(done);
  });

  beforeEach(() => clearInvitations());

  afterEach(() => {
    while (clients.length > 0) {
      clients.pop().close();
    }
    clearInvitations();
    clearOnline();
  });

  /**
   * Opens an authenticated client and pre-registers its connect promise.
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
    return { client, connected: new Promise((r) => client.once('connect', r)) };
  };

  /**
   * Waits for the next occurrence of an event on a socket/emitter.
   * @param {object} emitter - An EventEmitter-like object.
   * @param {string} event - The event name.
   * @returns {Promise<object>} The payload.
   */
  const next = (emitter, event) => new Promise((r) => emitter.once(event, r));

  it('delivers an invitation to the invitee', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });

    const payload = await received;
    assert.equal(payload.fromUsername, 'inviter');
    assert.ok(payload.inviteId);
  });

  it('reports USER_OFFLINE when inviting an offline user', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    await inviter.connected;

    const error = next(inviter.client, EVENTS.SERVER.ERROR);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'ghost' });

    assert.equal((await error).code, 'USER_OFFLINE');
  });

  it('acks the inviter with lobby:invite:sent and allows inviting other targets', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    const third = openClient({ id: 'inv-c', username: 'third' });
    await Promise.all([inviter.connected, invitee.connected, third.connected]);

    const sentOne = next(inviter.client, EVENTS.SERVER.LOBBY_INVITE_SENT);
    const receivedOne = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });
    const sentPayload = await sentOne;
    const receivedPayload = await receivedOne;

    assert.equal(sentPayload.toUserId, 'inv-b');
    assert.equal(sentPayload.inviteId, receivedPayload.inviteId);

    // A second invitation to a DIFFERENT target must succeed: an inviter may
    // hold several outgoing invitations (one per target).
    const sentTwo = next(inviter.client, EVENTS.SERVER.LOBBY_INVITE_SENT);
    const receivedTwo = next(third.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-c' });

    assert.equal((await sentTwo).toUserId, 'inv-c');
    await receivedTwo;
  });

  it('reports INVITE_DUPLICATE when inviting the same user twice', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });
    await received;

    const error = next(inviter.client, EVENTS.SERVER.ERROR);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });

    assert.equal((await error).code, 'INVITE_DUPLICATE');
  });

  it('queues invitations from several inviters for the same invitee', async () => {
    const first = openClient({ id: 'q-a', username: 'first' });
    const second = openClient({ id: 'q-c', username: 'second' });
    const invitee = openClient({ id: 'q-b', username: 'invitee' });
    await Promise.all([first.connected, second.connected, invitee.connected]);

    const receivedOne = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    first.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'q-b' });
    const firstPayload = await receivedOne;

    const receivedTwo = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    second.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'q-b' });
    const secondPayload = await receivedTwo;

    assert.equal(firstPayload.fromUsername, 'first');
    assert.equal(secondPayload.fromUsername, 'second');
    assert.notEqual(firstPayload.inviteId, secondPayload.inviteId);
  });

  it('rejects acting on a non-head queued invitation', async () => {
    const first = openClient({ id: 'h-a', username: 'first' });
    const second = openClient({ id: 'h-c', username: 'second' });
    const invitee = openClient({ id: 'h-b', username: 'invitee' });
    await Promise.all([first.connected, second.connected, invitee.connected]);

    const receivedOne = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    first.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'h-b' });
    await receivedOne;

    const receivedTwo = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    second.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'h-b' });
    const { inviteId } = await receivedTwo;

    const error = next(invitee.client, EVENTS.SERVER.ERROR);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_DECLINE, { inviteId });

    assert.equal((await error).code, 'INVITE_NOT_HEAD');
  });

  it('expires the remaining queue when the invitee accepts the head', async () => {
    const first = openClient({ id: 'x-a', username: 'first' });
    const second = openClient({ id: 'x-c', username: 'second' });
    const invitee = openClient({ id: 'x-b', username: 'invitee' });
    await Promise.all([first.connected, second.connected, invitee.connected]);

    const receivedOne = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    first.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'x-b' });
    const head = await receivedOne;

    const receivedTwo = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    second.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'x-b' });
    const queued = await receivedTwo;

    const queuedExpired = next(second.client, EVENTS.SERVER.LOBBY_INVITE_EXPIRED);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_ACCEPT, { inviteId: head.inviteId });

    assert.equal((await queuedExpired).inviteId, queued.inviteId);
  });

  it('emits an internal LOBBY_MATCH when the invitee accepts', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });
    const { inviteId } = await received;

    const matched = next(eventBus, INTERNAL_EVENTS.LOBBY_MATCH);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_ACCEPT, { inviteId });

    assert.deepEqual(await matched, {
      invitationId: inviteId,
      playerXId: 'inv-a',
      playerOId: 'inv-b',
    });
  });

  it('notifies the inviter when the invitee declines', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });
    const { inviteId } = await received;

    const declined = next(inviter.client, EVENTS.SERVER.LOBBY_INVITE_DECLINED);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_DECLINE, { inviteId });

    const payload = await declined;
    assert.equal(payload.inviteId, inviteId);
    assert.equal(payload.toUsername, 'invitee');
  });

  it('answers lobby:invitations:request with incoming and outgoing queues', async () => {
    const inviter = openClient({ id: 'inv-a', username: 'inviter' });
    const invitee = openClient({ id: 'inv-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'inv-b' });
    await received;

    // The inviter sees the outgoing invitation; the invitee sees the queue.
    // Counterpart usernames resolve via the database, which these synthetic ids
    // are not part of, so they come back as null (structure is what matters).
    const outgoingSnapshot = next(inviter.client, EVENTS.SERVER.LOBBY_INVITATIONS);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITATIONS_REQUEST);
    const outgoingPayload = await outgoingSnapshot;

    assert.equal(outgoingPayload.incoming.length, 0);
    assert.equal(outgoingPayload.outgoing.length, 1);
    assert.equal(outgoingPayload.outgoing[0].toUserId, 'inv-b');
    assert.ok(outgoingPayload.outgoing[0].inviteId);
    assert.ok(outgoingPayload.outgoing[0].expiresAt > Date.now());

    const incomingSnapshot = next(invitee.client, EVENTS.SERVER.LOBBY_INVITATIONS);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITATIONS_REQUEST);
    const incomingPayload = await incomingSnapshot;

    assert.equal(incomingPayload.outgoing.length, 0);
    assert.equal(incomingPayload.incoming.length, 1);
    assert.equal(incomingPayload.incoming[0].fromUserId, 'inv-a');
    assert.ok(incomingPayload.incoming[0].inviteId);
  });
});

describe('Lobby invitation expiry over Socket.IO (integration)', function () {
  this.timeout(10000);

  let httpServer;
  let ioServer;
  let baseUrl;
  const clients = [];

  before(async () => {
    // Short TTL so the test does not have to wait the production 30s.
    ({ httpServer, ioServer, baseUrl } = await startServer({ inviteTtlMs: 60 }));
  });

  after((done) => {
    ioServer.close();
    httpServer.close(done);
  });

  afterEach(() => {
    while (clients.length > 0) {
      clients.pop().close();
    }
    clearInvitations();
    clearOnline();
  });

  const openClient = (user) => {
    const client = ioClient(baseUrl, {
      auth: { token: signToken(user) },
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(client);
    return { client, connected: new Promise((r) => client.once('connect', r)) };
  };

  const next = (emitter, event) => new Promise((r) => emitter.once(event, r));

  it('notifies both players when an invitation expires', async () => {
    const inviter = openClient({ id: 'exp-a', username: 'inviter' });
    const invitee = openClient({ id: 'exp-b', username: 'invitee' });
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: 'exp-b' });
    const { inviteId } = await received;

    const inviterExpired = next(inviter.client, EVENTS.SERVER.LOBBY_INVITE_EXPIRED);
    const inviteeExpired = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_EXPIRED);

    assert.equal((await inviterExpired).inviteId, inviteId);
    assert.equal((await inviteeExpired).inviteId, inviteId);
  });
});
