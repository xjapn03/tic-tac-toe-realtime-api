import request from 'supertest';
import assert from 'assert';
import app from '../src/app.js';

describe('GET /health', () => {
  it('responds with OK status', async function() {
    const res = await request(app)
      .get('/health')
      .set('Accept', 'application/json');

    assert.equal(res.status, 200);
    assert.equal(res.type, 'application/json');
    assert.equal(res.body.status, 'OK');
  });
});

describe('GET /404', () => {
  it('responds with a 404', async function() {
    const res = await request(app)
      .get('/404')
      .set('Accept', 'application/json');

    assert.equal(res.status, 404);
  });
});
