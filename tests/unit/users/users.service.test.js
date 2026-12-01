import assert from 'assert';
import {
  addOnline,
  removeOnline,
  listOnline,
  clearOnline,
} from '../../../src/modules/users/users.service.js';
import { BOT_USER_ID, BOT_USERNAME } from '../../../src/config/bot.js';

// The CPU is always present and always first; every expectation is built on top
// of it so the human entries remain the real subject of each assertion.
const BOT_ENTRY = { id: BOT_USER_ID, username: BOT_USERNAME, isBot: true };
const withBot = (...users) => [BOT_ENTRY, ...users];

describe('users.service presence registry', () => {
  beforeEach(() => clearOnline());
  after(() => clearOnline());

  it('lists only the CPU when nobody is connected', async () => {
    assert.deepEqual(await listOnline(), withBot());
  });

  it('exposes only id and username for an online user (plus the CPU first)', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');

    assert.deepEqual(await listOnline(), withBot({ id: 'u1', username: 'alice' }));
  });

  it('deduplicates a user connected from multiple sockets', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u1', username: 'alice' }, 's2');

    assert.deepEqual(await listOnline(), withBot({ id: 'u1', username: 'alice' }));
  });

  it('keeps a user online until their last socket disconnects', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u1', username: 'alice' }, 's2');

    removeOnline('s1');
    assert.deepEqual(await listOnline(), withBot({ id: 'u1', username: 'alice' }));

    removeOnline('s2');
    assert.deepEqual(await listOnline(), withBot());
  });

  it('ignores removing an unknown socket', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');

    removeOnline('does-not-exist');

    assert.deepEqual(await listOnline(), withBot({ id: 'u1', username: 'alice' }));
  });

  it('tracks multiple distinct users', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u2', username: 'bob' }, 's2');

    const online = await listOnline();

    assert.equal(online.length, 3);
    assert.deepEqual(
      online.map((user) => user.username).sort(),
      [BOT_USERNAME, 'alice', 'bob'].sort()
    );
  });
});
