import assert from 'assert';
import {
  createInvitation,
  getInvitation,
  hasOutgoingInvitationTo,
  listIncomingInvitations,
  listOutgoingInvitations,
  headIncomingInvitation,
  acceptInvitation,
  declineInvitation,
  expireInvitation,
  clearInvitationsInvolving,
  clearInvitations,
} from '../../../src/modules/lobby/lobby.service.js';
import { eventBus } from '../../../src/realtime/event-bus.js';
import { ERROR_CODES, INTERNAL_EVENTS } from '../../../src/realtime/events.js';

describe('lobby.service invitations', () => {
  beforeEach(() => clearInvitations());
  after(() => clearInvitations());

  it('creates a pending invitation with an expiry', async () => {
    const invitation = await createInvitation('a', 'b');

    assert.ok(invitation.id);
    assert.equal(invitation.fromUserId, 'a');
    assert.equal(invitation.toUserId, 'b');
    assert.ok(invitation.expiresAt > Date.now());
    assert.deepEqual(getInvitation(invitation.id), invitation);
  });

  it('tracks a pending outgoing invitation per (inviter, target) pair', async () => {
    const invitation = await createInvitation('a', 'b');

    assert.equal(hasOutgoingInvitationTo('a', 'b'), true);
    assert.equal(hasOutgoingInvitationTo('a', 'c'), false);
    assert.equal(hasOutgoingInvitationTo('b', 'a'), false);
    assert.equal(hasOutgoingInvitationTo('c', 'b'), false);
    assert.equal(getInvitation(invitation.id).toUserId, 'b');
  });

  it('lets an inviter hold several outgoing invitations to different targets', async () => {
    const first = await createInvitation('a', 'b');
    const second = await createInvitation('a', 'c');

    assert.deepEqual(
      listOutgoingInvitations('a').map((invitation) => invitation.id),
      [first.id, second.id]
    );
    assert.equal(hasOutgoingInvitationTo('a', 'b'), true);
    assert.equal(hasOutgoingInvitationTo('a', 'c'), true);
  });

  it('rejects a duplicate invitation to the same target', async () => {
    await createInvitation('a', 'b');

    await assert.rejects(() => createInvitation('a', 'b'), {
      code: ERROR_CODES.INVITE_DUPLICATE,
    });
  });

  it('allows re-inviting a target once the previous invitation is gone', async () => {
    const first = await createInvitation('a', 'b');
    await declineInvitation(first.id, 'b');

    const second = await createInvitation('a', 'b');
    assert.equal(second.toUserId, 'b');
  });

  it('queues several invitations for the same invitee, oldest first', async () => {
    const first = await createInvitation('a', 'b');
    const second = await createInvitation('c', 'b');

    assert.deepEqual(
      listIncomingInvitations('b').map((invitation) => invitation.id),
      [first.id, second.id]
    );
    assert.equal(headIncomingInvitation('b').id, first.id);
    assert.equal(headIncomingInvitation('a'), null);
  });

  it('rejects accepting a queued invitation that is not the head', async () => {
    await createInvitation('a', 'b');
    const second = await createInvitation('c', 'b');

    await assert.rejects(() => acceptInvitation(second.id, 'b'), {
      code: ERROR_CODES.INVITE_NOT_HEAD,
    });
    assert.ok(getInvitation(second.id));
  });

  it('rejects declining a queued invitation that is not the head', async () => {
    await createInvitation('a', 'b');
    const second = await createInvitation('c', 'b');

    await assert.rejects(() => declineInvitation(second.id, 'b'), {
      code: ERROR_CODES.INVITE_NOT_HEAD,
    });
    assert.ok(getInvitation(second.id));
  });

  it('expires the rest of the queue once the invitee accepts the head', async () => {
    const first = await createInvitation('a', 'b');
    const queued = await createInvitation('c', 'b');

    const expired = new Promise((resolve) =>
      eventBus.once(INTERNAL_EVENTS.INVITE_EXPIRED, resolve)
    );

    await acceptInvitation(first.id, 'b');

    assert.equal(getInvitation(queued.id), null);
    assert.equal((await expired).invitation.id, queued.id);
  });

  it('accepts an invitation as the invitee and returns the match', async () => {
    const invitation = await createInvitation('a', 'b');

    const match = await acceptInvitation(invitation.id, 'b');

    assert.deepEqual(match, {
      invitationId: invitation.id,
      playerXId: 'a',
      playerOId: 'b',
    });
    assert.equal(getInvitation(invitation.id), null);
  });

  it('emits LOBBY_MATCH when an invitation is accepted', async () => {
    const invitation = await createInvitation('a', 'b');
    const matched = new Promise((resolve) =>
      eventBus.once(INTERNAL_EVENTS.LOBBY_MATCH, resolve)
    );

    await acceptInvitation(invitation.id, 'b');

    assert.deepEqual(await matched, {
      invitationId: invitation.id,
      playerXId: 'a',
      playerOId: 'b',
    });
  });

  it('rejects acceptance by a user who is not the invitee', async () => {
    const invitation = await createInvitation('a', 'b');

    await assert.rejects(() => acceptInvitation(invitation.id, 'c'), {
      code: ERROR_CODES.INVITE_NOT_FOUND,
    });
  });

  it('rejects acceptance of an unknown invitation', async () => {
    await assert.rejects(() => acceptInvitation('nope', 'b'), {
      code: ERROR_CODES.INVITE_NOT_FOUND,
    });
  });

  it('rejects acceptance once the invitation expiry has passed', async () => {
    const invitation = await createInvitation('a', 'b');
    // Force the expiry window without waiting for the timer.
    getInvitation(invitation.id).expiresAt = Date.now() - 1;

    await assert.rejects(() => acceptInvitation(invitation.id, 'b'), {
      code: ERROR_CODES.INVITE_EXPIRED,
    });
  });

  it('declines an invitation as the invitee', async () => {
    const invitation = await createInvitation('a', 'b');

    const declined = await declineInvitation(invitation.id, 'b');

    assert.equal(declined.id, invitation.id);
    assert.equal(getInvitation(invitation.id), null);
  });

  it('rejects decline by a user who is not the invitee', async () => {
    const invitation = await createInvitation('a', 'b');

    await assert.rejects(() => declineInvitation(invitation.id, 'c'), {
      code: ERROR_CODES.INVITE_NOT_FOUND,
    });
  });

  it('expires an invitation and emits INVITE_EXPIRED', async () => {
    const invitation = await createInvitation('a', 'b');
    const expired = new Promise((resolve) =>
      eventBus.once(INTERNAL_EVENTS.INVITE_EXPIRED, resolve)
    );

    const result = await expireInvitation(invitation.id);

    assert.deepEqual(result, invitation);
    assert.equal(getInvitation(invitation.id), null);
    assert.deepEqual((await expired).invitation, invitation);
  });

  it('returns null when expiring an unknown invitation', async () => {
    assert.equal(await expireInvitation('nope'), null);
  });

  it('auto-expires and emits INVITE_EXPIRED after the TTL', async () => {
    const expired = new Promise((resolve) =>
      eventBus.once(INTERNAL_EVENTS.INVITE_EXPIRED, resolve)
    );

    const invitation = await createInvitation('a', 'b', { ttlMs: 20 });

    assert.deepEqual((await expired).invitation.id, invitation.id);
    assert.equal(getInvitation(invitation.id), null);
  });

  it('reports INVITE_EXPIRED (not NOT_FOUND) when acting after auto-expiry', async () => {
    const expired = new Promise((resolve) =>
      eventBus.once(INTERNAL_EVENTS.INVITE_EXPIRED, resolve)
    );
    const invitation = await createInvitation('a', 'b', { ttlMs: 20 });
    await expired;

    // The invitation is already gone from the store, but a slow client that
    // clicks "Accept" must still learn that it EXPIRED, not that it is unknown.
    await assert.rejects(() => acceptInvitation(invitation.id, 'b'), {
      code: ERROR_CODES.INVITE_EXPIRED,
    });
    await assert.rejects(() => declineInvitation(invitation.id, 'b'), {
      code: ERROR_CODES.INVITE_EXPIRED,
    });
  });

  it('clears every invitation involving the given users and notifies each counterpart', async () => {
    // a -> b (outgoing for a, incoming for b) and c -> a (incoming for a).
    const outgoing = await createInvitation('a', 'b');
    const incoming = await createInvitation('c', 'a');

    const expiredIds = [];
    const listener = ({ invitation }) => expiredIds.push(invitation.id);
    eventBus.on(INTERNAL_EVENTS.INVITE_EXPIRED, listener);

    try {
      await clearInvitationsInvolving(['a']);
    } finally {
      eventBus.off(INTERNAL_EVENTS.INVITE_EXPIRED, listener);
    }

    assert.equal(getInvitation(outgoing.id), null);
    assert.equal(getInvitation(incoming.id), null);
    assert.deepEqual(expiredIds.sort(), [outgoing.id, incoming.id].sort());
  });
});
