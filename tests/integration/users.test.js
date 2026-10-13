import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import { signToken } from '../../src/modules/auth/token.util.js';
import { addOnline, clearOnline } from '../../src/modules/users/users.service.js';

describe('GET /api/users/online (integration)', () => {
  const token = signToken({ id: 'u-route', username: 'route_user' });

  beforeEach(() => clearOnline());
  after(() => clearOnline());

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/users/online');

    assert.equal(res.status, 401);
  });

  it('returns the currently online users', async () => {
    addOnline({ id: 'u-1', username: 'alice' }, 's1');

    const res = await request(app)
      .get('/api/users/online')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { users: [{ id: 'u-1', username: 'alice' }] });
  });
});
