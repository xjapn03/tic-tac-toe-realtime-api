import assert from 'assert';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import prisma from '../../../src/db/prisma.js';
import { logger } from '../../../src/config/logger.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { EVENTS } from '../../../src/realtime/events.js';
import { clearInvitations } from '../../../src/modules/lobby/lobby.service.js';
import { clearOnline } from '../../../src/modules/users/users.service.js';
import { clearGames } from '../../../src/modules/games/game.service.js';

const USERNAME_PREFIX = 'it_game_';

let usernameCounter = 0;

/**
 * Builds a unique username (<= 20 chars, matching the validation rules).
 * @param {string} label - A short readable suffix.
 * @returns {string} The generated username.
 */
const uniqueUsername = (label) => {
  const stamp = Date.now().toString(36).slice(-5);
  const counter = (usernameCounter++).toString(36);
  return `${USERNAME_PREFIX}${label.slice(0, 3)}_${stamp}${counter}`;
};

describe('Gameplay over Socket.IO (integration)', function () {
  this.timeout(15000);

  let httpServer;
  let ioServer;
  let baseUrl;
  let databaseAvailable = true;

  const createdUserIds = [];
  const clients = [];

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Game integration tests skipped: database unavailable (${error.message})`);
    }

    await new Promise((resolve) => {
      httpServer = http.createServer(app);
      ioServer = createSocketServer(httpServer);
      httpServer.listen(0, () => {
        baseUrl = `http://localhost:${httpServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    ioServer.close();
    await new Promise((resolve) => httpServer.close(resolve));

    if (databaseAvailable && createdUserIds.length > 0) {
      await prisma.game.deleteMany({
        where: {
          OR: [{ playerXId: { in: createdUserIds } }, { playerOId: { in: createdUserIds } }],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
    clearInvitations();
    clearGames();
    clearOnline();
  });

  afterEach(() => {
    while (clients.length > 0) {
      clients.pop().close();
    }
    clearInvitations();
    clearGames();
    clearOnline();
  });

  /**
   * Creates a user in the database.
   * @param {string} label - A short readable suffix.
   * @returns {Promise<{id: string, username: string}>} The created user.
   */
  const createUser = async (label) => {
    const username = uniqueUsername(label);
    const user = await prisma.user.create({
      data: { username, passwordHash: 'not-a-real-hash' },
      select: { id: true, username: true },
    });
    createdUserIds.push(user.id);
    return user;
  };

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

  const next = (emitter, event) => new Promise((r) => emitter.once(event, r));

  /**
   * Runs an invite → accept handshake and returns the started game.
   * @returns {Promise<{x: object, o: object, gameId: string}>} The players and game id.
   */
  const startGame = async () => {
    const inviterUser = await createUser('x');
    const inviteeUser = await createUser('o');

    const inviter = openClient(inviterUser);
    const invitee = openClient(inviteeUser);
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: inviteeUser.id });
    const { inviteId } = await received;

    const started = next(inviter.client, EVENTS.SERVER.GAME_STARTED);
    const initialState = next(inviter.client, EVENTS.SERVER.GAME_STATE);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_ACCEPT, { inviteId });

    const startedPayload = await started;
    const state = await initialState;

    return {
      x: { user: inviterUser, ...inviter },
      o: { user: inviteeUser, ...invitee },
      gameId: startedPayload.gameId,
      startedPayload,
      state,
    };
  };

  it('starts a game on accept with game:started followed by game:state', async () => {
    const game = await startGame();

    assert.equal(game.startedPayload.playerX, game.x.user.username);
    assert.equal(game.startedPayload.playerO, game.o.user.username);
    assert.deepEqual(game.state.board, Array(9).fill(null));
    assert.equal(game.state.currentTurn, game.x.user.username);
  });

  it('plays a full game and emits game:over with the winner', async () => {
    const game = await startGame();

    const moves = async (mark, position) => {
      const state = next(game.x.client, EVENTS.SERVER.GAME_STATE);
      const actor = mark === 'X' ? game.x : game.o;
      actor.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId: game.gameId, position });
      return state;
    };

    await moves('X', 0);
    await moves('O', 3);
    await moves('X', 1);
    await moves('O', 4);

    const finalState = next(game.x.client, EVENTS.SERVER.GAME_STATE);
    const over = next(game.x.client, EVENTS.SERVER.GAME_OVER);
    game.x.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId: game.gameId, position: 2 });

    assert.equal((await finalState).board[2], 'X');
    const overPayload = await over;
    assert.equal(overPayload.result, 'X_WIN');
    assert.equal(overPayload.winner, game.x.user.username);

    const persisted = await prisma.game.findUnique({ where: { id: game.gameId } });
    assert.equal(persisted.status, 'FINISHED');
    assert.equal(persisted.result, 'X_WIN');
    assert.equal(persisted.winnerId, game.x.user.id);
  });

  it('rejects a move out of turn', async () => {
    const game = await startGame();

    const error = next(game.o.client, EVENTS.SERVER.ERROR);
    game.o.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId: game.gameId, position: 0 });

    assert.equal((await error).code, 'NOT_YOUR_TURN');
  });

  it('awards the win to the opponent when a player leaves', async () => {
    const game = await startGame();

    const over = next(game.x.client, EVENTS.SERVER.GAME_OVER);
    game.o.client.emit(EVENTS.CLIENT.GAME_LEAVE, { gameId: game.gameId });

    const overPayload = await over;
    assert.equal(overPayload.result, 'ABANDON');
    assert.equal(overPayload.winner, game.x.user.username);

    const persisted = await prisma.game.findUnique({ where: { id: game.gameId } });
    assert.equal(persisted.status, 'ABANDONED');
    assert.equal(persisted.winnerId, game.x.user.id);
  });

  it('responds to a rejoin with the current game state', async () => {
    const game = await startGame();

    game.x.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId: game.gameId, position: 0 });
    await next(game.x.client, EVENTS.SERVER.GAME_STATE);

    const rejoined = next(game.o.client, EVENTS.SERVER.GAME_STATE);
    game.o.client.emit(EVENTS.CLIENT.GAME_REJOIN, { gameId: game.gameId });

    assert.equal((await rejoined).board[0], 'X');
  });

  it('broadcasts in_game presence status while the game is active and online when it ends', async () => {
    const watcher = openClient(await createUser('s'));
    await watcher.connected;

    // Presence broadcasts are one-shot events; a lazily attached listener can
    // miss them between loop iterations. A persistent recording listener is
    // the only race-free way to assert the lifecycle flips in order.
    const seen = [];
    const record = (payload) => seen.push(payload);
    watcher.client.on(EVENTS.SERVER.USERS_ONLINE, record);

    const game = await startGame();

    /**
     * Waits until at least one recorded broadcast shows the status match.
     * @param {string} userId - The user to watch.
     * @param {string} status - The status to wait for.
     * @returns {Promise<void>} Resolves when seen.
     */
    const waitSeen = (userId, status) => new Promise((resolve) => {
      const poll = setInterval(() => {
        if (seen.some((payload) => payload.users.find((u) => u.id === userId && u.status === status))) {
          clearInterval(poll);
          resolve();
        }
      }, 25);
    });
    await Promise.all([
      waitSeen(game.x.user.id, 'in_game'),
      waitSeen(game.o.user.id, 'in_game'),
    ]);

    // End the game and confirm both players flip back to 'online'.
    seen.length = 0;
    game.o.client.emit(EVENTS.CLIENT.GAME_LEAVE, { gameId: game.gameId });
    await next(game.x.client, EVENTS.SERVER.GAME_OVER);

    await Promise.all([
      waitSeen(game.o.user.id, 'online'),
      waitSeen(game.x.user.id, 'online'),
    ]);

    const endPayload = seen.at(-1);
    assert.deepEqual(
      endPayload.users.filter(
        (u) => u.id === game.x.user.id || u.id === game.o.user.id
      ),
      [
        { id: game.x.user.id, username: game.x.user.username, status: 'online' },
        { id: game.o.user.id, username: game.o.user.username, status: 'online' },
      ]
    );

    watcher.client.off(EVENTS.SERVER.USERS_ONLINE, record);
  });

  it('rejects an invitation with USER_IN_GAME for a player in an active game', async () => {
    const game = await startGame();

    const outsiderUser = await createUser('s');

    // Invite the O player, who is inside an active game. The error event goes
    // to the inviter (the outsider client).
    const inviter = openClient(outsiderUser);
    await inviter.connected;
    const error = next(inviter.client, EVENTS.SERVER.ERROR);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: game.o.user.id });

    assert.equal((await error).code, 'USER_IN_GAME');
  });
});

describe('Gameplay disconnect grace (auto-forfeit)', function () {
  this.timeout(15000);

  let httpServer;
  let ioServer;
  let baseUrl;
  let databaseAvailable = true;

  const createdUserIds = [];
  const graceClients = [];

  before(async function () {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      databaseAvailable = false;
      logger.warn(`Disconnect grace tests skipped: database unavailable (${error.message})`);
    }

    await new Promise((resolve) => {
      httpServer = http.createServer(app);
      // Short grace so the timeout path is testable within the suite budget.
      ioServer = createSocketServer(httpServer, { disconnectGraceMs: 300 });
      httpServer.listen(0, () => {
        baseUrl = `http://localhost:${httpServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    ioServer.close();
    await new Promise((resolve) => httpServer.close(resolve));

    if (databaseAvailable && createdUserIds.length > 0) {
      await prisma.game.deleteMany({
        where: {
          OR: [{ playerXId: { in: createdUserIds } }, { playerOId: { in: createdUserIds } }],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  beforeEach(function () {
    if (!databaseAvailable) {
      this.skip();
    }
  });

  afterEach(() => {
    while (graceClients.length > 0) {
      graceClients.pop().close();
    }
  });

  const createUser = async (label) => {
    const username = uniqueUsername(label);
    const user = await prisma.user.create({
      data: { username, passwordHash: 'not-a-real-hash' },
      select: { id: true, username: true },
    });
    createdUserIds.push(user.id);
    return user;
  };

  const openClient = (user) => {
    const client = ioClient(baseUrl, {
      auth: { token: signToken(user) },
      transports: ['websocket'],
      reconnection: false,
    });
    graceClients.push(client);
    return { client, connected: new Promise((r) => client.once('connect', r)) };
  };

  const next = (emitter, event) => new Promise((r) => emitter.once(event, r));

  const startGame = async () => {
    const inviterUser = await createUser('x');
    const inviteeUser = await createUser('o');

    const inviter = openClient(inviterUser);
    const invitee = openClient(inviteeUser);
    await Promise.all([inviter.connected, invitee.connected]);

    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    inviter.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: inviteeUser.id });
    const { inviteId } = await received;

    const started = next(inviter.client, EVENTS.SERVER.GAME_STARTED);
    const initialState = next(inviter.client, EVENTS.SERVER.GAME_STATE);
    invitee.client.emit(EVENTS.CLIENT.LOBBY_INVITE_ACCEPT, { inviteId });

    const startedPayload = await started;
    await initialState;

    return {
      x: { user: inviterUser, ...inviter },
      o: { user: inviteeUser, ...invitee },
      gameId: startedPayload.gameId,
    };
  };

  it('awards the opponent with ABANDON when a player drops and never reconnects', async () => {
    const game = await startGame();

    const over = next(game.x.client, EVENTS.SERVER.GAME_OVER);
    game.o.client.disconnect(true);

    const payload = await over;
    assert.equal(payload.result, 'ABANDON');
    assert.equal(payload.winner, game.x.user.username);

    const persisted = await prisma.game.findUnique({ where: { id: game.gameId } });
    assert.equal(persisted.status, 'ABANDONED');
    assert.equal(persisted.winnerId, game.x.user.id);
  });

  it('lets a player reconnect and resume instead of forfeiting inside the window', async () => {
    const game = await startGame();

    // Records any late game:over on X's side to spot an unwanted forfeit.
    let overSeen = false;
    const rememberOver = () => {
      overSeen = true;
    };
    game.x.client.on(EVENTS.SERVER.GAME_OVER, rememberOver);

    game.o.client.disconnect(true);

    // O reconnects immediately (fresh socket, same user) before the grace ends.
    const returned = openClient(game.o.user);
    await returned.connected;
    const rejoined = next(returned.client, EVENTS.SERVER.GAME_STATE);
    returned.client.emit(EVENTS.CLIENT.GAME_REJOIN, { gameId: game.gameId });
    assert.equal((await rejoined).board.every((cell) => cell === null), true);

    // Outlives the grace window: the game must NOT be auto-forfeited.
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(overSeen, false);

    // The game remains playable: X moves successfully.
    const state = next(game.x.client, EVENTS.SERVER.GAME_STATE);
    game.x.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId: game.gameId, position: 0 });
    assert.equal((await state).board[0], 'X');
  });
});
