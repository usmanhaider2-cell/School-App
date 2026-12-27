import { attendanceVersion, marksVersion, matchesVersion, conflictMessage } from './src/utils/editVersion.ts';
import { financeActions, writeScope } from './src/server/writeScope.ts';
import type { SaveDelta } from './src/utils/compactSave.ts';
import { ReviewError, StudentApproval, studentDigest } from './src/server/studentApproval.ts';
import { RequestBudget } from './src/server/httpSafety.ts';
import { LiveSync } from './src/server/liveSync.ts';
import { changeTimetable, visibleTimetables, TimetableError } from './src/server/timetable.ts';
import { programme } from './src/utils/timetable.ts';
import { challanInstructions } from './src/utils/challanInstructions.ts';
import { assetEncoding, sendPortal } from './src/server/response.ts';
import { prepareFeeStructure } from './src/server/feeStructure.ts';
import { settingsUpdate, validateMutation } from './src/server/formValidation.ts';
import { guardBody, installHeaders, requestError } from './src/server/httpSafety.ts';
import { lookupLogin } from './src/server/portalRead.ts';
import { indexChallans } from './src/utils/financeIndex.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { portalAnnouncements, uniqueStudents, validAttendanceDate, validMark } from './src/server/portalSafety.ts';
import { activePeriod, assessmentCalendarError } from './src/utils/academicCalendar.ts';
import { changeCalendar } from './src/server/academicCalendar.ts';
import 'dotenv/config';
import http from 'http';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  approvedFor, canInvite, clearLinks, confirmInvitation, issueInvitation,
  normalizeEmail, recoveryDigest, tokenDigest, validRecovery,
} from './src/server/accountEmail.ts';
import { emailConfigured, sendSchoolEmail } from './mail.ts';
import { createEmptyERPState } from './src/data/emptyState.ts';
import { formatPKR, getPakistanDate } from './src/utils/localization.ts';
import {
  AdminAccessModule,
  AdminModuleAccess,
  ERPDatabaseState,
  User,
  Role,
  calculateChallanSummary,
  calculateGrade,
  calculateAttendanceStats,
  AttendanceStatus,
} from './src/types/erp.ts';
import {
  canAccessAdminModule,
  isFullAccessAdmin,
  normalizeAdminModuleAccess,
} from './src/utils/adminPermissions.ts';
import {
  createCredential,
  verifyLoginPassword,
  passwordMeetsRequirements,
} from './src/server/credentials.ts';
import type { CredentialRecord } from './src/server/credentials.ts';
import { closeDatabasePool, getDatabasePool } from './src/server/database.ts';
import {
  insertSection,
  CalendarConflict,
  RecordConflict,
  loadPostgresStorage,
  readPortal,
  persistPostgresStorage,
  type PersistedStorage,
} from './src/server/repository.ts';


const DEMO_MODE = process.argv.includes('--demo');
const PORT = DEMO_MODE ? 3002 : Number(process.env.PORT || 3001);
const HOST = DEMO_MODE ? '127.0.0.1' : '0.0.0.0';
const DATA_DIR = path.resolve(process.env.SCHOOL_DATA_DIR || 'data');
const DB_FILE = path.join(DATA_DIR, 'northstar_erp_db.json');
const CONFIGURED_ADMIN_USER_ID = (process.env.ADMIN_USER_ID || '').trim();
const CONFIGURED_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

interface SessionRecord {
  token: string;
  userId: string;
  role: Role;
  expiresAt: number;
}

const activeSessions = new Map<string, SessionRecord>();
let demoStorage: PersistedStorage;
const requestStorage = new AsyncLocalStorage<PersistedStorage>();
function currentStorage(): PersistedStorage {
  if (DEMO_MODE) return demoStorage;
  const storage = requestStorage.getStore();
  if (!storage) throw new Error('Missing request snapshot.');
  return storage;
}
let waitingWrites = 0;
let apiRequestTail: Promise<void> = Promise.resolve();

const SIGNUP_LINK_TTL = 30 * 60 * 1000;
const mailLimits = new Map<string, { count: number; expiresAt: number }>();

function canRequestMail(ip: string, email: string, action: string): boolean {
  const now = Date.now();
  for (const [key, limit] of mailLimits) {
    if (limit.expiresAt <= now) mailLimits.delete(key);
  }
  const rules = [
    ...(action === 'signup' ? [{ key: 'signup-ip:' + ip, max: 8, ttl: 15 * 60 * 1000 }] : []),
    { key: `ip:${ip}`, max: 30, ttl: 15 * 60 * 1000 },
    { key: `${action}:${email}`, max: 1, ttl: 60 * 1000 },
  ];
  if (rules.some(({ key, max }) => (mailLimits.get(key)?.count ?? 0) >= max)) return false;
  for (const { key, ttl } of rules) {
    const limit = mailLimits.get(key) ?? { count: 0, expiresAt: now + ttl };
    limit.count++;
    mailLimits.set(key, limit);
  }
  return true;
}

function isPostgresError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return typeof error.code === 'string' && error.code.length > 0;
}

function mutationErrorSummary(error: unknown): string {
  if (!(error instanceof Error)) return 'Mutation error: non-Error exception';

  const name = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(error.name)
    ? error.name
    : 'Error';
  const code = 'code' in error
    ? error.code
    : undefined;
  const safeCode = typeof code === 'string' && /^[A-Z0-9]{1,10}$/.test(code)
    ? ` code=${code}`
    : '';
  return `Mutation error: name=${name}${safeCode}; details suppressed`;
}

function portalPage(): URL | null {
  try {
    const url = new URL(DEMO_MODE ? `http://localhost:${PORT}` : process.env.APP_URL || '');
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return null;
    return new URL('/portal', url.origin);
  } catch {
    return null;
  }
}

async function createSession(record: SessionRecord, verifiedHash: string): Promise<void> {
  if (DEMO_MODE) {
    activeSessions.set(record.token, record);
    return;
  }
  // Serialize with account resets so an old password cannot create a new session after a reset.
  const result = await getDatabasePool().query(
    `WITH verified AS (
       SELECT u.id FROM public.users u JOIN public.user_credentials c ON c.user_id = u.id
       WHERE u.id = $2 AND u.role = $3 AND u.status = 'Active' AND c.password_hash = $5
       FOR UPDATE OF u, c
     ) INSERT INTO public.sessions (token_hash,user_id,role,expires_at)
       SELECT $1,id,$3,$4::timestamptz FROM verified RETURNING user_id`,
    [tokenDigest(record.token), record.userId, record.role, new Date(record.expiresAt).toISOString(), verifiedHash]
  );
  if (!result.rows.length) throw new Error('Account changed during sign-in.');
}

async function findSession(token: string): Promise<SessionRecord | undefined> {
  if (DEMO_MODE) return activeSessions.get(token);
  const result = await getDatabasePool().query(
    'select user_id, role, expires_at from sessions where token_hash = $1',
    [tokenDigest(token)]
  );
  const row = result.rows[0];
  if (!row) return undefined;
  return {
    token,
    userId: String(row.user_id),
    role: row.role as Role,
    expiresAt: new Date(row.expires_at as string | Date).getTime(),
  };
}

async function deleteSession(token: string): Promise<void> {
  if (DEMO_MODE) {
    activeSessions.delete(token);
    return;
  }
  await getDatabasePool().query('delete from sessions where token_hash = $1', [tokenDigest(token)]);
}

async function revokeSessionsForUser(userId: string, keepToken?: string): Promise<void> {
  if (DEMO_MODE) {
    for (const [token, session] of activeSessions) {
      if (session.userId === userId && token !== keepToken) activeSessions.delete(token);
    }
    return;
  }
  await getDatabasePool().query('delete from sessions where user_id = $1', [userId]);
}

function hasUserManagementPermission(user: User): boolean {
  return canAccessAdminModule(user, 'users', 'manage');
}

interface AdminMutationRequirement {
  module: AdminAccessModule;
  level: 'view' | 'manage';
}

function getAdminMutationRequirements(
  action: unknown,
  payload: Record<string, unknown> | undefined
): AdminMutationRequirement[] | null {
  switch (action) {
    case 'REQUEST_ACCOUNT_EMAIL':
    case 'CREATE_USER':
      if (payload?.role === 'Student') {
        return [
          { module: 'users', level: 'manage' },
          { module: 'student-profiles', level: 'manage' },
        ];
      }
      if (payload?.role === 'Teacher') {
        return [
          { module: 'users', level: 'manage' },
          { module: 'teachers', level: 'manage' },
        ];
      }
      return null;
    case 'UPDATE_USER_STATUS':
      return [];
    case 'ADMIN_RESET_USER_PASSWORD':
      return [{ module: 'users', level: 'manage' }];
    case 'UPDATE_STUDENT_PROFILE':
      return [{ module: 'student-profiles', level: 'manage' }];
    case 'UPDATE_TEACHER_PROFILE':
      return [{ module: 'teachers', level: 'manage' }];
    case 'TRANSFER_STUDENT':
      return [
        { module: 'student-profiles', level: 'manage' },
        { module: 'academics', level: 'manage' },
      ];
    case 'CREATE_CLASS':
    case 'CREATE_SECTION':
    case 'CREATE_SUBJECT':
    case 'UPDATE_TIMETABLE':
    case 'ASSIGN_TEACHER':
      return [{ module: 'academics', level: 'manage' }];
    case 'SAVE_ATTENDANCE_BATCH':
      return [{ module: 'attendance', level: 'manage' }];
    case 'CREATE_ASSESSMENT':
    case 'ADD_STUDENT_EVALUATION':
      return [{ module: 'exams', level: 'manage' }];
    case 'CREATE_ANNOUNCEMENT':
      return [{ module: 'announcements', level: 'manage' }];
    case 'MARK_ANNOUNCEMENT_READ':
      return [{ module: 'announcements', level: 'view' }];
    case 'MARK_NOTIFICATIONS_READ':
      return [{ module: 'notifications', level: 'view' }];
    case 'UPDATE_CALENDAR':
    case 'UPDATE_SCHOOL_SETTINGS':
      return [{ module: 'school-settings', level: 'manage' }];
    default:
      return null;
  }
}

function getAdminDashboardSummary(erp: ERPDatabaseState): NonNullable<ERPDatabaseState['adminDashboardSummary']> {
  const today = getPakistanDate();
  const attendanceToday = erp.attendanceRecords.filter((record) => record.date === today);
  const attendanceStats = calculateAttendanceStats(
    attendanceToday,
    erp.schoolSettings.approvedLeaveCountsAsPresent
  );
  return {
    totalStudents: erp.studentProfiles.length,
    totalTeachers: erp.teacherProfiles.length,
    totalClasses: erp.classes.length,
    totalSections: erp.sections.length,
    attendanceToday: {
      percentage: attendanceStats.percentage,
      present: attendanceStats.present,
      absent: attendanceStats.absent,
      total: attendanceToday.length,
    },
  };
}

function loadDatabase(): PersistedStorage {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStorage;
      if (!parsed || !parsed.erp || !parsed.credentials) {
        throw new Error('Persisted database is missing required data.');
      }
      return parsed;
    } catch (e) {
      console.error('Failed to load persisted database. File left unchanged.');
      throw e;
    }
  }

  const initialStorage: PersistedStorage = {
    erp: createEmptyERPState(),
    credentials: {},
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(initialStorage, null, 2), 'utf-8');
  return initialStorage;
}

async function persistDatabase(storage: PersistedStorage): Promise<void> {
  if (DEMO_MODE) return;
  const startedAt = Date.now();
  const changedRows = await persistPostgresStorage(getDatabasePool(), storage, currentStorage().erp);
  console.log('DB SAVE ' + (Date.now() - startedAt) + 'ms rows=' + changedRows);
}

async function saveDatabase(userId?: string, keepToken?: string): Promise<void> {
  if (!userId) return persistDatabase(currentStorage());
  if (DEMO_MODE) return revokeSessionsForUser(userId, keepToken);
  await persistPostgresStorage(getDatabasePool(), currentStorage(), currentStorage().erp, {
    userId, keepTokenHash: keepToken ? tokenDigest(keepToken) : undefined,
  });
}

function addAuditLog(actor: User, action: string, moduleName: string, targetRef: string, details: string) {
  currentStorage().erp.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    module: moduleName,
    targetRef,
    details,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Enforces strict server-side record-level filtering so restricted records
 * are never leaked across roles via API responses.
 */
function getScopedStateForUser(user: User, erp = currentStorage().erp): ERPDatabaseState {
  const timetables = visibleTimetables(erp,user);
  const redactUserContact = (directoryUser: User): User => ({
    ...directoryUser,
    email: '',
    username: '',
    phone: '',
    lastLoginAt: null,
    permissions: undefined,
    moduleAccess: undefined,
  });

  // Synchronize challan statuses dynamically from transactions
  const financials = indexChallans(erp);
  const syncedChallans = erp.feeChallans.map((c) => {
    const summary = financials.get(c.id)!;
    return { ...c, status: summary.computedStatus };
  });

  if (user.role === 'Admin' && isFullAccessAdmin(user)) {
    return {
      ...erp,
      timetables,
      feeChallans: syncedChallans,
      adminDashboardSummary: getAdminDashboardSummary(erp),
    };
  }

  if (user.role === 'Admin') {
    const canView = (module: AdminAccessModule) => canAccessAdminModule(user, module);
    const canManageUsers = canView('users');
    const canViewStudents = canView('student-profiles');
    const canViewTeachers = canView('teachers');
    const canViewAcademics = canView('academics');
    const canViewAttendance = canView('attendance');
    const canViewExams = canView('exams');
    const canViewAnnouncements = canView('announcements');
    const canViewNotifications = canView('notifications');
    const canViewOverview = canView('overview');

    const studentProfiles = canViewStudents
      ? erp.studentProfiles
      : canManageUsers || canViewAttendance || canViewExams
        ? erp.studentProfiles.map((profile) => ({
            ...profile,
            dateOfBirth: '',
            gender: 'Other' as const,
            bloodGroup: '',
            address: '',
            guardianName: '',
            guardianRelation: '',
            guardianPhone: '',
            guardianEmail: '',
            guardianOccupation: '',
            medicalNotes: '',
          }))
        : [];
    const studentIds = new Set(studentProfiles.map((profile) => profile.userId));
    const teacherIds = new Set(erp.teacherProfiles.map((profile) => profile.userId));
    const assignedTeacherIds = new Set([
      ...erp.teacherAssignments.map((assignment) => assignment.teacherId),
      ...erp.sections.map((section) => section.classTeacherId).filter(Boolean),
    ]);
    const visibleUsers = new Map<string, User>();
    visibleUsers.set(user.id, user);
    if (canManageUsers) {
      erp.users
        .filter((directoryUser) => directoryUser.role !== 'Admin')
        .forEach((directoryUser) => visibleUsers.set(directoryUser.id, directoryUser));
    }
    if (canViewStudents || canViewAttendance || canViewExams || canManageUsers) {
      erp.users
        .filter((directoryUser) => studentIds.has(directoryUser.id))
        .forEach((directoryUser) => visibleUsers.set(directoryUser.id, directoryUser));
    }
    if (canViewTeachers || canViewAcademics) {
      erp.users
        .filter((directoryUser) =>
          directoryUser.role === 'Teacher' &&
          (canViewTeachers || assignedTeacherIds.has(directoryUser.id))
        )
        .forEach((directoryUser) => visibleUsers.set(directoryUser.id, directoryUser));
    }
    const allowedUsers = Array.from(visibleUsers.values()).map((directoryUser) => {
      if (directoryUser.id === user.id) return directoryUser;
      if (canManageUsers || (canViewStudents && directoryUser.role === 'Student') ||
        (canViewTeachers && directoryUser.role === 'Teacher')) {
        return { ...directoryUser, permissions: undefined, moduleAccess: undefined };
      }
      return redactUserContact(directoryUser);
    });
    const canViewClasses = canViewAcademics || canViewAttendance || canViewExams ||
      canViewStudents || canManageUsers || canViewAnnouncements;
    const safeSchoolSettings = canView('school-settings')
      ? erp.schoolSettings
      : {
          ...erp.schoolSettings,
          bankName: '',
          bankAccountTitle: '',
          bankAccountNo: '',
        };
    const adminState: ERPDatabaseState = {
      ...erp,
      timetables,
      schoolSettings: safeSchoolSettings,
      academicYears: canViewAcademics || canViewExams || canView('school-settings') ? erp.academicYears : [],
      academicTerms: canViewAcademics || canViewExams || canView('school-settings') ? erp.academicTerms : [],
      users: allowedUsers,
      studentProfiles,
      teacherProfiles: canViewTeachers || canViewAcademics ? erp.teacherProfiles : [],
      classes: canViewClasses ? erp.classes : [],
      sections: canViewClasses ? erp.sections : [],
      subjects: canViewAcademics || canViewExams ? erp.subjects : [],
      teacherAssignments: canViewAcademics ? erp.teacherAssignments : [],
      enrollmentHistory: canViewStudents
        ? erp.enrollmentHistory.filter((record) => studentIds.has(record.studentId))
        : [],
      attendanceRecords: canViewAttendance ? erp.attendanceRecords : [],
      attendanceAmendments: canViewAttendance ? erp.attendanceAmendments : [],
      assessments: canViewExams ? erp.assessments : [],
      studentMarks: canViewExams ? erp.studentMarks : [],
      studentEvaluations: canViewExams ? erp.studentEvaluations : [],
      feeStructures: [],
      feeChallans: [],
      payments: [],
      cashHandovers: [],
      fines: [],
      feedbackSubmissions: [],
      announcements: canViewAnnouncements ? erp.announcements : [],
      notifications: canViewNotifications
        ? erp.notifications.filter((notification) => notification.userId === user.id)
        : [],
      auditLogs: canView('security')
        ? erp.auditLogs.filter((entry) => entry.actorId === user.id)
        : [],
      adminDashboardSummary: canViewOverview ? getAdminDashboardSummary(erp) : undefined,
    };
    return adminState;
  }

  const publicSettings = { ...erp.schoolSettings, bankName: '', bankAccountTitle: '', bankAccountNo: '' };
  if (user.role === 'Teacher') {
    const myAssignments = erp.teacherAssignments.filter((ta) => ta.teacherId === user.id);
    const assignedSectionIds = new Set(myAssignments.map((ta) => ta.sectionId));
    // Also include sections where this teacher is the Class Teacher
    erp.sections.forEach((sec) => {
      if (sec.classTeacherId === user.id) assignedSectionIds.add(sec.id);
    });
    const assignedClassIds = new Set([
      ...myAssignments.map((ta) => ta.classId),
      ...erp.sections.filter((s) => assignedSectionIds.has(s.id)).map((s) => s.classId),
    ]);

    const allowedStudentProfiles = erp.studentProfiles.filter((sp) => assignedSectionIds.has(sp.sectionId));
    const allowedStudentIds = new Set(allowedStudentProfiles.map((sp) => sp.userId));

    const allowedUsers = erp.users
      .filter((directoryUser) => directoryUser.id === user.id || allowedStudentIds.has(directoryUser.id))
      .map((directoryUser) => directoryUser.id === user.id ? directoryUser : redactUserContact(directoryUser));

    const classSections = new Set(erp.sections.filter(s => s.classTeacherId === user.id).map(s => s.id));
    const classStudents = new Set(allowedStudentProfiles.filter(p => classSections.has(p.sectionId)).map(p => p.userId));
    const assessments = erp.assessments.filter(a => assignedSectionIds.has(a.sectionId));
    const assessmentIds = new Set(assessments.map(a => a.id));
    const allowedFeedback = erp.feedbackSubmissions.filter(
      (fb) =>
        fb.submittedBy === user.id ||
        (fb.confidentiality === 'Admin & Class Teacher' && classStudents.has(fb.submittedBy))
    );

    const allowedAnnouncements = portalAnnouncements(erp.announcements, user, getPakistanDate(),
      (classId, sectionId) => erp.sections.some(section => section.classId === classId &&
        assignedSectionIds.has(section.id) && (!sectionId || section.id === sectionId)));

    return {
      timetables,
      schoolSettings: erp.schoolSettings.teacherCanViewFeeStatus || erp.schoolSettings.teacherFeeCollectionEnabled
        ? erp.schoolSettings : publicSettings,
      academicYears: erp.academicYears,
      academicTerms: erp.academicTerms,
      users: allowedUsers,
      studentProfiles: allowedStudentProfiles.map(profile => ({
        ...profile, medicalNotes: undefined, guardianEmail: '', guardianOccupation: '',
        bloodGroup: '', dateOfBirth: '', address: '',
      })),
      teacherProfiles: erp.teacherProfiles.filter((tp) => tp.userId === user.id),
      classes: erp.classes.filter((schoolClass) => assignedClassIds.has(schoolClass.id)),
      sections: erp.sections.filter((section) => assignedSectionIds.has(section.id)),
      subjects: erp.subjects,
      teacherAssignments: myAssignments,
      enrollmentHistory: erp.enrollmentHistory.filter((eh) => allowedStudentIds.has(eh.studentId)),
      attendanceRecords: erp.attendanceRecords.filter((ar) => assignedSectionIds.has(ar.sectionId)),
      attendanceAmendments: erp.attendanceAmendments.filter((am) => allowedStudentIds.has(am.studentId)),
      assessments,
      studentMarks: erp.studentMarks.filter((mk) => allowedStudentIds.has(mk.studentId) && assessmentIds.has(mk.assessmentId)),
      studentEvaluations: erp.studentEvaluations.filter((ev) => allowedStudentIds.has(ev.studentId)),
      feeStructures: [],
      feeChallans:
        erp.schoolSettings.teacherCanViewFeeStatus || erp.schoolSettings.teacherFeeCollectionEnabled
        ? syncedChallans.filter((c) => allowedStudentIds.has(c.studentId))
        : [],
      payments:
        erp.schoolSettings.teacherCanViewFeeStatus || erp.schoolSettings.teacherFeeCollectionEnabled
        ? erp.payments.filter((p) => allowedStudentIds.has(p.studentId))
        : [],
      cashHandovers: erp.cashHandovers.filter((handover) => handover.teacherId === user.id),
      fines: erp.schoolSettings.teacherCanViewFeeStatus
        ? erp.fines.filter((f) => allowedStudentIds.has(f.studentId))
        : [],
      feedbackSubmissions: allowedFeedback,
      announcements: allowedAnnouncements,
      notifications: erp.notifications.filter((n) => n.userId === user.id),
      auditLogs: [],
    };
  }

  // Student Role — strictly own records & published academic results only
  const myProfile = erp.studentProfiles.find((sp) => sp.userId === user.id);
  const myClassId = myProfile?.classId || '';
  const mySectionId = myProfile?.sectionId || '';

  const publishedAssessments = erp.assessments.filter(
    (as) =>
      as.classId === myClassId &&
      as.sectionId === mySectionId &&
      (as.workflowStatus === 'Approved' || as.workflowStatus === 'Locked' || as.type === 'Assignment')
  );
  const approvedAssessmentIds = new Set(
    erp.assessments
      .filter((as) => as.workflowStatus === 'Approved' || as.workflowStatus === 'Locked')
      .map((as) => as.id)
  );
  const studentAssignments = erp.teacherAssignments.filter(
    (assignment) => assignment.classId === myClassId && assignment.sectionId === mySectionId
  );
  const studentTeacherIds = new Set(studentAssignments.map((assignment) => assignment.teacherId));
  const studentTeachers = erp.users
    .filter((directoryUser) => studentTeacherIds.has(directoryUser.id))
    .map(redactUserContact);

  return {
    timetables,
    schoolSettings: myProfile ? erp.schoolSettings : publicSettings,
    academicYears: erp.academicYears,
    academicTerms: erp.academicTerms,
    users: [user, ...studentTeachers],
    studentProfiles: myProfile ? [myProfile] : [],
    teacherProfiles: [],
    classes: erp.classes.filter((c) => c.id === myClassId),
    sections: erp.sections.filter((s) => s.id === mySectionId),
    subjects: erp.subjects.filter((subject) =>
      studentAssignments.some((assignment) => assignment.subjectId === subject.id)
    ),
    teacherAssignments: studentAssignments,
    enrollmentHistory: erp.enrollmentHistory.filter((eh) => eh.studentId === user.id),
    attendanceRecords: erp.attendanceRecords.filter((ar) => ar.studentId === user.id && ar.sessionState !== 'Draft'),
    attendanceAmendments: erp.attendanceAmendments.filter((am) => am.studentId === user.id),
    assessments: publishedAssessments,
    // Never expose draft or unapproved marks to students
    studentMarks: erp.studentMarks
      .filter((mk) => mk.studentId === user.id && approvedAssessmentIds.has(mk.assessmentId))
      .map((mk) => ({
        ...mk,
        teacherRemarks: mk.remarksVisibleToStudent ? mk.teacherRemarks : '',
      })),
    studentEvaluations: erp.studentEvaluations.filter(
      (ev) => ev.studentId === user.id && ev.isVisibleToStudent
    ),
    feeStructures: erp.feeStructures.filter((fs) => fs.classId === myClassId),
    feeChallans: syncedChallans.filter((c) => c.studentId === user.id && c.status !== 'Draft'),
    payments: erp.payments.filter((p) => p.studentId === user.id),
    cashHandovers: [],
    fines: erp.fines.filter((f) => f.studentId === user.id),
    feedbackSubmissions: erp.feedbackSubmissions.filter((fb) => fb.submittedBy === user.id),
    announcements: myProfile ? portalAnnouncements(erp.announcements, user, getPakistanDate(),
      (classId, sectionId) => classId === myClassId && (!sectionId || sectionId === mySectionId)) : [],
    notifications: erp.notifications.filter((n) => n.userId === user.id),
    auditLogs: [],
  };
}

interface AuthedRequest extends Request {
  currentUser?: User;
  sessionToken?: string;
}

function unavailable(res: Response) {
  res.set('Retry-After', '10');
  return res.status(503).json({ error: 'The school database is temporarily unavailable. Try again shortly.' });
}

async function checkSession(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return res.status(401).json({ error: 'Authentication required. Please sign in.', code: 'SESSION_EXPIRED' });
  try {
    const session = await findSession(token);
    if (!session || !(session.expiresAt > Date.now())) {
      if (session) await deleteSession(token);
      return res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_EXPIRED' });
    }
    res.locals.session = session;
    req.sessionToken = token;
    next();
  } catch {
    console.error('Session lookup unavailable.');
    return unavailable(res);
  }
}

function sameRevision(expected: unknown, current: string) {
  return typeof expected === 'string' && Date.parse(expected) === Date.parse(current);
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const session: SessionRecord = res.locals.session;
  const user = currentStorage().erp.users.find(u => u.id === session.userId);
  if (!user || user.status !== 'Active' || user.role !== session.role) {
    return res.status(401).json({ error: 'Account unavailable.', code: 'SESSION_EXPIRED' });
  }
  req.currentUser = user;
  next();
}

async function startServer() {
  if (DEMO_MODE) {
    demoStorage = loadDatabase();
    currentStorage().erp.cashHandovers ||= [];
    currentStorage().erp.schoolSettings.teacherFeeCollectionEnabled ??= false;
  }

  const app = express();
  installHeaders(app, process.env.NODE_ENV === 'production');
  let draining = false;
  app.get('/health/live', (_req, res) => res.set('Cache-Control', 'no-store').json({ status: 'alive' }));
  app.get('/health/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (draining) return unavailable(res);
      if (!DEMO_MODE) {
        const result = await getDatabasePool().query(
          'SELECT 1 FROM public.schools WHERE (SELECT count(*) FROM public.schools) = 1 AND NOT EXISTS (SELECT 1 FROM public.sessions WHERE false)'
        );
        if (!result.rows.length) return unavailable(res);
      }
      return res.json({ status: 'ready' });
    } catch {
      return unavailable(res);
    }
  });
  const httpServer = http.createServer(app);
  if (DEMO_MODE) {
    app.use((req, res, next) => {
      if (req.hostname !== '127.0.0.1' && req.hostname !== 'localhost') {
        return res.status(403).json({ error: 'Open the demo from localhost.' });
      }
      next();
    });
  }
  const live = new LiveSync(!DEMO_MODE && process.env.SCHOOL_SHARED_SYNC === '1' ? getDatabasePool : undefined);
  app.get('/api/live', checkSession, (req: AuthedRequest, res) => {
    if (draining || req.method !== 'GET') return unavailable(res);
    live.subscribe(res, tokenDigest(req.sessionToken!), res.locals.session.userId, res.locals.session.expiresAt);
  });

  app.use('/api', express.json({ limit: '5mb' }), guardBody, (req, res, next) => {
    const start = Date.now();
    res.once('finish', () => {
      const elapsed = Date.now() - start;
      if (res.statusCode >= 500 || elapsed >= 1000) {
        console.warn(JSON.stringify({ event: 'school_api', method: req.method, status: res.statusCode, elapsed }));
      }
    });
    next();
  });
  const requests = new StudentApproval(DEMO_MODE ? demoStorage : undefined, getDatabasePool);
  const signupBudget = new RequestBudget();
  // Expiry is enforced in the transaction even if the housekeeping job has not run.
  const cleanupRequests = DEMO_MODE ? undefined : setInterval(async () => {
    try {
      await getDatabasePool().query('DELETE FROM public.student_signup_requests WHERE expires_at <= now()');
    } catch { console.error('Could not clear expired student requests.'); }
  }, 3600000).unref();
  const reviewFailure = (res: Response, error: unknown) => {
    if (error instanceof ReviewError) return res.status(error.status).json({ error: error.message });
    console.error('Student request failed. Check the student approval migration and database connection.');
    return res.status(503).json({ error: 'Student requests are temporarily unavailable. Contact the school office.' });
  };

  app.post('/api/auth/signup/complete', async (req, res) => {
    if (!signupBudget.allow('verify:' + req.ip, 15)) return res.status(429).json({error: 'Please retry in a minute.'});
    try {
      await requests.submit(req.body);
      return res.status(202).json({ pending: true });
    } catch (error) { return reviewFailure(res, error); }
  });

  app.all('/api/student-requests', checkSession, async (req: AuthedRequest, res) => {
    const session: SessionRecord = res.locals.session;
    if (session.role !== 'Admin') return res.status(403).json({error: 'Administrator access required.'});
    const actor = { id: session.userId, sessionHash: tokenDigest(req.sessionToken!) };
    try {
      if (req.method === 'GET') return res.json({ requests: await requests.list(actor) });
      if (req.method !== 'POST') return res.sendStatus(405);
      if (!signupBudget.allow('review:' + actor.id, 60)) return res.status(429).json({error: 'Please retry in a minute.'});
      const { id, decision } = req.body;
      const email = await requests.decide(actor, id, decision);
      live.changed();
      res.json({ ok: true });
      if (!DEMO_MODE) {
        const message = decision === 'approve'
          ? 'Your student account is approved. You can now sign in with your chosen username and password. Class placement is a separate step.'
          : 'The school did not approve your student account request. Contact the school office for help.';
        void sendSchoolEmail(email, 'Hussain High School student access request', message)
          .catch(() => console.error('Could not send the student review notification.'));
      }
    } catch (error) { return reviewFailure(res, error); }
  });

  // Public mail requests use only the matching address. Do not hold the school
  // request queue (or load the entire ERP) while the mail provider responds.
  app.post(['/api/auth/signup', '/api/auth/forgot-password'], async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
    const signup = req.path === '/api/auth/signup';
    const page = portalPage();
    if ((!page && signup) || (!DEMO_MODE && !emailConfigured)) {
      return res.status(503).json({ error: 'School email is unavailable. Please contact the school office.' });
    }
    if (!canRequestMail(req.ip ?? 'unknown', email, signup ? 'signup' : 'reset')) {
      return res.status(429).json({ error: 'Too many requests. Wait a minute before trying again.' });
    }
    res.set('Cache-Control', 'no-store');
    const accepted = () => res.status(202).json({ ok: true });
    try {
      if (signup) {
        const token = crypto.randomBytes(32).toString('hex');
        const digest = studentDigest(token);
        page!.hash = new URLSearchParams({ verify: token }).toString();
        if (DEMO_MODE) {
          if (requests.blocked(email) || currentStorage().erp.users.some(u => u.email.toLowerCase() === email)) return accepted();
          currentStorage().signupLinks = clearLinks(currentStorage().signupLinks ?? {});
          currentStorage().signupLinks![digest] = { email, expiresAt: Date.now() + SIGNUP_LINK_TTL };
          return res.status(202).json({ ok: true, demoLink: page!.href });
        }
        const result = await getDatabasePool().query(
          `WITH expired AS (DELETE FROM public.signup_verifications WHERE expires_at <= NOW())
           INSERT INTO public.signup_verifications (token_hash, email, expires_at)
           SELECT $1, $2, NOW() + INTERVAL '30 minutes'
           WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE LOWER(email) = $2)
             AND NOT EXISTS (SELECT FROM public.student_signup_requests WHERE email=$2 AND expires_at>now())
           RETURNING token_hash`, [digest, email]);
        accepted();
        if (result.rows.length) {
          await sendSchoolEmail(email, 'Verify your Hussain High School portal email',
            `Open this link within 30 minutes to verify your email and request student access. Your school must approve the request before you can sign in.\n\n${page!.href}\n\nIf you did not request an account, ignore this email.`);
        }
        return;
      }

      const code = crypto.randomBytes(16).toString('hex');
      if (DEMO_MODE) {
        const user = currentStorage().erp.users.find(u => u.email.toLowerCase() === email && u.status === 'Active');
        const cred = user && currentStorage().credentials[user.id];
        if (!user || !cred) return accepted();
        cred.resetToken = recoveryDigest(user.id, email, code);
        cred.resetExpiresAt = Date.now() + 15 * 60_000;
        return res.status(202).json({ ok: true, demoResetToken: code });
      }
      const pool = getDatabasePool();
      const account = await pool.query(
        "SELECT id FROM public.users WHERE LOWER(email) = $1 AND status = 'Active'", [email]);
      const id = String(account.rows[0]?.id ?? '');
      const result = await pool.query(
        `UPDATE public.user_credentials c SET reset_token_hash = $1, reset_expires_at = NOW() + INTERVAL '15 minutes'
         FROM public.users u WHERE c.user_id = u.id AND u.id = $2 AND LOWER(u.email) = $3 AND u.status = 'Active'
         RETURNING c.user_id`, [recoveryDigest(id, email, code), id, email]);
      accepted();
      if (result.rows.length) {
        if (page) page.hash = new URLSearchParams({ reset: code }).toString();
        const link = page ? `Open the password reset page and enter your registered email.\n\n${page.href}\n\n` : '';
        await sendSchoolEmail(email, 'Reset your Hussain High School password',
          `${link}Your recovery code is valid for 15 minutes.\n\n${code}\n\nUse only the latest code. Never share it with anyone. If you did not request this, ignore this email.`);
      }
    } catch {
      console.error('School email request failed. Check the database and mail provider settings.');
      if (!res.headersSent) res.status(503).json({ error: 'School email is temporarily unavailable. Please try later.' });
    }
  });

  app.get('/api/auth/options', (_req, res) => res.json({ demo: DEMO_MODE }));

  app.post('/api/auth/login', async (req, res) => {
    const { identifier, password, rememberMe, requestedRole } = req.body || {};
    if (typeof identifier !== 'string' || !identifier.trim() || identifier.length > 320 ||
        typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email/Username and password are required.' });
    }
    if (requestedRole !== undefined && !['Admin', 'Teacher', 'Student'].includes(requestedRole)) {
      return res.status(400).json({ error: 'Select a valid portal module.' });
    }
    const id = identifier.trim().toLowerCase();
    const normalized = id.replace(/@(student\.)?aurevia\.edu$/, '@$1northstar.edu');
    const invalid = () => res.status(401).json({ error: 'Invalid credentials or unavailable account.' });
    try {
      const demoUser = DEMO_MODE && demoStorage.erp.users.find(u =>
        [id, normalized].includes(u.email.toLowerCase()) || u.username.toLowerCase() === id);
      const demoCredential = demoUser && demoStorage.credentials[demoUser.id];
      const account = DEMO_MODE
        ? (demoUser && demoCredential ? { id: demoUser.id, role: demoUser.role,
            hash: demoCredential.passwordHash, salt: demoCredential.salt } : undefined)
        : await lookupLogin(getDatabasePool(), id, normalized,
          id === CONFIGURED_ADMIN_EMAIL ? CONFIGURED_ADMIN_USER_ID : undefined);
      if (!(await verifyLoginPassword(password, account?.salt, account?.hash)) || !account) return invalid();
      if (requestedRole && account.role !== requestedRole) {
        return res.status(403).json({ error: 'Select the portal for your account.' });
      }
      const erp = DEMO_MODE ? demoStorage.erp : await readPortal(getDatabasePool(), account);
      const user = erp.users.find(u => u.id === account.id && u.role === account.role && u.status === 'Active');
      if (!user || (DEMO_MODE && demoStorage.credentials[user.id] !== demoCredential)) return invalid();
      const token = crypto.randomBytes(32).toString('hex');
      const ttl = (rememberMe === true ? 168 : 8) * 3600000;
      await createSession({ token, userId: user.id, role: user.role, expiresAt: Date.now() + ttl }, account.hash);
      user.lastLoginAt = new Date().toISOString();
      if (!DEMO_MODE) {
        try {
          await getDatabasePool().query('UPDATE public.users SET last_login_at = $1 WHERE id = $2', [user.lastLoginAt, user.id]);
        } catch {
          console.warn('Could not update last login time.');
        }
      }
      return sendPortal(req, res, { token, user, state: getScopedStateForUser(user, erp), demo: DEMO_MODE });
    } catch {
      console.error('Sign-in temporarily unavailable.');
      return unavailable(res);
    }
  });

  app.post('/api/auth/logout', checkSession, async (req: AuthedRequest, res) => {
    try {
      await deleteSession(req.sessionToken!);
      live.close(tokenDigest(req.sessionToken!));
      return res.json({ success: true });
    } catch {
      return unavailable(res);
    }
  });

  app.get('/api/auth/me', checkSession, async (_req, res) => {
    const session: SessionRecord = res.locals.session;
    try {
      const erp = DEMO_MODE ? demoStorage.erp :
        await readPortal(getDatabasePool(), { id: session.userId, role: session.role });
      const user = erp.users.find(u => u.id === session.userId && u.role === session.role && u.status === 'Active');
      if (!user) return res.status(401).json({ error: 'Account unavailable.', code: 'SESSION_EXPIRED' });
      return sendPortal(_req, res, { user, state: getScopedStateForUser(user, erp), demo: DEMO_MODE });
    } catch {
      return unavailable(res);
    }
  });

  // Only known write routes may enter the serialized mutation path.
  app.use('/api', (req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/$/, '');
    if (req.method === 'POST') {
      if (['/auth/change-password', '/mutate'].includes(path)) return checkSession(req, res, next);
      if (['/auth/confirm-invitation','/auth/reset-password'].includes(path)) {
        const { token, resetToken, email } = req.body;
        const valid = path === '/auth/confirm-invitation' ? typeof token === 'string' && /^(Student|Teacher|Admin)\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)
          : normalizeEmail(email) && typeof resetToken === 'string' && /^[a-f0-9]{32}$/.test(resetToken);
        if (!valid) return res.status(400).json({ error: 'Check the email address and use the latest link or code.' });
        return next();
      }
    }
    return res.status(404).json({ error: 'Unknown school API route.' });
  });

  app.use('/api', async (_req: AuthedRequest, res: Response, next: NextFunction) => {
    if (DEMO_MODE) {
      next();
      return;
    }

    if (waitingWrites >= 24) return unavailable(res);
    const queued = waitingWrites > 0;
    waitingWrites++;
    const queuedAt = Date.now();
    const previousRequest = apiRequestTail;
    let releaseRequest!: () => void;
    const thisRequest = new Promise<void>((resolve) => {
      releaseRequest = resolve;
    });
    apiRequestTail = previousRequest.then(() => thisRequest);
    await previousRequest;

    if (res.destroyed || Date.now() - queuedAt > 15000) {
      waitingWrites--;
      releaseRequest();
      if (!res.destroyed) unavailable(res);
      return;
    }
    const waited = Date.now() - queuedAt;
    const operation = _req.body?.action === 'CREATE_SECTION' ? 'CREATE_SECTION' : 'API';
    res.once('finish', () => {
      console.log(operation + ' queue=' + waited + 'ms total=' + (Date.now() - queuedAt) +
        'ms status=' + res.statusCode);
    });
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      waitingWrites--;
      releaseRequest();
    };
    res.locals.releaseSchoolQueue = release;
    res.once('finish', release);
    res.once('close', release);

    try {
      const loadStartedAt = Date.now();
      if (queued && _req.sessionToken) {
        const current = await findSession(_req.sessionToken);
        if (!current || !(current.expiresAt > Date.now())) {
          return res.status(401).json({ error: 'Session expired.', code: 'SESSION_EXPIRED' });
        }
      }
      const mutation = _req.path.toLowerCase().replace(/\/$/, '') === '/mutate';
      const { action, payload, compact } = _req.body;
      const actor = res.locals.session?.userId;
      const scope = mutation && compact === true ? writeScope(action, payload, actor) : undefined;
      res.locals.compact = !!scope;
      const guard = mutation ? {
        actor, action, key: String(action === 'SAVE_ASSESSMENT_MARKS' ? payload.assessmentId : payload.sectionId),
        date: validAttendanceDate(payload.date) ? payload.date : '2000-01-01',
      } : undefined;
      const storage = await loadPostgresStorage(getDatabasePool(), scope, guard);
      console.log(`DB LOAD for ${_req.method} ${_req.path}: ${Date.now() - loadStartedAt}ms`);
      if (!res.destroyed) requestStorage.run(storage, next);
    } catch (error) {
      console.error('PostgreSQL request load failed; database details were suppressed.');
      res.status(503).json({ error: 'The school database is temporarily unavailable.' });
      release();
    }
  });

  app.post('/api/auth/confirm-invitation', async (req: Request, res: Response) => {
    const signupLinks = confirmInvitation(currentStorage().signupLinks ?? {}, req.body?.token);
    if (!signupLinks) {
      return res.status(400).json({ error: 'This invitation is invalid, expired or already used. Ask the school for a new link.' });
    }
    try {
      await persistDatabase({ ...currentStorage(), signupLinks });
      currentStorage().signupLinks = signupLinks;
      return res.json({ ok: true });
    } catch {
      return res.status(503).json({ error: 'Could not confirm your email. Please try again.' });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const { resetToken, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length > 128 || !passwordMeetsRequirements(newPassword)) {
      return res.status(400).json({ error: 'Use 8–128 characters including uppercase, lowercase and a number.' });
    }
    const user = currentStorage().erp.users.find(u => u.email.toLowerCase() === email);
    const cred = user && currentStorage().credentials[user.id];
    if (!user || !validRecovery(user, email, resetToken, cred)) {
      return res.status(400).json({ error: 'Invalid or expired recovery code. Check your email address or request a new code.' });
    }
    try {
      currentStorage().credentials[user.id] = createCredential(user.id, newPassword);
      addAuditLog(user, 'Completed Password Reset', 'Security', user.email, 'Password reset by email. Sessions revoked.');
      if (DEMO_MODE) await revokeSessionsForUser(user.id);
      else await persistPostgresStorage(getDatabasePool(), currentStorage(), currentStorage().erp, { userId: user.id, email });
      live.revoke(user.id);
      live.changed();
      return res.json({ success: true, message: 'Password has been reset. You may now sign in.' });
    } catch {
      return res.status(503).json({ error: 'Could not save your password. Please try again or request a new code.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.currentUser!;
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length > 128 || !passwordMeetsRequirements(newPassword)) {
      return res.status(400).json({ error: 'New password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
    }
    const cred = currentStorage().credentials[user.id];
    if (!cred || typeof currentPassword !== 'string' || !(await verifyLoginPassword(currentPassword, cred.salt, cred.passwordHash).catch(() => false)) || cred !== currentStorage().credentials[user.id]) {
      return res.status(400).json({ error: 'Current password verification failed.' });
    }
    currentStorage().credentials[user.id] = createCredential(user.id, String(newPassword));
    addAuditLog(user, 'Changed Account Password', 'Security', user.email, 'Authenticated password update completed.');
    try {
      await saveDatabase(user.id, req.sessionToken);
      live.revoke(user.id, tokenDigest(req.sessionToken!));
      live.changed();
    } catch {
      return res.status(503).json({ error: 'The school database is temporarily unavailable.' });
    }
    return res.json({ success: true, message: 'Password updated securely.' });
  });

  // --- UNIFIED MUTATION ENDPOINT WITH STRICT RBAC & DATA INTEGRITY ---
  app.post('/api/mutate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const actor = req.currentUser!;
    let revokeUserId: string | undefined;
    const { action, payload } = req.body || {};
    const validationError = validateMutation(action, payload);
    if (validationError) return res.status(400).json({ error: validationError });
    const erp = currentStorage().erp;

    if (actor.role === 'Admin' && !isFullAccessAdmin(actor)) {
      const requirements = getAdminMutationRequirements(action, payload);
      if (
        !requirements ||
        requirements.some(
          ({ module, level }) => !canAccessAdminModule(actor, module, level)
        )
      ) {
        return res.status(403).json({
          error: 'Your administrator account does not have the required module access for this action.',
        });
      }
    }

    // A retry after a lost response carries the same random submission ID.
    // The audit primary key makes concurrent retries roll back atomically.
    const submission = req.body.submission;
    if (submission !== undefined && (typeof submission !== 'string' || !/^[a-f0-9]{32}$/.test(submission))) {
      return res.status(400).json({ error: 'Invalid submission identifier.' });
    }
    const auditId = submission && 'aud-' + crypto.createHash('sha256')
      .update(JSON.stringify([actor.id, action, submission])).digest('hex');
    if (auditId && erp.auditLogs.some(row => row.id === auditId)) {
      return res.status(409).json({ error: 'Already saved. Refresh to see the record.' });
    }
    const previousAudit = erp.auditLogs[0];
    const tagSubmission = () => {
      if (auditId && erp.auditLogs[0] && erp.auditLogs[0] !== previousAudit) erp.auditLogs[0].id = auditId;
    };
    const respond = () => {
      const state = getScopedStateForUser(actor);
      if (!res.locals.compact) return sendPortal(req, res, { success: true, state });
      // Always apply the usual role projection before choosing returned fields.
      const delta: SaveDelta = { auditLogs: state.auditLogs };
      if (financeActions.has(action)) {
        // The five collections form one balance snapshot. Never combine
        // freshly settled charges with the client's older payment list.
        const { feeStructures, feeChallans, payments, cashHandovers, fines } = state;
        delta.finance = { feeStructures, feeChallans, payments, cashHandovers, fines };
        delta.notifications = state.notifications;
      }
      switch (action) {
        case 'CREATE_SECTION':
        case 'CREATE_CLASS':
          delta.classes = action === 'CREATE_CLASS' ? state.classes.slice(-1) : [];
          delta.sections = action === 'CREATE_SECTION' || payload.sectionName ? state.sections.slice(-1) : [];
          break;
        case 'CREATE_SUBJECT':
          delta.subjects = state.subjects.slice(-1);
          break;
        case 'SAVE_ATTENDANCE_BATCH':
          delta.attendanceRecords = state.attendanceRecords;
          delta.attendanceAmendments = state.attendanceAmendments;
          break;
        case 'SAVE_ASSESSMENT_MARKS':
          delta.studentMarks = state.studentMarks;
          delta.assessments = state.assessments.filter(a => a.id === payload.assessmentId);
          break;
        case 'MARK_NOTIFICATIONS_READ':
          delta.notifications = state.notifications;
          break;
      }
      return sendPortal(req, res, { success: true, delta, fullAdmin: actor.role === 'Admin' && isFullAccessAdmin(actor) });
    };

    try {
      switch (action) {
        case 'REQUEST_ACCOUNT_EMAIL': {
          const role = payload?.role;
          if (!canInvite(actor, role)) {
            return res.status(403).json({ error: 'You do not have access to invite this account type.' });
          }
          const email = normalizeEmail(payload.email);
          if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
          if (erp.users.some(u => u.email.toLowerCase() === email)) {
            return res.status(409).json({ error: 'This email is already registered. Refresh the account list.' });
          }
          if (approvedFor(currentStorage().signupLinks ?? {}, actor.id, role, email)) {
            return res.json({ success: true, approved: true });
          }
          const page = portalPage();
          if (!page || (!DEMO_MODE && !emailConfigured)) {
            return res.status(503).json({ error: 'Configure the school email provider and APP_URL before inviting users.' });
          }
          if (!canRequestMail(req.ip ?? 'unknown', email, 'invite')) {
            return res.status(429).json({ error: 'Please wait before requesting another invitation.' });
          }
          const invitation = issueInvitation(actor.id, role, email);
          page.hash = new URLSearchParams({ invite: invitation.token }).toString();
          const signupLinks = clearLinks(currentStorage().signupLinks ?? {});
          signupLinks[invitation.key] = invitation.link;
          await persistDatabase({ ...currentStorage(), signupLinks });
          currentStorage().signupLinks = signupLinks;
          if (!DEMO_MODE) {
            // The transaction is complete. Never access currentStorage() after this
            // point, so a slow email provider cannot block other portal users.
            res.locals.releaseSchoolQueue();
            try {
              await sendSchoolEmail(email, 'Confirm your Hussain High School email',
                `The school requested a ${role} account for this address. Open this link within 30 minutes and confirm only if you expected this invitation.\n\n${page.href}\n\nNo password or code should be shared with school staff.`);
            } catch {
              return res.status(503).json({ error: 'The mail provider could not deliver the invitation. Please retry later.' });
            }
          }
          return res.json({ success: true, ...(DEMO_MODE && { demoLink: page.href }) });
        }

        // 1. ADMIN: CREATE OR UPDATE USER (STUDENT / TEACHER / ADMIN)
        case 'CREATE_USER': {
          if (!hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'The Manage Users permission is required to create user accounts.' });
          }
          const {
            role,
            fullName,
            email,
            username,
            phone,
            password,
            studentDetails,
            teacherDetails,
            moduleAccess,
            fullAccess,
          } = payload;

          if (!fullName || !email || !role) {
            return res.status(400).json({ error: 'Full name, email, and role are required.' });
          }
          if (!['Student', 'Teacher', 'Admin'].includes(role)) {
            return res.status(400).json({ error: 'Select a supported account role.' });
          }
          if (role === 'Admin' && !isFullAccessAdmin(actor)) {
            return res.status(403).json({ error: 'Only a full-access administrator can create administrator accounts.' });
          }
          let normalizedModuleAccess: AdminModuleAccess | null = null;
          if (role === 'Admin' && fullAccess !== true) {
            normalizedModuleAccess = normalizeAdminModuleAccess(moduleAccess);
            if (
              !normalizedModuleAccess ||
              Object.keys(normalizedModuleAccess).length === 0
            ) {
              return res.status(400).json({
                error: 'Select at least one valid module permission for the administrator account.',
              });
            }
          }
          const emailLower = normalizeEmail(email);
          const usernameLower = String(username || '').trim().toLowerCase();
          if (!emailLower) {
            return res.status(400).json({ error: 'Enter a valid email address.' });
          }
          const existing = erp.users.find((user) => user.email.toLowerCase() === emailLower);
          const enrolled = existing && erp.studentProfiles.some((profile) => profile.userId === existing.id);
          const verifiedStudent = role === 'Student' && existing?.role === 'Student' &&
            existing.emailVerifiedAt && !enrolled ? existing : undefined;
          if (existing && !verifiedStudent) {
            return res.status(400).json({ error: `Email "${email}" is already assigned to another user.` });
          }
          if (!verifiedStudent) {
            if (!approvedFor(currentStorage().signupLinks ?? {}, actor.id, role, emailLower)) {
              return res.status(409).json({ error: 'Send a verification link and wait for the recipient to confirm this email for the selected account type.' });
            }
            if (!passwordMeetsRequirements(String(password || ''))) {
              return res.status(400).json({ error: 'Initial password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
            }
            if (!/^[a-zA-Z0-9._-]{3,32}$/.test(usernameLower)) {
              return res.status(400).json({ error: 'Username must be 3–32 characters and contain only letters, numbers, dots, underscores, or hyphens.' });
            }
            if (erp.users.some((user) => user.username.toLowerCase() === usernameLower)) {
              return res.status(400).json({ error: `Username "${username}" is already in use.` });
            }
          }

          if (role === 'Student') {
            if (
              !studentDetails?.admissionNo ||
              !studentDetails?.classId ||
              !studentDetails?.sectionId ||
              !studentDetails?.dateOfBirth ||
              !['Male', 'Female', 'Other'].includes(studentDetails?.gender) ||
              !studentDetails?.guardianName ||
              !studentDetails?.guardianPhone
            ) {
              return res.status(400).json({
                error: 'Admission number, class, section, date of birth, gender, guardian name, and guardian phone are required for students.',
              });
            }
            if (typeof studentDetails.admissionNo !== 'string' || !studentDetails.admissionNo.trim() ||
                !(await requests.matchesEnrollment(verifiedStudent?.id, studentDetails.admissionNo))) {
              return res.status(409).json({error: 'Use the admission number and email approved together by the school.'});
            }
            const section = erp.sections.find((item) => item.id === studentDetails.sectionId);
            if (
              !erp.classes.some((item) => item.id === studentDetails.classId) ||
              !section ||
              section.classId !== studentDetails.classId
            ) {
              return res.status(400).json({ error: 'Select a valid section belonging to the chosen class.' });
            }
            if (
              erp.studentProfiles.some(
                (sp) => sp.admissionNo.toLowerCase() === String(studentDetails.admissionNo).trim().toLowerCase()
              )
            ) {
              return res.status(400).json({
                error: `Admission number "${studentDetails.admissionNo}" already exists.`,
              });
            }
          }

          if (role === 'Teacher') {
            if (!teacherDetails?.employeeId || !teacherDetails?.department) {
              return res.status(400).json({ error: 'Employee ID and department are required for teachers.' });
            }
            if (
              erp.teacherProfiles.some(
                (tp) => tp.employeeId.toLowerCase() === String(teacherDetails.employeeId).trim().toLowerCase()
              )
            ) {
              return res.status(400).json({
                error: `Employee ID "${teacherDetails.employeeId}" already exists.`,
              });
            }
          }

          const newUserId = verifiedStudent?.id ?? `usr-${role.toLowerCase().slice(0, 3)}-${Date.now()}`;
          const nowIso = new Date().toISOString();
          const newUser: User = {
            id: newUserId,
            fullName: String(fullName).trim(),
            email: String(email).trim(),
            username: String(username).trim(),
            role,
            status: 'Active',
            phone: String(phone || '').trim(),
            lastLoginAt: null,
            createdAt: nowIso,
            updatedAt: nowIso,
            ...(role === 'Admin'
              ? fullAccess === true
                ? { permissions: ['ALL_MODULES'] }
                : { permissions: [], moduleAccess: normalizedModuleAccess! }
              : {}),
          };

          if (verifiedStudent) {
            verifiedStudent.fullName = newUser.fullName;
            verifiedStudent.phone = newUser.phone;
            verifiedStudent.updatedAt = nowIso;
          } else {
            // Consume the proof in the same transaction as account creation.
            currentStorage().signupLinks = clearLinks(currentStorage().signupLinks ?? {}, emailLower);
            newUser.emailVerifiedAt = nowIso;
            erp.users.push(newUser);
            currentStorage().credentials[newUserId] = createCredential(newUserId, String(password));
          }

          if (role === 'Student' && studentDetails) {
            erp.studentProfiles.push({
              userId: newUserId,
              admissionNo: String(studentDetails.admissionNo).trim(),
              rollNo: String(studentDetails.rollNo || `${studentDetails.admissionNo.slice(-3)}`).trim(),
              dateOfBirth: String(studentDetails.dateOfBirth).trim(),
              gender: studentDetails.gender,
              bloodGroup: String(studentDetails.bloodGroup || '').trim(),
              classId: studentDetails.classId,
              sectionId: studentDetails.sectionId,
              admissionDate: studentDetails.admissionDate || nowIso.slice(0, 10),
              address: studentDetails.address || '',
              guardianName: String(studentDetails.guardianName).trim(),
              guardianRelation: String(studentDetails.guardianRelation || '').trim(),
              guardianPhone: String(studentDetails.guardianPhone).trim(),
              guardianEmail: studentDetails.guardianEmail || '',
              guardianOccupation: studentDetails.guardianOccupation || '',
              medicalNotes: studentDetails.medicalNotes || '',
            });

            erp.enrollmentHistory.unshift({
              id: `eh-${Date.now()}`,
              studentId: newUserId,
              academicYearId: erp.schoolSettings.currentAcademicYearId,
              fromClassId: null,
              fromSectionId: null,
              toClassId: studentDetails.classId,
              toSectionId: studentDetails.sectionId,
              actionType: 'Initial Admission',
              notes: `Admitted under Admission No. ${studentDetails.admissionNo}`,
              recordedBy: actor.id,
              recordedAt: nowIso,
            });
          }

          if (role === 'Teacher' && teacherDetails) {
            erp.teacherProfiles.push({
              userId: newUserId,
              employeeId: String(teacherDetails.employeeId).trim(),
              department: String(teacherDetails.department).trim(),
              qualification: String(teacherDetails.qualification || 'M.Ed.').trim(),
              specialization: String(teacherDetails.specialization || '').trim(),
              joiningDate: teacherDetails.joiningDate || nowIso.slice(0, 10),
              address: String(teacherDetails.address || '').trim(),
              emergencyContact: String(teacherDetails.emergencyContact || '').trim(),
            });
          }

          if (verifiedStudent) {
            addAuditLog(actor, 'Enrolled Student', 'Users & Accounts', newUserId, 'Linked enrollment to a verified student account.');
            break;
          }
          addAuditLog(actor, `Created ${role} Account`, 'Users & Accounts', `${newUser.fullName} (${newUser.email})`, `Provisioned active ${role} account.`);
          break;
        }

        // 2. ADMIN: UPDATE USER STATUS OR DETAILS
        case 'UPDATE_USER_STATUS': {
          const { userId, status } = payload;
          const target = erp.users.find((u) => u.id === userId);
          if (!target) return res.status(404).json({ error: 'User not found.' });
          const canManageTarget =
            hasUserManagementPermission(actor) ||
            (target.role === 'Student' && canAccessAdminModule(actor, 'student-profiles', 'manage')) ||
            (target.role === 'Teacher' && canAccessAdminModule(actor, 'teachers', 'manage'));
          if (!canManageTarget) {
            return res.status(403).json({ error: 'Manage access to this account’s module is required to modify its status.' });
          }
          if (!['Active', 'Inactive', 'Archived'].includes(status)) {
            return res.status(400).json({ error: 'Select a supported account status.' });
          }
          if (target.role === 'Admin' && !isFullAccessAdmin(actor)) {
            return res.status(403).json({ error: 'Only a full-access administrator can manage administrator accounts.' });
          }
          if (target.id === actor.id && status !== 'Active') {
            return res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
          }
          const prev = target.status;
          target.status = status;
          if (status !== 'Active') {
            revokeUserId = target.id;
            const credential = currentStorage().credentials[target.id];
            if (credential) {
              delete credential.resetToken;
              delete credential.resetExpiresAt;
            }
          }
          target.updatedAt = new Date().toISOString();
          addAuditLog(actor, 'Updated Account Status', 'Users & Accounts', target.fullName, `Changed account status from ${prev} to ${status}. Academic and financial records preserved.`);
          break;
        }

        case 'ADMIN_RESET_USER_PASSWORD': {
          if (!hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'The Manage Users permission is required to reset account passwords.' });
          }
          const { userId, newPassword } = payload;
          const target = erp.users.find((u) => u.id === userId);
          if (!target) return res.status(404).json({ error: 'User not found.' });
          if (target.id === actor.id) {
            return res.status(400).json({ error: 'Use Account Security to change your own password.' });
          }
          if (target.role === 'Admin' && !isFullAccessAdmin(actor)) {
            return res.status(403).json({ error: 'Only a full-access administrator can reset administrator passwords.' });
          }
          if (!passwordMeetsRequirements(String(newPassword || ''))) {
            return res.status(400).json({ error: 'Temporary password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
          }
          revokeUserId = target.id;
          currentStorage().credentials[target.id] = createCredential(target.id, String(newPassword));
          erp.notifications.unshift({
            id: `notif-${Date.now()}`,
            userId: target.id,
            title: 'Account Password Reset by Administrator',
            message: `Your account password was reset by ${actor.fullName}. Please update it in Account Settings.`,
            category: 'Security',
            isRead: false,
            linkTab: 'settings',
            createdAt: new Date().toISOString(),
          });
          addAuditLog(actor, 'Administrative Password Reset', 'Security', target.email, `Reset password for ${target.fullName}.`);
          break;
        }

        case 'UPDATE_ADMIN_PERMISSIONS': {
          if (!isFullAccessAdmin(actor)) {
            return res.status(403).json({ error: 'Only a full-access administrator can change administrator permissions.' });
          }
          const { userId, fullAccess, moduleAccess } = payload;
          const target = erp.users.find((candidate) => candidate.id === userId);
          if (!target || target.role !== 'Admin') {
            return res.status(404).json({ error: 'Administrator account not found.' });
          }
          if (target.id === actor.id) {
            return res.status(400).json({ error: 'You cannot change your own administrator permissions.' });
          }
          if (fullAccess === true) {
            target.permissions = ['ALL_MODULES'];
            delete target.moduleAccess;
          } else {
            const normalizedModuleAccess = normalizeAdminModuleAccess(moduleAccess);
            if (
              !normalizedModuleAccess ||
              Object.keys(normalizedModuleAccess).length === 0
            ) {
              return res.status(400).json({
                error: 'Select at least one valid module permission for the administrator account.',
              });
            }
            target.permissions = [];
            target.moduleAccess = normalizedModuleAccess;
          }
          revokeUserId = target.id;
          target.updatedAt = new Date().toISOString();
          addAuditLog(
            actor,
            'Updated Administrator Module Access',
            'Users & Accounts',
            target.fullName,
            fullAccess === true
              ? 'Granted full administrator access.'
              : `Set administrator module access for ${target.moduleAccess
                  ? Object.entries(target.moduleAccess)
                      .map(([module, level]) => `${module}:${level}`)
                      .join(', ')
                  : 'no modules'}.`
          );
          break;
        }

        // 3. STUDENT OR ADMIN: UPDATE PROFILE DETAILS
        case 'UPDATE_STUDENT_PROFILE': {
          const { studentId, updates } = payload;
          if (actor.role !== 'Admin' && actor.id !== studentId) {
            return res.status(403).json({ error: 'Unauthorized to edit this student profile.' });
          }
          const profile = erp.studentProfiles.find((sp) => sp.userId === studentId);
          const userObj = erp.users.find((u) => u.id === studentId);
          if (!profile || !userObj) {
            return res.status(404).json({ error: 'Student profile not found.' });
          }
          if (!sameRevision(payload.expectedAt, userObj.updatedAt)) {
            return res.status(409).json({ error: 'This record changed. Refresh and review it before saving.' });
          }
          // Students can only update approved contact fields; Admins can update all fields
          if (actor.role === 'Student') {
            if (updates.phone !== undefined) userObj.phone = String(updates.phone).trim();
            if (updates.address !== undefined) profile.address = String(updates.address).trim();
            if (updates.guardianPhone !== undefined) profile.guardianPhone = String(updates.guardianPhone).trim();
            if (updates.guardianEmail !== undefined) profile.guardianEmail = String(updates.guardianEmail).trim();
          } else {
            if (updates.fullName) userObj.fullName = String(updates.fullName).trim();
            if (updates.phone !== undefined) userObj.phone = String(updates.phone).trim();
            if (updates.address !== undefined) profile.address = String(updates.address).trim();
            if (updates.guardianName !== undefined) profile.guardianName = String(updates.guardianName).trim();
            if (updates.guardianRelation !== undefined) profile.guardianRelation = String(updates.guardianRelation).trim();
            if (updates.guardianPhone !== undefined) profile.guardianPhone = String(updates.guardianPhone).trim();
            if (updates.guardianEmail !== undefined) profile.guardianEmail = String(updates.guardianEmail).trim();
            if (updates.medicalNotes !== undefined) profile.medicalNotes = String(updates.medicalNotes).trim();
          }
          userObj.updatedAt = new Date().toISOString();
          addAuditLog(actor, 'Updated Student Profile', 'Student Profiles', `${userObj.fullName} (${profile.admissionNo})`, 'Updated contact and profile records.');
          break;
        }

        case 'UPDATE_TEACHER_PROFILE': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can edit teacher profiles.' });
          }
          const { teacherId, updates } = payload;
          const profile = erp.teacherProfiles.find((tp) => tp.userId === teacherId);
          const userObj = erp.users.find((u) => u.id === teacherId);
          if (!profile || !userObj) {
            return res.status(404).json({ error: 'Teacher profile not found.' });
          }
          if (!sameRevision(payload.expectedAt, userObj.updatedAt)) {
            return res.status(409).json({ error: 'This record changed. Refresh and review it before saving.' });
          }
          if (updates.fullName) userObj.fullName = String(updates.fullName).trim();
          if (updates.phone !== undefined) userObj.phone = String(updates.phone).trim();
          if (updates.department !== undefined) profile.department = String(updates.department).trim();
          if (updates.qualification !== undefined) profile.qualification = String(updates.qualification).trim();
          if (updates.specialization !== undefined) profile.specialization = String(updates.specialization).trim();
          if (updates.address !== undefined) profile.address = String(updates.address).trim();
          userObj.updatedAt = new Date().toISOString();
          addAuditLog(actor, 'Updated Teacher Profile', 'Users & Accounts', `${userObj.fullName} (${profile.employeeId})`, 'Updated faculty details.');
          break;
        }

        // 4. ADMIN: TRANSFER STUDENT CLASS / SECTION
        case 'TRANSFER_STUDENT': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can transfer students between classes or sections.' });
          }
          const { studentId, toClassId, toSectionId, actionType, notes } = payload;
          const profile = erp.studentProfiles.find((sp) => sp.userId === studentId);
          const studentUser = erp.users.find((u) => u.id === studentId);
          if (!profile || !studentUser) return res.status(404).json({ error: 'Student not found.' });
          const targetSection = erp.sections.find((s) => s.id === toSectionId && s.classId === toClassId);
          if (!targetSection) {
            return res.status(400).json({ error: 'Invalid target class and section combination.' });
          }

          const fromClassId = profile.classId;
          const fromSectionId = profile.sectionId;
          profile.classId = toClassId;
          profile.sectionId = toSectionId;

          erp.enrollmentHistory.unshift({
            id: `eh-${Date.now()}`,
            studentId,
            academicYearId: erp.schoolSettings.currentAcademicYearId,
            fromClassId,
            fromSectionId,
            toClassId,
            toSectionId,
            actionType: actionType || 'Section Transfer',
            notes: notes || 'Administrative enrollment transfer.',
            recordedBy: actor.id,
            recordedAt: new Date().toISOString(),
          });

          addAuditLog(actor, 'Transferred Student Enrollment', 'Academic Management', studentUser.fullName, `Transferred to ${toClassId} / ${targetSection.name}.`);
          break;
        }

        // 5. ADMIN: ACADEMIC STRUCTURE (CLASSES, SECTIONS, SUBJECTS, TEACHER ASSIGNMENTS)
        case 'CREATE_CLASS': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { name, gradeLevel, roomNumber, capacity, sectionName, classTeacherId } = payload;
          if (typeof name !== 'string' || !name.trim() || !Number.isSafeInteger(Number(gradeLevel)) || Number(gradeLevel) <= 0 ||
              !Number.isSafeInteger(Number(capacity ?? 0)) || Number(capacity ?? 0) < 0 ||
              (classTeacherId && !erp.teacherProfiles.some(tp => tp.userId === classTeacherId))) {
            return res.status(400).json({ error: 'Class name and valid grade level are required.' });
          }
          if (erp.classes.some((c) => c.name.toLowerCase() === String(name).trim().toLowerCase())) {
            return res.status(400).json({ error: `Class "${name}" already exists.` });
          }
          const classId = `cls-${Date.now()}`;
          erp.classes.push({
            id: classId,
            name: String(name).trim(),
            gradeLevel: Number(gradeLevel),
            academicYearId: erp.schoolSettings.currentAcademicYearId,
            roomNumber: String(roomNumber || '').trim(),
            capacity: Number(capacity || 0),
            status: 'Active',
          });
          if (sectionName) {
            erp.sections.push({
              id: `sec-${Date.now()}`,
              classId,
              name: String(sectionName).trim(),
              classTeacherId: String(classTeacherId || ''),
              capacity: Number(capacity || 0),
              room: String(roomNumber || '').trim(),
            });
          }
          addAuditLog(actor, 'Created Academic Class', 'Academic Management', String(name), `Created class ${name} (Grade ${gradeLevel}).`);
          break;
        }

        case 'CREATE_SECTION': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { classId, name, classTeacherId, capacity, room } = payload;
          if (!classId || typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Class and section name are required.' });
          if (!erp.classes.some((schoolClass) => schoolClass.id === classId)) {
            return res.status(400).json({ error: 'Select an existing class.' });
          }
          if (
            classTeacherId &&
            !erp.teacherProfiles.some((profile) => profile.userId === classTeacherId)
          ) {
            return res.status(400).json({ error: 'Select an existing teacher or leave the section unassigned.' });
          }
          if (erp.sections.some((s) => s.classId === classId && s.name.toLowerCase() === String(name).trim().toLowerCase())) {
            return res.status(400).json({ error: `Section "${name}" already exists in this class.` });
          }
          if (!Number.isSafeInteger(Number(capacity ?? 0)) || Number(capacity ?? 0) < 0 || Number(capacity ?? 0) > 2147483647) {
            return res.status(400).json({ error: 'Enter a valid section capacity.' });
          }
          const section = {
            id: `sec-${crypto.randomUUID()}`,
            classId,
            name: String(name).trim(),
            classTeacherId: String(classTeacherId || ''),
            capacity: Number(capacity || 0),
            room: String(room || '').trim(),
          };
          addAuditLog(actor, 'Created Class Section', 'Academic Management', `${classId} · ${name}`, 'Added new section to class.');
          tagSubmission();
          if (!DEMO_MODE && !(await insertSection(getDatabasePool(), section, erp.auditLogs[0]))) {
            erp.auditLogs.shift();
            return res.status(409).json({ error: 'This section already exists. Refresh to see it.' });
          }
          erp.sections.push(section);
          live.changed();
          return respond();

        }

        case 'CREATE_SUBJECT': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { code, name, department, maxMarks, passMarks, isElective } = payload;
          if (typeof code !== 'string' || !code.trim() || typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Subject code and name are required.' });
          if (
            !Number.isFinite(Number(maxMarks)) ||
            Number(maxMarks) <= 0 ||
            !Number.isFinite(Number(passMarks)) ||
            Number(passMarks) < 0 ||
            Number(passMarks) > Number(maxMarks)
          ) {
            return res.status(400).json({ error: 'Enter valid maximum and passing marks.' });
          }
          if (erp.subjects.some((s) => s.code.toLowerCase() === String(code).trim().toLowerCase())) {
            return res.status(400).json({ error: `Subject code "${code}" already exists.` });
          }
          erp.subjects.push({
            id: `sub-${Date.now()}`,
            code: String(code).trim().toUpperCase(),
            name: String(name).trim(),
            department: String(department || '').trim(),
            maxMarks: Number(maxMarks),
            passMarks: Number(passMarks),
            isElective: Boolean(isElective),
            status: 'Active',
          });
          addAuditLog(actor, 'Added Curriculum Subject', 'Academic Management', `${code} — ${name}`, 'Added subject to curriculum.');
          break;
        }

        case 'UPDATE_TIMETABLE': {
          if (!canAccessAdminModule(actor, 'academics','manage')) return res.status(403).json({error:'Academic management access required.'});
          if (!DEMO_MODE && !erp.timetables) return res.status(409).json({error:'Apply database/timetable-phase1.sql before saving.'});
          const details = changeTimetable(erp,actor,payload);
          addAuditLog(actor,'Timetable '+payload.operation,'Academic Management',erp.schoolSettings.currentAcademicYearId,details);
          break;
        }
        case 'ASSIGN_TEACHER': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { teacherId, classId, sectionId, subjectId, scheduleSlot } = payload;
          if (!teacherId || !classId || !sectionId || !subjectId ||
              (scheduleSlot !== undefined && typeof scheduleSlot !== 'string')) {
            return res.status(400).json({ error: 'Teacher, class, section, and subject are required.' });
          }
          const duplicate = erp.teacherAssignments.find(
            (ta) => ta.classId === classId && ta.sectionId === sectionId && ta.subjectId === subjectId
          );
          if (duplicate) {
            if (duplicate.teacherId !== teacherId && programme(erp)?.published?.lessons.some(l=>l.assignmentId===duplicate.id)) {
              return res.status(409).json({error:'Remove these lessons from the published timetable before changing their teacher.'});
            }
            duplicate.teacherId = teacherId;
            duplicate.scheduleSlot = scheduleSlot || duplicate.scheduleSlot;
          } else {
            erp.teacherAssignments.push({
              id: `ta-${Date.now()}`,
              teacherId,
              classId,
              sectionId,
              subjectId,
              academicYearId: erp.schoolSettings.currentAcademicYearId,
              scheduleSlot: String(scheduleSlot || '').trim(),
            });
          }
          addAuditLog(actor, 'Assigned Faculty to Class Subject', 'Academic Management', `${classId}/${sectionId} · ${subjectId}`, `Assigned teacher ${teacherId}.`);
          break;
        }

        // 6. TEACHER OR ADMIN: RECORD / SAVE CLASS ATTENDANCE
        case 'SAVE_ATTENDANCE_BATCH': {
          if (actor.role !== 'Admin' && actor.role !== 'Teacher') {
            return res.status(403).json({ error: 'Only authorized faculty and administrators can record attendance.' });
          }
          const { classId, sectionId, date, sessionState, entries } = payload;
          if (!classId || !sectionId || !validAttendanceDate(date) || !['Saved', 'Draft', 'Finalized'].includes(sessionState) || !Array.isArray(entries) || !uniqueStudents(entries)) {
            return res.status(400).json({ error: 'Class, section, date, and student attendance entries are required.' });
          }
          const targetSection = erp.sections.find((section) => section.id === sectionId);
          if (!erp.classes.some((schoolClass) => schoolClass.id === classId) || !targetSection || targetSection.classId !== classId) {
            return res.status(400).json({ error: 'Select a valid class and matching section.' });
          }
          if (
            !entries.length ||
            entries.some(
              (entry) =>
                !erp.studentProfiles.some(
                  (profile) =>
                    profile.userId === entry.studentId &&
                    profile.classId === classId &&
                    profile.sectionId === sectionId
                ) ||
                !['Present', 'Absent', 'Late', 'Approved Leave'].includes(entry.status)
            )
          ) {
            return res.status(400).json({ error: 'Attendance entries must use a valid status and belong to students enrolled in the selected section.' });
          }

          if (actor.role === 'Teacher') {
            const isAssigned =
              erp.teacherAssignments.some(
                (ta) => ta.teacherId === actor.id && ta.classId === classId && ta.sectionId === sectionId
              ) ||
              targetSection.classTeacherId === actor.id;
            if (!isAssigned) {
              return res.status(403).json({ error: 'You are not assigned to record attendance for this class section.' });
            }
          }

          if (!matchesVersion(payload.expected, attendanceVersion(erp, sectionId, date))) {
            return res.status(409).json({ error: conflictMessage, code: 'STALE_SHEET' });
          }
          const nowIso = new Date().toISOString();
          for (const item of entries) {
            const existing = erp.attendanceRecords.find(
              (r) => r.studentId === item.studentId && r.classId === classId && r.sectionId === sectionId && r.date === date
            );
            if (existing) {
              // A full roster submission shouldn't replace unchanged authors or timestamps.
              if (existing.status === item.status &&
                  existing.remarks === String(item.remarks || '') &&
                  existing.sessionState === (sessionState || 'Saved')) continue;
              if (existing.status !== item.status && actor.role === 'Admin' && item.amendReason) {
                erp.attendanceAmendments.unshift({
                  id: `amd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  attendanceRecordId: existing.id,
                  studentId: item.studentId,
                  date,
                  previousStatus: existing.status,
                  newStatus: item.status as AttendanceStatus,
                  reason: item.amendReason,
                  amendedBy: actor.id,
                  amendedByName: actor.fullName,
                  amendedAt: nowIso,
                });
              }
              existing.status = item.status as AttendanceStatus;
              existing.remarks = String(item.remarks || '');
              existing.sessionState = sessionState || 'Saved';
              existing.recordedBy = actor.id;
              existing.updatedAt = nowIso;
            } else {
              erp.attendanceRecords.unshift({
                id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                studentId: item.studentId,
                classId,
                sectionId,
                date,
                status: item.status as AttendanceStatus,
                sessionState: sessionState || 'Saved',
                remarks: String(item.remarks || ''),
                recordedBy: actor.id,
                updatedAt: nowIso,
              });
            }
          }

          addAuditLog(
            actor,
            `Recorded Attendance (${sessionState || 'Saved'})`,
            'Attendance',
            `${classId}/${sectionId} · ${date}`,
            `Saved ${entries.length} student attendance records.`
          );
          break;
        }

        // 7. TEACHER OR ADMIN: CREATE ASSESSMENT; TEACHERS MANAGE MARKS
        case 'CREATE_ASSESSMENT': {
          if (actor.role !== 'Admin' && actor.role !== 'Teacher') {
            return res.status(403).json({ error: 'Unauthorized to create assessments.' });
          }
          const { title, type, classId, sectionId, subjectId, maxMarks, passMarks, scheduledDate, dueDate, instructions } = payload;
          const { term: activeTerm } = activePeriod(erp);
          if (!title || !classId || !sectionId || !subjectId || !maxMarks || !scheduledDate || !dueDate) {
            return res.status(400).json({ error: 'Assessment title, class, section, subject, maximum marks, and dates are required.' });
          }
          const targetSection = erp.sections.find((section) => section.id === sectionId);
          if (
            !erp.classes.some((schoolClass) => schoolClass.id === classId) ||
            !targetSection ||
            targetSection.classId !== classId ||
            !erp.subjects.some((subject) => subject.id === subjectId)
          ) {
            return res.status(400).json({ error: 'Select a valid class, matching section, and subject.' });
          }
          if (actor.role === 'Teacher') {
            const isAssigned =
              erp.teacherAssignments.some(
                (assignment) =>
                  assignment.teacherId === actor.id &&
                  assignment.classId === classId &&
                  assignment.sectionId === sectionId &&
                  assignment.subjectId === subjectId
              ) ||
              targetSection.classTeacherId === actor.id;
            if (!isAssigned) {
              return res.status(403).json({ error: 'You are not assigned to create assessments for this class section and subject.' });
            }
          }
          const calendarError = assessmentCalendarError(erp, classId, scheduledDate, dueDate);
          if (calendarError || !activeTerm) return res.status(400).json({ error: calendarError });
          if (
            Number(maxMarks) <= 0 ||
            !Number.isFinite(Number(passMarks)) ||
            Number(passMarks) < 0 ||
            Number(passMarks) > Number(maxMarks)
          ) {
            return res.status(400).json({ error: 'Invalid maximum or passing marks configuration.' });
          }
          const newAssessmentId = `ass-${Date.now()}`;
          erp.assessments.unshift({
            id: newAssessmentId,
            title: String(title).trim(),
            type: type || 'Quiz',
            academicYearId: erp.schoolSettings.currentAcademicYearId,
            termId: activeTerm.id,
            classId,
            sectionId,
            subjectId,
            maxMarks: Number(maxMarks),
            passMarks: Number(passMarks),
            weightagePercent: 0,
            scheduledDate: String(scheduledDate),
            dueDate: String(dueDate),
            instructions: String(instructions || '').trim(),
            workflowStatus: 'Draft',
            createdBy: actor.id,
          });
          addAuditLog(actor, 'Created Assessment', 'Examinations & Marks', String(title), `Configured ${type} with max marks ${maxMarks}.`);
          break;
        }

        case 'SAVE_ASSESSMENT_MARKS': {
          if (actor.role !== 'Teacher') {
            return res.status(403).json({ error: 'Only teachers can manage assessment marks.' });
          }
          const { assessmentId, marksEntries, publishResults } = payload;
          const assessment = erp.assessments.find((a) => a.id === assessmentId);
          if (!assessment) return res.status(404).json({ error: 'Assessment not found.' });

          const isAssigned =
            erp.teacherAssignments.some(
              (ta) =>
                ta.teacherId === actor.id &&
                ta.classId === assessment.classId &&
                ta.sectionId === assessment.sectionId &&
                ta.subjectId === assessment.subjectId
            ) ||
            erp.sections.some(
              (section) =>
                section.id === assessment.sectionId && section.classTeacherId === actor.id
            );
          if (!isAssigned) {
            return res.status(403).json({ error: 'You are not assigned to manage marks for this assessment.' });
          }
          if (assessment.workflowStatus === 'Locked' || (assessment.workflowStatus === 'Approved' && publishResults !== true)) {
            return res.status(409).json({ error: 'Locked results cannot change. Published results require explicit republication.' });
          }
          if (typeof publishResults !== 'boolean' || !Array.isArray(marksEntries) || !uniqueStudents(marksEntries)) {
            return res.status(400).json({ error: 'Student marks entries are required.' });
          }

          if (!matchesVersion(payload.expected, marksVersion(erp, assessmentId))) {
            return res.status(409).json({ error: conflictMessage, code: 'STALE_SHEET' });
          }
          if (publishResults) {
            const included = new Set(marksEntries.map(entry => entry.studentId));
            const roster = new Set(erp.studentProfiles.filter(p => p.classId === assessment.classId &&
              p.sectionId === assessment.sectionId).map(p => p.userId));
            if (erp.studentMarks.some(m => m.assessmentId === assessmentId && roster.has(m.studentId) && !included.has(m.studentId))) {
              return res.status(409).json({ error: 'Review all existing marks before publishing. A saved score cannot be cleared by leaving it blank.' });
            }
          }
          for (const entry of marksEntries) {
            const student = erp.studentProfiles.find(
              (sp) =>
                sp.userId === entry.studentId &&
                sp.classId === assessment.classId &&
                sp.sectionId === assessment.sectionId
            );
            if (!student) {
              return res.status(400).json({ error: 'Marks can only be recorded for students enrolled in this assessment section.' });
            }
            const numMarks = Number(entry.obtainedMarks);
            if (!validMark(entry.obtainedMarks, assessment.maxMarks)) {
              return res.status(400).json({
                error: `Invalid marks for student. Marks must be between 0 and ${assessment.maxMarks}.`,
              });
            }
            if (!erp.schoolSettings.allowDecimalMarks && !Number.isInteger(numMarks)) {
              return res.status(400).json({ error: 'School grading policy currently requires whole-number marks.' });
            }
          }

          let marksChanged = false;
          const nowIso = new Date().toISOString();
          for (const entry of marksEntries) {
            const numMarks = Number(entry.obtainedMarks);
            const { grade } = calculateGrade(numMarks, assessment.maxMarks);
            const existing = erp.studentMarks.find(
              (m) => m.assessmentId === assessmentId && m.studentId === entry.studentId
            );
            if (existing) {
              if (existing.obtainedMarks === numMarks && existing.grade === grade &&
                  existing.teacherRemarks === String(entry.teacherRemarks || '') &&
                  existing.remarksVisibleToStudent === (entry.remarksVisibleToStudent !== false)) continue;
              marksChanged = true;
              existing.obtainedMarks = numMarks;
              existing.grade = grade;
              existing.teacherRemarks = String(entry.teacherRemarks || '');
              existing.remarksVisibleToStudent = entry.remarksVisibleToStudent !== false;
              existing.updatedBy = actor.id;
              existing.updatedAt = nowIso;
            } else {
              marksChanged = true;
              erp.studentMarks.push({
                id: `mk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                assessmentId,
                studentId: entry.studentId,
                obtainedMarks: numMarks,
                grade,
                teacherRemarks: String(entry.teacherRemarks || ''),
                remarksVisibleToStudent: entry.remarksVisibleToStudent !== false,
                updatedBy: actor.id,
                updatedAt: nowIso,
              });
            }
          }

          if (publishResults) {
            if (!marksChanged && assessment.workflowStatus === 'Approved') {
              return res.status(409).json({ error: 'These results are already published.' });
            }
            assessment.workflowStatus = 'Approved';

            const enrolled = erp.studentProfiles.filter(
              (sp) => sp.classId === assessment.classId && sp.sectionId === assessment.sectionId
            );
            const updatedIds = new Set(marksEntries.map(entry => entry.studentId));
            for (const student of enrolled) {
              if (!updatedIds.has(student.userId)) continue;
              erp.notifications.unshift({
                id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                userId: student.userId,
                title: `Results Published: ${assessment.title}`,
                message: `Your teacher has published marks for ${assessment.title}.`,
                category: 'Marks',
                isRead: false,
                linkTab: 'results',
                createdAt: new Date().toISOString(),
              });
            }
          }

          addAuditLog(
            actor,
            publishResults ? 'Published Assessment Marks' : 'Saved Draft Marks',
            'Examinations & Marks',
            assessment.title,
            `Updated ${marksEntries.length} student score records.`
          );
          break;
        }

        case 'UPDATE_ASSESSMENT_WORKFLOW': {
          return res.status(403).json({
            error: 'Administrators have view-only access to marks. Teachers publish results directly.',
          });
        }

        // 8. TEACHER: STUDENT EVALUATIONS & REMARKS
        case 'ADD_STUDENT_EVALUATION': {
          if (actor.role !== 'Teacher' && actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only faculty and administrators can record student evaluations.' });
          }
          const { studentId, subjectId, category, note, strengths, improvementAreas, isVisibleToStudent } = payload;
          if (!studentId || !note) {
            return res.status(400).json({ error: 'Student and evaluation note are required.' });
          }
          const student = erp.studentProfiles.find((profile) => profile.userId === studentId);
          if (!student) return res.status(404).json({ error: 'Student record not found.' });
          if (
            actor.role === 'Teacher' &&
            !erp.teacherAssignments.some(
              (assignment) =>
                assignment.teacherId === actor.id &&
                assignment.classId === student.classId &&
                assignment.sectionId === student.sectionId &&
                (!subjectId || assignment.subjectId === subjectId)
            ) &&
            !erp.sections.some(
              (section) => section.id === student.sectionId && section.classTeacherId === actor.id
            )
          ) {
            return res.status(403).json({ error: 'You are not assigned to evaluate this student.' });
          }
          const nowIso = new Date().toISOString();
          erp.studentEvaluations.unshift({
            id: `eval-${Date.now()}`,
            studentId,
            teacherId: actor.id,
            subjectId: String(subjectId || ''),
            category: category || 'Academic Progress',
            note: String(note).trim(),
            strengths: String(strengths || '').trim(),
            improvementAreas: String(improvementAreas || '').trim(),
            isVisibleToStudent: Boolean(isVisibleToStudent),
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          addAuditLog(actor, 'Added Student Evaluation', 'Student Evaluation', studentId, `Added ${category} evaluation (${isVisibleToStudent ? 'Visible' : 'Private Internal'}).`);
          break;
        }

        // 9. ADMIN: FINANCE — ISSUE CHALLAN, RECORD PAYMENT, ADD/WAIVE FINE
        case 'CREATE_FEE_STRUCTURE': {
          const result = prepareFeeStructure(erp, actor, payload ?? {});
          if ('error' in result) return res.status(result.status).json({ error: result.error });
          const { structure } = result;
          erp.feeStructures.push(structure);
          addAuditLog(actor, 'Created Fee Structure', 'Finance', structure.id, structure.name);
          break;
        }

        case 'GENERATE_CHALLANS': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can issue fee challans.' });
          }
          const { targetMode, studentId, classId, feeStructureId, feePeriod, dueDate, discountAmount, discountReason } = payload;
          const fsObj = erp.feeStructures.find((f) => f.id === feeStructureId);
          if (!fsObj || !feePeriod || !dueDate) {
            return res.status(400).json({ error: 'Fee structure, fee period, and due date are required.' });
          }

          const targetStudents =
            targetMode === 'class'
              ? erp.studentProfiles.filter((sp) => sp.classId === classId)
              : erp.studentProfiles.filter((sp) => sp.userId === studentId);

          if (targetStudents.length === 0) {
            return res.status(400).json({ error: 'No enrolled students found for the selected target.' });
          }

          if (fsObj.status !== 'Active' || targetStudents.some(sp => sp.classId !== fsObj.classId)) {
            return res.status(400).json({ error: 'Select an active fee structure for the students’ class.' });
          }
          const issueDate = getPakistanDate();
          const period = feePeriod.trim().toLowerCase();
          const billed = new Set(erp.feeChallans.filter(c => c.status !== 'Cancelled' &&
            c.feePeriod.trim().toLowerCase() === period).map(c => c.studentId));
          const numbers = new Set(erp.feeChallans.map(c => c.challanNo));
          let serial = 1010 + erp.feeChallans.length;
          let createdCount = 0;
          for (const sp of targetStudents) {
            if (billed.has(sp.userId)) continue;
            billed.add(sp.userId);
            const challanId = `chl-${crypto.randomUUID()}`;
            let challanNo: string;
            do { challanNo = `NSA-CHL-${issueDate.slice(0, 4)}-${serial++}`; } while (numbers.has(challanNo));
            erp.feeChallans.unshift({
              id: challanId,
              challanNo,
              studentId: sp.userId,
              classId: sp.classId,
              sectionId: sp.sectionId,
              feeStructureId: fsObj.id,
              feePeriod: String(feePeriod).trim(),
              issueDate,
              dueDate,
              items: [
                { id: `ci-${challanId}-1`, label: 'Tuition Fee', category: 'Tuition', amount: fsObj.tuitionFee },
                { id: `ci-${challanId}-2`, label: 'Science & Computing Lab', category: 'Lab', amount: fsObj.laboratoryFee },
                { id: `ci-${challanId}-3`, label: 'Library & Periodicals', category: 'Library', amount: fsObj.libraryFee },
                { id: `ci-${challanId}-4`, label: 'Digital Campus Infrastructure', category: 'Technology', amount: fsObj.technologyFee },
                { id: `ci-${challanId}-5`, label: 'Athletics & Sports', category: 'Sports', amount: fsObj.sportsFee },
              ],
              discountAmount: Number(discountAmount || 0),
              discountReason: String(discountReason || '').trim(),
              status: 'Issued',
              paymentInstructions: challanInstructions(erp.schoolSettings, challanNo),
              createdBy: actor.id,
              createdAt: new Date().toISOString(),
            });
            createdCount++;
          }

          if (!createdCount) return res.status(409).json({ error: 'These students already have challans for this period.' });
          addAuditLog(actor, 'Generated Fee Challans', 'Finance', String(feePeriod), `Issued ${createdCount} challan(s) for ${feePeriod}.`);
          break;
        }

        case 'RECORD_PAYMENT': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators are authorized to record fee payments.' });
          }
          const {
            challanId,
            amount,
            paymentDate,
            method,
            referenceNo,
            notes,
            idempotencyKey,
          } = payload;
          const normalizedMethod = String(method || 'Cash Counter');
          if (
            idempotencyKey &&
            erp.payments.some((payment) => payment.idempotencyKey === String(idempotencyKey))
          ) {
            break;
          }
          if (!['Cash Counter', 'Bank Transfer', 'Bank Challan Deposit', 'Demand Draft'].includes(normalizedMethod)) {
            return res.status(400).json({ error: 'Choose a supported payment method.' });
          }
          if (normalizedMethod !== 'Cash Counter' && !String(referenceNo || '').trim()) {
            return res.status(400).json({ error: 'A transaction reference is required for non-cash payments.' });
          }
          const challan = erp.feeChallans.find((c) => c.id === challanId);
          if (!challan) return res.status(404).json({ error: 'Challan not found.' });

          const summary = calculateChallanSummary(challan, erp.payments, erp.fines);
          if (challan.status === 'Draft' || challan.status === 'Cancelled') {
            return res.status(409).json({ error: 'This challan cannot accept payments.' });
          }
          const payAmt = Number(amount);
          if (
            !Number.isFinite(payAmt) ||
            payAmt <= 0 ||
            Math.abs(payAmt * 100 - Math.round(payAmt * 100)) > 0.000001
          ) {
            return res.status(400).json({ error: 'Payment amount must be positive and use no more than two decimal places.' });
          }
          if (payAmt > summary.remainingBalance) {
            return res.status(400).json({
              error: `Payment amount (${formatPKR(payAmt)}) exceeds the remaining challan balance (${formatPKR(summary.remainingBalance)}).`,
            });
          }
          if (
            referenceNo &&
            erp.payments.some(
              (p) =>
                p.referenceNo &&
                p.referenceNo.toLowerCase() === String(referenceNo).trim().toLowerCase() &&
                p.verificationStatus !== 'Rejected'
            )
          ) {
            return res.status(400).json({ error: `Duplicate transaction reference number "${referenceNo}" detected.` });
          }

          const receiptNo = `NSA-RCP-${getPakistanDate().slice(0, 4)}-${String(505 + erp.payments.length).padStart(4, '0')}`;
          const isOfficeCash = normalizedMethod === 'Cash Counter';
          erp.payments.unshift({
            id: `pay-${Date.now()}`,
            receiptNo,
            challanId: challan.id,
            studentId: challan.studentId,
            amount: payAmt,
            paymentDate: paymentDate || getPakistanDate(),
            method: normalizedMethod as ERPDatabaseState['payments'][number]['method'],
            referenceNo: String(referenceNo || `REF-${Date.now().toString().slice(-6)}`).trim(),
            recordedBy: actor.id,
            notes: String(notes || '').trim(),
            createdAt: new Date().toISOString(),
            verificationStatus: isOfficeCash ? 'Confirmed' : 'Awaiting Verification',
            collectionSource: isOfficeCash ? 'School Office' : 'Bank',
            collectedBy: actor.id,
            cashHandoverStatus: 'Not Required',
            idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
          });

          if (!isOfficeCash) {
            addAuditLog(
              actor,
              'Submitted Payment for Verification',
              'Finance',
              `${receiptNo} (${challan.challanNo})`,
              `Submitted ${formatPKR(payAmt)} via ${normalizedMethod}; funds are not applied to the balance until verified.`
            );
            break;
          }

          const updatedSummary = calculateChallanSummary(challan, erp.payments, erp.fines);
          challan.status = updatedSummary.computedStatus;

          // If full payment settled linked fines, mark linked fines Paid
          if (updatedSummary.remainingBalance <= 0) {
            erp.fines.forEach((f) => {
              if (f.challanId === challan.id && f.status === 'Unpaid') {
                f.status = 'Paid';
              }
            });
          }

          erp.notifications.unshift({
            id: `notif-${Date.now()}`,
            userId: challan.studentId,
            title: `Payment Receipt Issued: ${receiptNo}`,
            message: `Payment of ${formatPKR(payAmt)} recorded for Challan ${challan.challanNo}. Remaining balance: ${formatPKR(updatedSummary.remainingBalance)}.`,
            category: 'Finance',
            isRead: false,
            linkTab: 'payments',
            createdAt: new Date().toISOString(),
          });

          addAuditLog(
            actor,
            'Recorded Fee Payment',
            'Finance',
            `${receiptNo} (${challan.challanNo})`,
            `Recorded ${formatPKR(payAmt)} via ${normalizedMethod}. New status: ${updatedSummary.computedStatus}.`
          );
          break;
        }

        case 'VERIFY_BANK_PAYMENT': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can verify manual bank payments.' });
          }
          const { paymentId, decision, note } = payload;
          const payment = erp.payments.find((item) => item.id === paymentId);
          if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
          if (payment.verificationStatus !== 'Awaiting Verification') {
            return res.status(409).json({ error: 'This payment is no longer awaiting verification.' });
          }
          if (decision !== 'confirm' && decision !== 'reject') {
            return res.status(400).json({ error: 'Choose whether to confirm or reject this transfer.' });
          }
          const challan = erp.feeChallans.find((item) => item.id === payment.challanId);
          if (decision === 'confirm' && challan) {
            const summary = calculateChallanSummary(challan, erp.payments, erp.fines);
            if (payment.amount > summary.remainingBalance) {
              return res.status(409).json({
                error: 'The remaining challan balance is lower than this transfer. Reject or investigate it instead of over-applying the payment.',
              });
            }
          }
          payment.verificationStatus = decision === 'confirm' ? 'Confirmed' : 'Rejected';
          payment.verifiedBy = actor.id;
          payment.verifiedAt = new Date().toISOString();
          payment.verificationNote = String(note || '').trim();
          if (challan && decision === 'confirm') {
            const summary = calculateChallanSummary(challan, erp.payments, erp.fines);
            challan.status = summary.computedStatus;
            if (summary.remainingBalance <= 0) {
              erp.fines.forEach((fine) => {
                if (fine.challanId === challan.id && fine.status === 'Unpaid') fine.status = 'Paid';
              });
            }
          }
          addAuditLog(
            actor,
            decision === 'confirm' ? 'Verified Bank Payment' : 'Rejected Bank Payment',
            'Finance',
            `${payment.receiptNo} (${payment.referenceNo})`,
            `Manual transfer of ${formatPKR(payment.amount)} ${decision === 'confirm' ? 'verified' : 'rejected'}.${payment.verificationNote ? ` Note: ${payment.verificationNote}` : ''}`
          );
          break;
        }

        case 'RECORD_TEACHER_CASH': {
          if (actor.role !== 'Teacher' || !erp.schoolSettings.teacherFeeCollectionEnabled) {
            return res.status(403).json({ error: 'Teacher fee collection is not enabled for this account.' });
          }
          const {
            challanId,
            amount,
            paymentDate,
            referenceNo,
            notes,
            idempotencyKey,
          } = payload;
          if (
            idempotencyKey &&
            erp.payments.some((payment) => payment.idempotencyKey === String(idempotencyKey))
          ) {
            break;
          }
          const challan = erp.feeChallans.find((item) => item.id === challanId);
          if (!challan) return res.status(404).json({ error: 'Challan not found.' });
          const allowedSection = erp.sections.some(
            (section) =>
              section.id === challan.sectionId &&
              section.classId === challan.classId &&
              section.classTeacherId === actor.id
          ) || erp.teacherAssignments.some(
            (assignment) =>
              assignment.teacherId === actor.id &&
              assignment.classId === challan.classId &&
              assignment.sectionId === challan.sectionId
          );
          if (!allowedSection) {
            return res.status(403).json({ error: 'You may only collect cash for students in your assigned sections.' });
          }
          const student = erp.studentProfiles.find((profile) => profile.userId === challan.studentId);
          if (!student || student.classId !== challan.classId || student.sectionId !== challan.sectionId) {
            return res.status(400).json({ error: 'The student is no longer enrolled in this challan’s section.' });
          }
          if (challan.status === 'Draft' || challan.status === 'Cancelled') {
            return res.status(409).json({ error: 'This challan cannot accept payments.' });
          }
          const payAmt = Number(amount);
          const summary = calculateChallanSummary(challan, erp.payments, erp.fines);
          if (
            !Number.isFinite(payAmt) ||
            payAmt <= 0 ||
            Math.abs(payAmt * 100 - Math.round(payAmt * 100)) > 0.000001
          ) {
            return res.status(400).json({ error: 'Payment amount must be positive and use no more than two decimal places.' });
          }
          if (payAmt > summary.remainingBalance) {
            return res.status(400).json({
              error: `Payment amount (${formatPKR(payAmt)}) exceeds the remaining challan balance (${formatPKR(summary.remainingBalance)}).`,
            });
          }
          const normalizedReference = String(referenceNo || '').trim();
          if (
            normalizedReference &&
            erp.payments.some(
              (payment) =>
                payment.referenceNo.toLowerCase() === normalizedReference.toLowerCase() &&
                payment.verificationStatus !== 'Rejected'
            )
          ) {
            return res.status(400).json({ error: `Duplicate transaction reference number "${normalizedReference}" detected.` });
          }
          const receiptNo = `NSA-RCP-${getPakistanDate().slice(0, 4)}-${String(505 + erp.payments.length).padStart(4, '0')}`;
          erp.payments.unshift({
            id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            receiptNo,
            challanId: challan.id,
            studentId: challan.studentId,
            amount: payAmt,
            paymentDate: paymentDate || getPakistanDate(),
            method: 'Cash Counter',
            referenceNo: normalizedReference || receiptNo,
            recordedBy: actor.id,
            notes: String(notes || '').trim(),
            createdAt: new Date().toISOString(),
            verificationStatus: 'Confirmed',
            collectionSource: 'Teacher',
            collectedBy: actor.id,
            cashHandoverStatus: 'Handover Pending',
            idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
          });
          challan.status = calculateChallanSummary(challan, erp.payments, erp.fines).computedStatus;
          addAuditLog(
            actor,
            'Recorded Teacher Cash Collection',
            'Finance',
            `${receiptNo} (${challan.challanNo})`,
            `Recorded ${formatPKR(payAmt)} from ${student.userId}; cash handover remains pending.`
          );
          break;
        }

        case 'SUBMIT_CASH_HANDOVER': {
          if (actor.role !== 'Teacher' || !erp.schoolSettings.teacherFeeCollectionEnabled) {
            return res.status(403).json({ error: 'Teacher cash handover submission is not enabled for this account.' });
          }
          const { paymentIds, amountHandedOver, note, idempotencyKey } = payload;
          if (
            idempotencyKey &&
            erp.cashHandovers.some((handover) => handover.idempotencyKey === String(idempotencyKey))
          ) {
            break;
          }
          const ids = Array.isArray(paymentIds) ? Array.from(new Set(paymentIds.map(String))) : [];
          if (!ids.length) return res.status(400).json({ error: 'Select at least one collected payment to hand over.' });
          const selectedPayments = ids.map((id: string) =>
            erp.payments.find((payment) => payment.id === id)
          );
          if (selectedPayments.some((payment: (typeof erp.payments)[number] | undefined) =>
            !payment ||
            payment.recordedBy !== actor.id ||
            payment.collectionSource !== 'Teacher' ||
            payment.cashHandoverStatus !== 'Handover Pending'
          )) {
            return res.status(400).json({ error: 'Only your own collections that are still awaiting handover can be submitted.' });
          }
          const payments = selectedPayments as (typeof erp.payments)[number][];
          const amountCollected = Number(payments.reduce((sum, payment) => sum + payment.amount, 0).toFixed(2));
          const handedOver = Number(amountHandedOver);
          if (!Number.isFinite(handedOver) || handedOver < 0) {
            return res.status(400).json({ error: 'Enter a valid handover amount.' });
          }
          const noteText = String(note || '').trim();
          const isDiscrepancy = Math.abs(amountCollected - handedOver) > 0.009;
          if (isDiscrepancy && !noteText) {
            return res.status(400).json({ error: 'A discrepancy note is required when the handover amount differs.' });
          }
          const now = new Date().toISOString();
          const handoverId = `handover-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          erp.cashHandovers.unshift({
            id: handoverId,
            teacherId: actor.id,
            paymentIds: ids,
            amountCollected,
            amountHandedOver: handedOver,
            submittedBy: actor.id,
            submittedAt: now,
            idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
            status: isDiscrepancy ? 'Discrepancy' : 'Submitted',
            discrepancyNote: isDiscrepancy ? noteText : undefined,
            history: [{
              action: isDiscrepancy ? 'Discrepancy' : 'Submitted',
              actorId: actor.id,
              actorName: actor.fullName,
              note: noteText,
              createdAt: now,
            }],
          });
          payments.forEach((payment) => {
            payment.cashHandoverId = handoverId;
            payment.cashHandoverStatus = isDiscrepancy ? 'Discrepancy' : 'Handover Submitted';
          });
          addAuditLog(
            actor,
            'Submitted Teacher Cash Handover',
            'Finance',
            handoverId,
            `Submitted ${formatPKR(handedOver)} against ${formatPKR(amountCollected)} collected.${isDiscrepancy ? ' Discrepancy flagged for office review.' : ''}`
          );
          break;
        }

        case 'CONFIRM_CASH_HANDOVER': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can confirm teacher cash handovers.' });
          }
          const { handoverId, amountReceived, note } = payload;
          const handover = erp.cashHandovers.find((item) => item.id === handoverId);
          if (!handover) return res.status(404).json({ error: 'Cash handover record not found.' });
          if (handover.status === 'Confirmed') {
            return res.status(409).json({ error: 'This handover has already been confirmed.' });
          }
          const received = Number(amountReceived);
          if (!Number.isFinite(received) || received < 0) {
            return res.status(400).json({ error: 'Enter the amount actually received by the office.' });
          }
          const now = new Date().toISOString();
          const isDiscrepancy =
            Math.abs(handover.amountCollected - received) > 0.009 ||
            Math.abs(handover.amountHandedOver - received) > 0.009;
          const noteText = String(note || '').trim();
          if (isDiscrepancy && !noteText) {
            return res.status(400).json({ error: 'A discrepancy note is required when the confirmed amount differs.' });
          }
          handover.amountHandedOver = received;
          handover.status = isDiscrepancy ? 'Discrepancy' : 'Confirmed';
          handover.confirmedBy = actor.id;
          handover.confirmedAt = now;
          handover.discrepancyNote = isDiscrepancy ? noteText : undefined;
          handover.history.push({
            action: isDiscrepancy ? 'Discrepancy' : 'Confirmed',
            actorId: actor.id,
            actorName: actor.fullName,
            note: noteText,
            createdAt: now,
          });
          erp.payments.forEach((payment) => {
            if (payment.cashHandoverId === handover.id) {
              payment.cashHandoverStatus = isDiscrepancy ? 'Discrepancy' : 'Handover Confirmed';
            }
          });
          addAuditLog(
            actor,
            isDiscrepancy ? 'Recorded Cash Handover Discrepancy' : 'Confirmed Teacher Cash Handover',
            'Finance',
            handover.id,
            `Office recorded ${formatPKR(received)} against ${formatPKR(handover.amountCollected)} collected.${noteText ? ` Note: ${noteText}` : ''}`
          );
          break;
        }

        case 'CREATE_FINE': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Only Administrators can issue fines.' });
          const { studentId, challanId, category, reason, amount, dueDate } = payload;
          if (!studentId || !reason || !amount || Number(amount) <= 0 || !dueDate) {
            return res.status(400).json({ error: 'Student, reason, positive fine amount, and due date are required.' });
          }
          if (!erp.studentProfiles.some(p => p.userId === studentId) ||
              (challanId && !erp.feeChallans.some(c => c.id === challanId && c.studentId === studentId && c.status !== 'Cancelled'))) {
            return res.status(400).json({ error: 'Check student and challan ownership.' });
          }
          erp.fines.unshift({
            id: `fine-${Date.now()}`,
            studentId,
            challanId: challanId || null,
            category: category || 'Late Fee',
            reason: String(reason).trim(),
            amount: Number(amount),
            issuedDate: getPakistanDate(),
            dueDate: String(dueDate),
            status: 'Unpaid',
            createdBy: actor.id,
          });
          addAuditLog(actor, 'Issued Student Fine', 'Finance', `${studentId} — ${formatPKR(Number(amount))}`, `Issued ${category} fine: ${reason}`);
          break;
        }

        case 'WAIVE_FINE': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Only Administrators can waive fines.' });
          const { fineId, waivedReason } = payload;
          const fine = erp.fines.find((f) => f.id === fineId);
          if (!fine) return res.status(404).json({ error: 'Fine record not found.' });
          fine.status = 'Waived';
          fine.waivedBy = actor.id;
          fine.waivedReason = String(waivedReason || 'Administrative waiver authorized.').trim();
          addAuditLog(actor, 'Waived Student Fine', 'Finance', `${fine.id} (${formatPKR(fine.amount)})`, `Reason: ${fine.waivedReason}`);
          break;
        }

        // 10. ANNOUNCEMENTS
        case 'CREATE_ANNOUNCEMENT': {
          if (actor.role !== 'Admin' && actor.role !== 'Teacher') {
            return res.status(403).json({ error: 'Unauthorized to publish announcements.' });
          }
          const { title, message, audienceType, targetClassId, targetSectionId, isPinned, publishDate, expiryDate, status } = payload;
          if (typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({ error: 'Announcement title and message are required.' });
          }
          if (actor.role === 'Teacher') {
            const targetSection = erp.sections.find(
              (section) => section.id === targetSectionId && section.classId === targetClassId
            );
            const isAssigned =
              Boolean(targetSection) &&
              (erp.teacherAssignments.some(
                (assignment) =>
                  assignment.teacherId === actor.id &&
                  assignment.classId === targetClassId &&
                  assignment.sectionId === targetSectionId
              ) ||
                targetSection?.classTeacherId === actor.id);
            if (!isAssigned) {
              return res.status(403).json({ error: 'Teachers may publish announcements only to their assigned sections.' });
            }
          }
          const effectiveAudience = actor.role === 'Teacher' ? 'Class' : audienceType || 'All';
          if (!['Class', 'Students', 'Teachers', 'All'].includes(effectiveAudience) ||
              (effectiveAudience === 'Class' && (!erp.classes.some(c => c.id === targetClassId) ||
                (targetSectionId && !erp.sections.some(s => s.id === targetSectionId && s.classId === targetClassId))))) {
            return res.status(400).json({ error: 'Select a valid announcement audience and matching section.' });
          }
          erp.announcements.unshift({
            id: `ann-${Date.now()}`,
            title: String(title).trim(),
            message: String(message).trim(),
            audienceType: effectiveAudience,
            targetClassId: targetClassId || null,
            targetSectionId: targetSectionId || null,
            authorId: actor.id,
            authorName: actor.fullName,
            authorRole: actor.role,
            isPinned: actor.role === 'Admin' ? Boolean(isPinned) : false,
            status: actor.role === 'Teacher' ? 'Published' : status || 'Published',
            publishDate: publishDate || getPakistanDate(),
            expiryDate: expiryDate || null,
            readByUserIds: [actor.id],
            createdAt: new Date().toISOString(),
          });
          addAuditLog(actor, 'Published Announcement', 'Announcements', String(title), `Targeted to ${effectiveAudience}.`);
          break;
        }

        case 'MARK_ANNOUNCEMENT_READ': {
          const { announcementId } = payload;
          const ann = erp.announcements.find((a) => a.id === announcementId);
          if (!ann || !getScopedStateForUser(actor).announcements.some(a => a.id === announcementId)) {
            return res.status(404).json({ error: 'Announcement unavailable.' });
          }
          if (!ann.readByUserIds.includes(actor.id)) {
            ann.readByUserIds.push(actor.id);
          }
          break;
        }

        // 11. PRIVATE FEEDBACK
        case 'SUBMIT_FEEDBACK': {
          const { category, subject, message, confidentiality } = payload;
          if (!subject || !message) {
            return res.status(400).json({ error: 'Feedback subject and message are required.' });
          }
          erp.feedbackSubmissions.unshift({
            id: `fb-${Date.now()}`,
            submittedBy: actor.id,
            submitterName: actor.fullName,
            submitterRole: actor.role,
            category: category || 'General Suggestion',
            subject: String(subject).trim(),
            message: String(message).trim(),
            confidentiality: confidentiality || 'Admin Only',
            status: 'Submitted',
            adminResponse: '',
            createdAt: new Date().toISOString(),
          });
          addAuditLog(actor, 'Submitted Private Feedback', 'Feedback', String(subject), `Visibility: ${confidentiality || 'Admin Only'}`);
          break;
        }

        case 'RESPOND_FEEDBACK': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can resolve and respond to official feedback.' });
          }
          const { feedbackId, status, adminResponse, confidentiality } = payload;
          const fb = erp.feedbackSubmissions.find((f) => f.id === feedbackId);
          if (!fb) return res.status(404).json({ error: 'Feedback submission not found.' });
          if (status) fb.status = status;
          if (confidentiality) fb.confidentiality = confidentiality;
          if (adminResponse !== undefined) {
            fb.adminResponse = String(adminResponse).trim();
            fb.respondedBy = actor.fullName;
            fb.respondedAt = new Date().toISOString();
          }
          erp.notifications.unshift({
            id: `notif-${Date.now()}`,
            userId: fb.submittedBy,
            title: `Feedback Status Updated: ${fb.status}`,
            message: `${actor.fullName} updated your feedback "${fb.subject}".`,
            category: 'Feedback',
            isRead: false,
            linkTab: 'feedback',
            createdAt: new Date().toISOString(),
          });
          addAuditLog(actor, 'Responded to Feedback', 'Feedback', fb.subject, `Updated status to ${fb.status}.`);
          break;
        }

        // 12. NOTIFICATIONS & SCHOOL SETTINGS
        case 'MARK_NOTIFICATIONS_READ': {
          const notificationId = payload?.notificationId;
          if (notificationId) {
            const notification = erp.notifications.find(
              (item) => item.id === notificationId && item.userId === actor.id
            );
            if (!notification) {
              return res.status(404).json({ error: 'Notification not found.' });
            }
            notification.isRead = true;
            break;
          }
          erp.notifications.forEach((n) => {
            if (n.userId === actor.id) n.isRead = true;
          });
          break;
        }

        case 'UPDATE_CALENDAR': {
          if (!canAccessAdminModule(actor, 'school-settings', 'manage')) {
            return res.status(403).json({ error: 'Calendar management access required.' });
          }
          const error = changeCalendar(erp, actor, payload ?? {});
          if (error) return res.status(400).json({ error });
          addAuditLog(actor, 'Updated Academic Calendar', 'School Settings', erp.schoolSettings.name,
            [payload.operation, payload.yearId, payload.id, payload.name].filter(v => typeof v === 'string').join(' · '));
          break;
        }

        case 'UPDATE_SCHOOL_SETTINGS': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can modify school settings.' });
          }
          if (!sameRevision(payload.expectedAt, erp.schoolSettings.updatedAt)) {
            return res.status(409).json({ error: 'This record changed. Refresh and review it before saving.' });
          }
          const settings = settingsUpdate(erp.schoolSettings, payload);
          if (!settings) return res.status(400).json({ error: 'Check school name, email and policy settings.' });
          erp.schoolSettings = settings;
          addAuditLog(actor, 'Updated Institutional Settings', 'School Settings', erp.schoolSettings.name, 'Updated school configuration and policy flags.');
          break;
        }

        default:
          return res.status(400).json({ error: `Unsupported mutation action: ${action}` });
      }

      tagSubmission();
      await saveDatabase(revokeUserId);
      if (revokeUserId) live.revoke(revokeUserId);
      live.changed(action === 'MARK_NOTIFICATIONS_READ' ? actor.id : undefined);
      return respond();
    } catch (err: unknown) {
      if (err instanceof TimetableError) return res.status(400).json({error:err.message});
      if (err instanceof CalendarConflict || err instanceof RecordConflict) return res.status(409).json({ error: err.message });
      if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
        return res.status(409).json({ error: 'Record already exists. Refresh and check before retrying.' });
      }
      if (isPostgresError(err)) {
        console.error('Mutation database write failed; database details were suppressed.');
        return res.status(503).json({ error: 'The school database is temporarily unavailable.' });
      }
      console.error(mutationErrorSummary(err));
      return res.status(500).json({
        error: 'Unable to save changes. Refresh the page and check the record.',
      });
    }
  });

  app.use('/api', requestError);
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: DEMO_MODE ? false : undefined,
        hmr: DEMO_MODE ? false : { server: httpServer },
        fs: { deny: ['.env', '.env.*', '*.{crt,pem,patch,dump,backup}', '**/.git/**', '**/data/**', '**/database/**'] },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(assetEncoding(distPath));
    app.use(express.static(distPath, {
      setHeaders(res, file) {
        if (/-[\w-]{8,}\.(js|css)(\.gz)?$/.test(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        else if (file.endsWith('.png')) res.set('Cache-Control', 'public, max-age=86400');
        else if (file.endsWith('.html')) res.set('Cache-Control', 'no-cache');
      },
    }));
    app.get('*', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = httpServer.listen(PORT, HOST, () => {
    console.log(`Hussain High School portal running on http://${HOST}:${PORT}`);
  });
  const shutdown = () => {
    draining = true;
    clearInterval(cleanupRequests);
    live.close();
    server.close(() => {
      void closeDatabasePool();
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer().catch(async () => {
  console.error('School portal startup failed; database details were suppressed.');
  try {
    await closeDatabasePool();
  } catch {
    console.error('Database pool cleanup failed.');
  }
  process.exitCode = 1;
});
