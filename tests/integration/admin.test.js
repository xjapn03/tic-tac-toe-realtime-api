import assert from 'assert';
import request from 'supertest';
import app from '../../src/app.js';
import { config } from '../../src/config/env.js';
import { signToken } from '../../src/modules/auth/token.util.js';

const ADMIN_USERNAME = 'it_admin_root';
const NON_ADMIN_USERNAME = 'it_admin_user';

const adminToken = signToken({ id: 'u-admin', username: ADMIN_USERNAME });
const userToken = signToken({ id: 'u-user', username: NON_ADMIN_USERNAME });

describe('GET /api/admin/stats (integration)', () => {
  const original = config.adminUsernames;

  before(() => {
    config.adminUsernames = [ADMIN_USERNAME];
  });

  after(() => {
    config.adminUsernames = original;
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/admin/stats');

    assert.equal(res.status, 401);
  });

  it('forbids authenticated non-admin users', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${userToken}`);

    assert.equal(res.status, 403);
    assert.deepEqual(res.body, { error: 'Forbidden' });
  });

  it('returns the metrics snapshot for an admin', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(res.status, 200);
    assert.deepEqual(
      Object.keys(res.body).sort(),
      ['connections', 'errors', 'events', 'games', 'generatedAt', 'users']
    );
    assert.equal(typeof res.body.generatedAt, 'number');
    assert.ok(Array.isArray(res.body.users.list));
    assert.equal(typeof res.body.users.online, 'number');
    assert.deepEqual(res.body.games.list, []);
    assert.ok(res.body.connections.total >= 0);
    assert.ok(Array.isArray(res.body.errors.recent));
  });

  it('never leaks sensitive fields', async () => {
    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);

    const body = JSON.stringify(res.body);

    assert.equal(body.includes('passwordHash'), false);
    assert.equal(body.includes('token'), false);
  });
});
