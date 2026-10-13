import assert from 'assert';
import {
  addOnline,
  removeOnline,
  listOnline,
  clearOnline,
} from '../../../src/modules/users/users.service.js';

describe('users.service presence registry', () => {
  beforeEach(() => clearOnline());
  after(() => clearOnline());

  it('starts empty', async () => {
    assert.deepEqual(await listOnline(), []);
  });

  it('exposes only id and username for an online user', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');

    assert.deepEqual(await listOnline(), [{ id: 'u1', username: 'alice' }]);
  });

  it('deduplicates a user connected from multiple sockets', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u1', username: 'alice' }, 's2');

    assert.deepEqual(await listOnline(), [{ id: 'u1', username: 'alice' }]);
  });

  it('keeps a user online until their last socket disconnects', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u1', username: 'alice' }, 's2');

    removeOnline('s1');
    assert.deepEqual(await listOnline(), [{ id: 'u1', username: 'alice' }]);

    removeOnline('s2');
    assert.deepEqual(await listOnline(), []);
  });

  it('ignores removing an unknown socket', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');

    removeOnline('does-not-exist');

    assert.deepEqual(await listOnline(), [{ id: 'u1', username: 'alice' }]);
  });

  it('tracks multiple distinct users', async () => {
    addOnline({ id: 'u1', username: 'alice' }, 's1');
    addOnline({ id: 'u2', username: 'bob' }, 's2');

    const online = await listOnline();

    assert.equal(online.length, 2);
    assert.deepEqual(
      online.map((user) => user.username).sort(),
      ['alice', 'bob']
    );
  });
});
