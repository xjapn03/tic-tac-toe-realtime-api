import assert from 'assert';
import { config } from '../../../src/config/env.js';
import { requireAdmin } from '../../../src/modules/admin/admin.middleware.js';

/**
 * Builds a minimal Express response double that records status/body.
 * @returns {object} The fake response.
 */
const makeResponse = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

describe('requireAdmin', () => {
  const original = config.adminUsernames;

  beforeEach(() => {
    config.adminUsernames = ['root'];
  });

  after(() => {
    config.adminUsernames = original;
  });

  it('calls next for an allowlisted admin', () => {
    let called = false;

    requireAdmin({ user: { username: 'root' } }, makeResponse(), () => {
      called = true;
    });

    assert.equal(called, true);
  });

  it('returns 403 for an authenticated non-admin', () => {
    const res = makeResponse();
    let called = false;

    requireAdmin({ user: { username: 'bob' } }, res, () => {
      called = true;
    });

    assert.equal(called, false);
    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.body, { error: 'Forbidden' });
  });

  it('returns 403 when there is no authenticated user', () => {
    const res = makeResponse();

    requireAdmin({}, res, () => {});

    assert.equal(res.statusCode, 403);
  });
});
