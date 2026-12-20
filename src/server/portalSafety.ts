import type { Announcement, User } from '../types/erp.ts';

export function portalAnnouncements(
  announcements: Announcement[], viewer: Pick<User, 'id' | 'role'>,
  today: string, inClass: (classId: string, sectionId: string | null) => boolean
) {
  return announcements.filter(a => {
    if (viewer.role === 'Teacher' && a.authorId === viewer.id) return true;
    if (a.status !== 'Published' || !a.publishDate || a.publishDate > today ||
        (a.expiryDate && a.expiryDate < today)) return false;
    if (a.audienceType === 'Class') return !!a.targetClassId && inClass(a.targetClassId, a.targetSectionId);
    return a.audienceType === 'All' || a.audienceType === (viewer.role === 'Teacher' ? 'Teachers' : 'Students');
  }).map(a => ({ ...a, readByUserIds: a.readByUserIds.filter(id => id === viewer.id) }));
}

export function validAttendanceDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function uniqueStudents(entries: unknown): boolean {
  return Array.isArray(entries) && entries.length > 0 &&
    entries.every(row => typeof row?.studentId === 'string' && row.studentId.trim()) &&
    new Set(entries.map(row => row.studentId)).size === entries.length;
}

export function validMark(value: unknown, maximum: number) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim()))) return false;
  return Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= maximum;
}
