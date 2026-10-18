import assert from 'assert';
import {
  getSnapshot,
  getEventRate,
  recordConnection,
  recordDisconnection,
  recordError,
  recordEvent,
  clearMetrics,
} from '../../../src/modules/admin/admin.service.js';
import { ADMIN_ERROR_BUFFER_SIZE } from '../../../src/config/admin.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../../src/config/bot.js';

/**
 * Builds a fake presence service returning a fixed list.
 * @param {Array<object>} users - The presence entries.
 * @returns {{listOnline: () => Promise<Array<object>>}} The fake service.
 */
const fakeUsersService = (users) => ({ listOnline: async () => users });

/**
 * Builds a fake game service.
 * @param {Array<object>} games - The active games to report.
 * @param {Set<string>} inGame - Ids that report as in-game.
 * @returns {{listActiveGames: () => Array<object>, isUserInGame: (id: string) => boolean}} The fake service.
 */
const fakeGameService = (games = [], inGame = new Set()) => ({
  listActiveGames: () => games,
  isUserInGame: (id) => inGame.has(id),
});

describe('admin.service', () => {
  beforeEach(() => clearMetrics());

  describe('getSnapshot', () => {
    it('separates humans from bots and derives each status', async () => {
      const users = [
        { id: BOT_USER_ID, username: BOT_USERNAME, isBot: true },
        { id: 'u-1', username: 'alice' },
        { id: 'u-2', username: 'bob' },
      ];

      const snapshot = await getSnapshot({
        usersService: fakeUsersService(users),
        gameService: fakeGameService([], new Set(['u-2'])),
      });

      assert.equal(snapshot.users.online, 2);
      assert.equal(snapshot.users.inGame, 1);
      assert.equal(snapshot.users.bots, 1);
      assert.equal(snapshot.users.list.length, 3);

      const bot = snapshot.users.list.find((user) => user.id === BOT_USER_ID);
      assert.deepEqual(bot, { id: BOT_USER_ID, username: BOT_USERNAME, status: 'online', isBot: true });
    });

    it('reports the active games and their count', async () => {
      const games = [
        { id: 'g-1', playerX: { id: 'u-1', username: 'alice' }, playerO: { id: BOT_USER_ID, username: 'CPU' }, isBot: true },
      ];

      const snapshot = await getSnapshot({
        usersService: fakeUsersService([]),
        gameService: fakeGameService(games),
      });

      assert.equal(snapshot.games.active, 1);
      assert.deepEqual(snapshot.games.list, games);
    });
  });

  describe('connections', () => {
    it('tracks current and cumulative connections, never below zero', async () => {
      recordConnection();
      recordConnection();
      recordDisconnection();
      recordDisconnection();
      recordDisconnection();

      const snapshot = await getSnapshot({
        usersService: fakeUsersService([]),
        gameService: fakeGameService(),
      });

      assert.deepEqual(snapshot.connections, { current: 0, total: 2 });
    });
  });

  describe('error buffer', () => {
    it('keeps only the most recent errors, newest first', async () => {
      for (let i = 0; i < ADMIN_ERROR_BUFFER_SIZE + 5; i += 1) {
        recordError({ source: 'rest', status: 500, method: 'GET', url: '/x', message: `m${i}` });
      }

      const snapshot = await getSnapshot({
        usersService: fakeUsersService([]),
        gameService: fakeGameService(),
      });

      assert.equal(snapshot.errors.recent.length, ADMIN_ERROR_BUFFER_SIZE);
      assert.equal(snapshot.errors.total, ADMIN_ERROR_BUFFER_SIZE + 5);
      assert.equal(snapshot.errors.recent[0].message, `m${ADMIN_ERROR_BUFFER_SIZE + 4}`);
    });

    it('truncates long messages and normalises unknown sources', async () => {
      recordError({ message: 'x'.repeat(500) });

      const { errors } = await getSnapshot({
        usersService: fakeUsersService([]),
        gameService: fakeGameService(),
      });

      const [entry] = errors.recent;
      assert.equal(entry.source, 'socket');
      assert.equal(entry.message.length, 201);
      assert.equal(entry.code, null);
      assert.equal(entry.status, null);
    });

    it('counts errors as events', async () => {
      recordError({ source: 'socket', code: 'INVALID_MOVE', message: 'bad move' });

      const snapshot = await getSnapshot({
        usersService: fakeUsersService([]),
        gameService: fakeGameService(),
      });

      assert.equal(snapshot.events.total, 1);
      assert.equal(snapshot.errors.total, 1);
    });
  });

  describe('event rate', () => {
    it('reports the per-minute rate from recent events', async () => {
      recordEvent();
      recordEvent();
      recordEvent();

      assert.equal(getEventRate(), 3);
    });
  });
});
