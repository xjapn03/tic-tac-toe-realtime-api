import assert from 'assert';
import { BOT_USER_ID, BOT_USERNAME, isBotId } from '../../../src/config/bot.js';
import { USERNAME_PATTERN, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from '../../../src/modules/auth/auth.schemas.js';

describe('bot identity', () => {
  it('uses a display name accepted by the username rules', () => {
    assert.equal(typeof BOT_USERNAME, 'string');
    assert.ok(BOT_USERNAME.length >= USERNAME_MIN_LENGTH);
    assert.ok(BOT_USERNAME.length <= USERNAME_MAX_LENGTH);
    assert.equal(USERNAME_PATTERN.test(BOT_USERNAME), true);
  });

  it('recognises the CPU id and only the CPU id', () => {
    assert.equal(isBotId(BOT_USER_ID), true);
    assert.equal(isBotId('some-other-user-id'), false);
    assert.equal(isBotId(undefined), false);
  });
});
