import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { LiveSync } from './liveSync.ts';
import { reconcile } from '../utils/liveSync.ts';

function subscribe(hub: LiveSync, session: string, user = 'student', expires = Date.now() + 30000) {
  const sink = Object.assign(new EventEmitter(), {
    status: 200,
    data: '',
    ended: false,
    accepts: true,
    set() {},
    sendStatus(n: number) {
      this.status = n;
    },
    write(s: string) {
      this.data += s;
      return this.accepts;
    },
    end() {
      this.ended = true;
      sink.emit('close');
    },
    destroy() {
      this.end();
    },
  });
  hub.subscribe(sink as unknown as Response, session, user, expires);
  return sink;
}

test('live hints carry no records and private notifications only wake the intended user', (t) => {
  const hub = new LiveSync();
  t.after(() => hub.close());
  const a = subscribe(hub, 'one'),
    b = subscribe(hub, 'two', 'teacher');
  hub.changed('teacher');
  assert.equal(a.data, '!');
  assert.equal(b.data, '!!');
  hub.changed();
  assert.equal(a.data, '!!');
  assert.equal(b.data, '!!!');
});

test('logout closes duplicate tabs and revocation can keep the password-changing session', (t) => {
  const hub = new LiveSync();
  t.after(() => hub.close());
  const a = subscribe(hub, 'one'),
    b = subscribe(hub, 'one'),
    c = subscribe(hub, 'two'),
    d = subscribe(hub, 'three');
  hub.close('one');
  hub.revoke('student', 'two');
  hub.changed();
  assert.deepEqual([a.ended, b.ended, c.ended, d.ended], [true, true, false, true]);
  assert.equal(c.data, '!!');
  assert.equal(a.data, '!');
});

test('expired, disconnected and slow subscribers are removed and session capacity is bounded', (t) => {
  const hub = new LiveSync();
  t.after(() => hub.close());
  const expired = subscribe(hub, 'one', 'teacher', Date.now() - 1);
  const slow = subscribe(hub, 'one');
  slow.accepts = false;
  const closed = subscribe(hub, 'one');
  subscribe(hub, 'one');
  assert.equal(subscribe(hub, 'one').status, 429);
  closed.emit('close');
  hub.changed();
  hub.changed();
  assert.ok(expired.ended && slow.ended);
  assert.equal(slow.data, '!!');
  assert.equal(closed.data, '!');
  assert.equal(subscribe(hub, 'one').status, 200);
});

test('refresh preserves unrelated sheets but drops missing fields and revoked records', () => {
  const original = { marks: [0], profiles: ['one', 'two'], private: true };
  assert.equal(reconcile(original, structuredClone(original)), original);
  const next = reconcile<object>(original, { marks: [0], profiles: ['two'] });
  assert.deepEqual(next, { marks: [0], profiles: ['two'] });
  assert.equal((next as typeof original).marks, original.marks);
});
