import assert from 'assert';
import http from 'http';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import app from '../../../src/app.js';
import prisma from '../../../src/db/prisma.js';
import { logger } from '../../../src/config/logger.js';
import { createSocketServer } from '../../../src/realtime/socket.server.js';
import { signToken } from '../../../src/modules/auth/token.util.js';
import { EVENTS } from '../../../src/realtime/events.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../../src/config/bot.js';
import { clearInvitations } from '../../../src/modules/lobby/lobby.service.js';
import { clearOnline } from '../../../src/modules/users/users.service.js';
import { clearGames } from '../../../src/modules/games/game.service.js';

const USERNAME_PREFIX = 'it_bot_';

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

describe('CPU opponent over Socket.IO (integration)', function () {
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
      logger.warn(`CPU integration tests skipped: database unavailable (${error.message})`);
    }

    await new Promise((resolve) => {
      httpServer = http.createServer(app);
      // Short delay keeps the suite fast; it still exercises the async turn.
      ioServer = createSocketServer(httpServer, { botMoveDelayMs: 10 });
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
   * Polls a predicate until it holds or the budget runs out.
   * @param {() => boolean} predicate - The condition to wait for.
   * @returns {Promise<void>} Resolves once the predicate is true.
   */
  const waitFor = (predicate) =>
    new Promise((resolve, reject) => {
      const deadline = Date.now() + 3000;
      const poll = setInterval(() => {
        if (predicate()) {
          clearInterval(poll);
          resolve();
        } else if (Date.now() > deadline) {
          clearInterval(poll);
          reject(new Error('waitFor timed out'));
        }
      }, 10);
    });

  /**
   * Invites the CPU and resolves once the game starts.
   * @param {object} player - The human player ({client, user}).
   * @returns {Promise<{gameId: string, started: object, initial: object}>} The started game.
   */
  const startBotGame = async (player) => {
    const started = next(player.client, EVENTS.SERVER.GAME_STARTED);
    const initial = next(player.client, EVENTS.SERVER.GAME_STATE);

    player.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: BOT_USER_ID });

    const startedPayload = await started;
    const initialState = await initial;

    return { gameId: startedPayload.gameId, started: startedPayload, initial: initialState };
  };

  it('starts a game immediately when inviting the CPU (no invite handshake)', async () => {
    const humanUser = await createUser('solo');
    const human = openClient(humanUser);
    await human.connected;

    const { started, initial } = await startBotGame(human);

    assert.equal(started.playerX, humanUser.username);
    assert.equal(started.playerO, BOT_USERNAME);
    assert.deepEqual(initial.board, Array(9).fill(null));
    assert.equal(initial.currentTurn, humanUser.username);

    // The CPU account is created on demand with the isBot flag.
    const bot = await prisma.user.findUnique({ where: { id: BOT_USER_ID } });
    assert.equal(bot.username, BOT_USERNAME);
    assert.equal(bot.isBot, true);
  });

  it('plays a CPU move automatically after the human move', async () => {
    const humanUser = await createUser('turn');
    const human = openClient(humanUser);
    await human.connected;

    const { gameId } = await startBotGame(human);

    // Record every state so the human's move and the CPU's reply are both seen
    // regardless of which arrives first.
    const states = [];
    const record = (payload) => states.push(payload);
    human.client.on(EVENTS.SERVER.GAME_STATE, record);

    human.client.emit(EVENTS.CLIENT.GAME_MOVE, { gameId, position: 4 });

    await waitFor(() => states.length > 0 && states.at(-1).board.some((cell) => cell === 'O'));
    human.client.off(EVENTS.SERVER.GAME_STATE, record);

    const finalBoard = states.at(-1).board;
    assert.equal(finalBoard[4], 'X');
    assert.equal(finalBoard.filter((cell) => cell === 'O').length, 1);
  });

  it('persists a CPU game and keeps it out of the scoreboard', async () => {
    const humanUser = await createUser('rank');
    const human = openClient(humanUser);
    await human.connected;

    const { gameId } = await startBotGame(human);

    const over = next(human.client, EVENTS.SERVER.GAME_OVER);
    human.client.emit(EVENTS.CLIENT.GAME_LEAVE, { gameId });
    const overPayload = await over;

    assert.equal(overPayload.result, 'ABANDON');
    assert.equal(overPayload.winner, BOT_USERNAME);

    const persisted = await prisma.game.findUnique({ where: { id: gameId } });
    assert.equal(persisted.status, 'ABANDONED');
    assert.equal(persisted.winnerId, BOT_USER_ID);

    const res = await request(app).get('/api/scoreboard');
    assert.equal(res.status, 200);
    assert.equal(res.body.leaderboard.some((entry) => entry.username === BOT_USERNAME), false);
  });

  it('cancels the player\'s pending invitations when they play the CPU', async () => {
    const humanUser = await createUser('cancel');
    const inviteeUser = await createUser('target');
    const human = openClient(humanUser);
    const invitee = openClient(inviteeUser);
    await Promise.all([human.connected, invitee.connected]);

    // The human first invites a real user (outgoing invitation pending)...
    const received = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_RECEIVED);
    human.client.emit(EVENTS.CLIENT.LOBBY_INVITE, { toUserId: inviteeUser.id });
    const { inviteId } = await received;

    // ...then plays the CPU: the game starts and the pending invitation is
    // cancelled, notifying the counterpart via lobby:invite:expired.
    const expired = next(invitee.client, EVENTS.SERVER.LOBBY_INVITE_EXPIRED);
    const { started } = await startBotGame(human);

    assert.equal((await expired).inviteId, inviteId);
    assert.equal(started.playerO, BOT_USERNAME);
  });
});
