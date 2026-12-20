import test from 'node:test';
import assert from 'node:assert/strict';
import { validMark, uniqueStudents, validAttendanceDate, portalAnnouncements } from './portalSafety.ts';
import type { Announcement } from '../types/erp.ts';

test('blank marks are missing, explicit zero is valid', () => {
  for (const value of [null, undefined, false, '', ' ', [], NaN, Infinity, -1, 21]) {
    assert.equal(validMark(value, 20), false);
  }
  for (const value of [0, '0', 20, '19.5']) assert.ok(validMark(value, 20));
});

test('attendance dates must exist and rosters contain distinct students', () => {
  assert.ok(validAttendanceDate('2024-02-29'));
  for (const date of ['2026-02-29', '2026-04-31', '2026-00-10', '2026-1-1', null]) {
    assert.equal(validAttendanceDate(date), false);
  }
  const row = { studentId: 's' };
  assert.ok(uniqueStudents([row]));
  for (const entries of [[], [null], [row, row], [{}]]) assert.equal(uniqueStudents(entries), false);
});

test('announcements respect audience, dates, section and private read receipts', () => {
  const base: Announcement = {
    id: 'a', authorId: 'admin', authorName: 'Admin', authorRole: 'Admin', title: '', message: '',
    isPinned: false, status: 'Published', publishDate: '2026-12-19', expiryDate: '2026-12-19',
    audienceType: 'Class', targetClassId: '10', targetSectionId: 'A', createdAt: '',
    readByUserIds: ['admin', 'viewer', 'other'],
  };
  for (const role of ['Student', 'Teacher'] as const) {
    const visible = portalAnnouncements([base, { ...base, status: 'Draft' },
      { ...base, publishDate: '2026-12-20' }, { ...base, expiryDate: '2026-12-18' },
      { ...base, targetSectionId: 'B' }, { ...base, audienceType: role === 'Teacher' ? 'Students' : 'Teachers' }],
      { id: 'viewer', role }, '2026-12-19', (c, s) => c === '10' && s === 'A');
    assert.deepEqual(visible, [{ ...base, readByUserIds: ['viewer'] }]);
    assert.equal(base.readByUserIds.length, 3);
  }
});
