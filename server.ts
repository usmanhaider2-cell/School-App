import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { INITIAL_ERP_STATE } from './src/data/seedData.ts';
import {
  ERPDatabaseState,
  User,
  Role,
  calculateChallanSummary,
  calculateGrade,
  AttendanceStatus,
} from './src/types/erp.ts';

const DEMO_MODE = process.argv.includes('--demo');
const PORT = DEMO_MODE ? 3002 : 3001;
const HOST = DEMO_MODE ? '127.0.0.1' : '0.0.0.0';
const DEMO_PASSWORD = 'Northstar@2026';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'northstar_erp_db.json');
const ADDITIONAL_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADDITIONAL_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADDITIONAL_ADMIN_CREDENTIAL_KEY = `alias:${ADDITIONAL_ADMIN_EMAIL}`;

interface CredentialRecord {
  userId: string;
  passwordHash: string;
  salt: string;
  resetToken?: string;
  resetExpiresAt?: number;
}

interface SessionRecord {
  token: string;
  userId: string;
  role: Role;
  expiresAt: number;
}

interface PersistedStorage {
  erp: ERPDatabaseState;
  credentials: Record<string, CredentialRecord>;
}

const activeSessions = new Map<string, SessionRecord>();

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function createCredential(userId: string, plainPassword: string): CredentialRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    userId,
    salt,
    passwordHash: hashPassword(plainPassword, salt),
  };
}

function hasUserManagementPermission(user: User): boolean {
  return user.role === 'Admin' &&
    (user.permissions?.includes('ALL_MODULES') === true ||
      user.permissions?.includes('MANAGE_USERS') === true);
}

function passwordMeetsRequirements(password: string): boolean {
  return password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password);
}

function loadDatabase(): PersistedStorage {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStorage;
      if (parsed && parsed.erp && parsed.credentials) {
        const settings = parsed.erp.schoolSettings;
        let brandingUpdated = false;
        if (
          settings.name === 'Northstar Academy' ||
          settings.name === 'Aurevia Education' ||
          settings.name === 'Northstar'
        ) {
          settings.name = INITIAL_ERP_STATE.schoolSettings.name;
          brandingUpdated = true;
        }
        if (
          settings.motto === 'Clarity, Scholarship, Institutional Excellence' ||
          settings.motto === 'Clarity, Character, and Academic Excellence'
        ) {
          settings.motto = INITIAL_ERP_STATE.schoolSettings.motto;
          brandingUpdated = true;
        }
        if (
          settings.address === '450 Lexington Collegiate Ave, New York, NY 10017' ||
          settings.address === 'New York, NY'
        ) {
          settings.address = INITIAL_ERP_STATE.schoolSettings.address;
          brandingUpdated = true;
        }
        if (settings.timezone === 'America/New_York') {
          settings.timezone = INITIAL_ERP_STATE.schoolSettings.timezone;
          brandingUpdated = true;
        }
        if (settings.email === 'registrar@aurevia.edu') {
          settings.email = '';
          brandingUpdated = true;
        }
        if (settings.phone === '+1 (212) 555-0194') {
          settings.phone = '';
          brandingUpdated = true;
        }
        if (settings.bankName === 'First Metropolitan Institutional Bank') {
          settings.bankName = '';
          brandingUpdated = true;
        }
        if (settings.bankAccountTitle === 'Aurevia Education Tuition & Endowment Trust') {
          settings.bankAccountTitle = '';
          brandingUpdated = true;
        }
        if (settings.bankAccountNo === 'US89-FMIB-0049-8821-9012') {
          settings.bankAccountNo = '';
          brandingUpdated = true;
        }
        (parsed.erp.feeChallans || []).forEach((challan) => {
          if (challan.paymentInstructions.includes('First Metropolitan Institutional Bank')) {
            challan.paymentInstructions =
              'Please contact the school office for verified payment instructions.';
            brandingUpdated = true;
          }
        });
        if (brandingUpdated) {
          fs.writeFileSync(DB_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
        }
        return parsed;
      }
    } catch (e) {
      console.error('Failed to parse persisted DB file, re-seeding:', e);
    }
  }

  const credentials: Record<string, CredentialRecord> = {};
  for (const user of INITIAL_ERP_STATE.users) {
    credentials[user.id] = createCredential(user.id, 'Northstar@2026');
  }

  const initialStorage: PersistedStorage = {
    erp: structuredClone(INITIAL_ERP_STATE),
    credentials,
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(initialStorage, null, 2), 'utf-8');
  return initialStorage;
}

const dbStorage: PersistedStorage = DEMO_MODE
  ? {
    erp: structuredClone(INITIAL_ERP_STATE),
    credentials: Object.fromEntries(
      INITIAL_ERP_STATE.users.map((user) => [user.id, createCredential(user.id, DEMO_PASSWORD)])
    ),
  }
  : loadDatabase();
dbStorage.erp.cashHandovers ||= [];
dbStorage.erp.schoolSettings.teacherFeeCollectionEnabled ??= false;
const seededAdmin = dbStorage.erp.users.find((user) => user.id === 'usr-admin-1');
if (!DEMO_MODE && seededAdmin && ADDITIONAL_ADMIN_EMAIL && ADDITIONAL_ADMIN_PASSWORD) {
  dbStorage.credentials[ADDITIONAL_ADMIN_CREDENTIAL_KEY] = createCredential(
    seededAdmin.id,
    ADDITIONAL_ADMIN_PASSWORD
  );
  saveDatabase();
}

function saveDatabase() {
  if (DEMO_MODE) return;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(dbStorage, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to persist database:', e);
  }
}

function addAuditLog(actor: User, action: string, moduleName: string, targetRef: string, details: string) {
  dbStorage.erp.auditLogs.unshift({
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
function getScopedStateForUser(user: User): ERPDatabaseState {
  const erp = dbStorage.erp;

  // Synchronize challan statuses dynamically from transactions
  const syncedChallans = erp.feeChallans.map((c) => {
    const summary = calculateChallanSummary(c, erp.payments, erp.fines);
    return { ...c, status: summary.computedStatus };
  });

  if (user.role === 'Admin') {
    return {
      ...erp,
      feeChallans: syncedChallans,
    };
  }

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

    const allowedStudentProfiles = erp.studentProfiles.filter(
      (sp) => assignedSectionIds.has(sp.sectionId) || assignedClassIds.has(sp.classId)
    );
    const allowedStudentIds = new Set(allowedStudentProfiles.map((sp) => sp.userId));

    const allowedUsers = erp.users.filter(
      (u) => u.id === user.id || u.role === 'Teacher' || u.role === 'Admin' || allowedStudentIds.has(u.id)
    );

    const allowedFeedback = erp.feedbackSubmissions.filter(
      (fb) =>
        fb.submittedBy === user.id ||
        (fb.confidentiality === 'Admin & Class Teacher' && allowedStudentIds.has(fb.submittedBy))
    );

    const allowedAnnouncements = erp.announcements.filter(
      (ann) =>
        ann.authorId === user.id ||
        ann.audienceType === 'All' ||
        ann.audienceType === 'Teachers' ||
        (ann.audienceType === 'Class' && ann.targetClassId && assignedClassIds.has(ann.targetClassId))
    );

    return {
      schoolSettings: erp.schoolSettings,
      academicYears: erp.academicYears,
      academicTerms: erp.academicTerms,
      users: allowedUsers,
      studentProfiles: allowedStudentProfiles,
      teacherProfiles: erp.teacherProfiles.filter((tp) => tp.userId === user.id),
      classes: erp.classes,
      sections: erp.sections,
      subjects: erp.subjects,
      teacherAssignments: erp.teacherAssignments,
      enrollmentHistory: erp.enrollmentHistory.filter((eh) => allowedStudentIds.has(eh.studentId)),
      attendanceRecords: erp.attendanceRecords.filter((ar) => assignedSectionIds.has(ar.sectionId)),
      attendanceAmendments: erp.attendanceAmendments.filter((am) => allowedStudentIds.has(am.studentId)),
      assessments: erp.assessments.filter(
        (as) => assignedSectionIds.has(as.sectionId) || as.createdBy === user.id
      ),
      studentMarks: erp.studentMarks.filter((mk) => allowedStudentIds.has(mk.studentId)),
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

  return {
    schoolSettings: erp.schoolSettings,
    academicYears: erp.academicYears,
    academicTerms: erp.academicTerms,
    users: erp.users.filter((u) => u.id === user.id || u.role === 'Teacher' || u.role === 'Admin'),
    studentProfiles: myProfile ? [myProfile] : [],
    teacherProfiles: [],
    classes: erp.classes.filter((c) => c.id === myClassId),
    sections: erp.sections.filter((s) => s.id === mySectionId),
    subjects: erp.subjects,
    teacherAssignments: erp.teacherAssignments.filter(
      (ta) => ta.classId === myClassId && ta.sectionId === mySectionId
    ),
    enrollmentHistory: erp.enrollmentHistory.filter((eh) => eh.studentId === user.id),
    attendanceRecords: erp.attendanceRecords.filter((ar) => ar.studentId === user.id),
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
    announcements: erp.announcements.filter(
      (ann) =>
        ann.status === 'Published' &&
        (ann.audienceType === 'All' ||
          ann.audienceType === 'Students' ||
          (ann.audienceType === 'Class' &&
            ann.targetClassId === myClassId &&
            (!ann.targetSectionId || ann.targetSectionId === mySectionId)))
    ),
    notifications: erp.notifications.filter((n) => n.userId === user.id),
    auditLogs: [],
  };
}

interface AuthedRequest extends Request {
  currentUser?: User;
  sessionToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.slice(7).trim();
  const session = activeSessions.get(token);
  if (!session) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.', code: 'SESSION_EXPIRED' });
  }
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.', code: 'SESSION_EXPIRED' });
  }
  const user = dbStorage.erp.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'Active') {
    activeSessions.delete(token);
    return res.status(403).json({ error: 'Account is deactivated or archived. Contact the school administrator.' });
  }
  req.currentUser = user;
  req.sessionToken = token;
  next();
}

async function startServer() {
  const app = express();
  if (DEMO_MODE) {
    app.use((req, res, next) => {
      if (req.hostname !== '127.0.0.1' && req.hostname !== 'localhost') {
        return res.status(403).json({ error: 'Open the demo from localhost.' });
      }
      next();
    });
  }
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/auth/options', (_req, res) => {
    res.json({ demo: DEMO_MODE });
  });

  // --- AUTHENTICATION ROUTES ---
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const { fullName, email, username, password, confirmPassword } = req.body || {};
    if (
      typeof fullName !== 'string' ||
      typeof email !== 'string' ||
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      typeof confirmPassword !== 'string'
    ) {
      return res.status(400).json({ error: 'Full name, email, username, and password are required.' });
    }

    const trimmedName = fullName.trim();
    const emailLower = email.trim().toLowerCase();
    const usernameLower = username.trim().toLowerCase();
    if (!trimmedName || !emailLower || !usernameLower || !password) {
      return res.status(400).json({ error: 'Full name, email, username, and password are required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(usernameLower)) {
      return res.status(400).json({ error: 'Username must be 3–32 characters and contain only letters, numbers, dots, underscores, or hyphens.' });
    }
    if (!passwordMeetsRequirements(password)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (dbStorage.erp.users.some((user) => user.email.toLowerCase() === emailLower)) {
      return res.status(400).json({ error: 'That email is already registered.' });
    }
    if (dbStorage.erp.users.some((user) => user.username.toLowerCase() === usernameLower)) {
      return res.status(400).json({ error: 'That username is already in use.' });
    }

    const nowIso = new Date().toISOString();
    const userId = `usr-std-${crypto.randomBytes(8).toString('hex')}`;
    const user: User = {
      id: userId,
      fullName: trimmedName,
      email: email.trim(),
      username: username.trim(),
      role: 'Student',
      status: 'Active',
      phone: '',
      lastLoginAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    dbStorage.erp.users.push(user);
    dbStorage.credentials[userId] = createCredential(userId, password);
    saveDatabase();

    return res.status(201).json({
      message: 'Account created successfully. You can now sign in.',
      identifier: user.username,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, password, rememberMe } = req.body || {};
    if (typeof identifier !== 'string' || !identifier.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email/Username and password are required.' });
    }
    const cleanId = String(identifier).trim().toLowerCase();
    const normalizedId = cleanId.replace(/@(student\.)?aurevia\.edu$/, '@$1northstar.edu');
    const user = dbStorage.erp.users.find((u) =>
      u.email.toLowerCase() === cleanId ||
      u.email.toLowerCase() === normalizedId ||
      u.username.toLowerCase() === cleanId ||
      (!DEMO_MODE && cleanId === ADDITIONAL_ADMIN_EMAIL && u.id === 'usr-admin-1')
    );
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials. Please verify your email/username and password.' });
    }
    if (user.status !== 'Active') {
      return res.status(403).json({
        error: `This ${user.role.toLowerCase()} account is currently ${user.status.toLowerCase()}. Please contact the Registrar Office.`,
      });
    }

    const credentialKey =
      !DEMO_MODE && cleanId === ADDITIONAL_ADMIN_EMAIL && user.id === 'usr-admin-1'
        ? ADDITIONAL_ADMIN_CREDENTIAL_KEY
        : user.id;
    const cred = dbStorage.credentials[credentialKey];
    if (!cred) {
      return res.status(401).json({ error: 'Account credentials not configured.' });
    }
    const computedHash = hashPassword(password, cred.salt);
    if (computedHash !== cred.passwordHash) {
      return res.status(401).json({ error: 'Invalid credentials. Please verify your email/username and password.' });
    }

    user.lastLoginAt = new Date().toISOString();
    saveDatabase();

    const token = crypto.randomBytes(32).toString('hex');
    const ttlMs = rememberMe ? 1000 * 60 * 60 * 24 * 7 : 1000 * 60 * 60 * 8;
    activeSessions.set(token, {
      token,
      userId: user.id,
      role: user.role,
      expiresAt: Date.now() + ttlMs,
    });

    return res.json({
      token,
      user,
      state: getScopedStateForUser(user),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.sessionToken) {
      activeSessions.delete(req.sessionToken);
    }
    return res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.currentUser!;
    return res.json({
      user,
      state: getScopedStateForUser(user),
    });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({ error: 'Please provide your registered institutional email address.' });
    }
    const user = dbStorage.erp.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!user) {
      return res.status(404).json({ error: 'No active account found with that email address.' });
    }
    const resetCode = `NSA-${Math.floor(100000 + Math.random() * 900000)}`;
    const cred = dbStorage.credentials[user.id] || createCredential(user.id, 'Northstar@2026');
    cred.resetToken = resetCode;
    cred.resetExpiresAt = Date.now() + 1000 * 60 * 15;
    dbStorage.credentials[user.id] = cred;
    saveDatabase();

    return res.json({
      message: 'Verification token generated for password reset.',
      demoResetToken: resetCode,
      email: user.email,
    });
  });

  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const { email, resetToken, newPassword } = req.body || {};
    if (!email || !resetToken || !newPassword) {
      return res.status(400).json({ error: 'Email, verification token, and new password are required.' });
    }
    if (!passwordMeetsRequirements(String(newPassword))) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
    }
    const user = dbStorage.erp.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    const cred = dbStorage.credentials[user.id];
    if (!cred || !cred.resetToken || cred.resetToken !== String(resetToken).trim()) {
      return res.status(400).json({ error: 'Invalid password reset verification token.' });
    }
    if (cred.resetExpiresAt && Date.now() > cred.resetExpiresAt) {
      return res.status(400).json({ error: 'Reset verification token has expired. Please request a new one.' });
    }

    dbStorage.credentials[user.id] = createCredential(user.id, String(newPassword));
    addAuditLog(user, 'Completed Password Reset', 'Security', user.email, 'User reset account password via token workflow.');
    saveDatabase();
    return res.json({ success: true, message: 'Password has been reset. You may now sign in.' });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.currentUser!;
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (!passwordMeetsRequirements(String(newPassword))) {
      return res.status(400).json({ error: 'New password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
    }
    const cred = dbStorage.credentials[user.id];
    if (!cred || hashPassword(String(currentPassword), cred.salt) !== cred.passwordHash) {
      return res.status(400).json({ error: 'Current password verification failed.' });
    }
    dbStorage.credentials[user.id] = createCredential(user.id, String(newPassword));
    addAuditLog(user, 'Changed Account Password', 'Security', user.email, 'Authenticated password update completed.');
    saveDatabase();
    return res.json({ success: true, message: 'Password updated securely.' });
  });

  // --- UNIFIED MUTATION ENDPOINT WITH STRICT RBAC & DATA INTEGRITY ---
  app.post('/api/mutate', requireAuth, (req: AuthedRequest, res: Response) => {
    const actor = req.currentUser!;
    const { action, payload } = req.body || {};
    const erp = dbStorage.erp;

    if (
      actor.role === 'Admin' &&
      !actor.permissions?.some((permission) => permission !== 'VIEW_REPORTS')
    ) {
      return res.status(403).json({ error: 'This administrator account has report-only access.' });
    }

    try {
      switch (action) {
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
          } = payload;

          if (!fullName || !email || !username || !role) {
            return res.status(400).json({ error: 'Full name, email, username, and role are required.' });
          }
          if (!['Student', 'Teacher', 'Admin'].includes(role)) {
            return res.status(400).json({ error: 'Select a supported account role.' });
          }
          if (role === 'Admin' && !hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'You are not authorized to create administrator accounts.' });
          }
          if (!passwordMeetsRequirements(String(password || ''))) {
            return res.status(400).json({ error: 'Initial password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
          }
          const emailLower = String(email).trim().toLowerCase();
          const usernameLower = String(username).trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
            return res.status(400).json({ error: 'Enter a valid email address.' });
          }
          if (!/^[a-zA-Z0-9._-]{3,32}$/.test(usernameLower)) {
            return res.status(400).json({ error: 'Username must be 3–32 characters and contain only letters, numbers, dots, underscores, or hyphens.' });
          }
          if (erp.users.some((u) => u.email.toLowerCase() === emailLower)) {
            return res.status(400).json({ error: `Email "${email}" is already assigned to another user.` });
          }
          if (erp.users.some((u) => u.username.toLowerCase() === usernameLower)) {
            return res.status(400).json({ error: `Username "${username}" is already in use.` });
          }

          if (role === 'Student') {
            if (!studentDetails?.admissionNo || !studentDetails?.classId || !studentDetails?.sectionId) {
              return res.status(400).json({ error: 'Admission number, class, and section are required for students.' });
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

          const newUserId = `usr-${role.toLowerCase().slice(0, 3)}-${Date.now()}`;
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
            ...(role === 'Admin' ? { permissions: ['VIEW_REPORTS'] } : {}),
          };

          erp.users.push(newUser);
          dbStorage.credentials[newUserId] = createCredential(newUserId, String(password));

          if (role === 'Student' && studentDetails) {
            erp.studentProfiles.push({
              userId: newUserId,
              admissionNo: String(studentDetails.admissionNo).trim(),
              rollNo: String(studentDetails.rollNo || `${studentDetails.admissionNo.slice(-3)}`).trim(),
              dateOfBirth: studentDetails.dateOfBirth || '2010-05-01',
              gender: studentDetails.gender || 'Other',
              bloodGroup: studentDetails.bloodGroup || 'O+',
              classId: studentDetails.classId,
              sectionId: studentDetails.sectionId,
              admissionDate: studentDetails.admissionDate || nowIso.slice(0, 10),
              address: studentDetails.address || '',
              guardianName: studentDetails.guardianName || 'Guardian',
              guardianRelation: studentDetails.guardianRelation || 'Parent',
              guardianPhone: studentDetails.guardianPhone || phone || '',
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

          addAuditLog(actor, `Created ${role} Account`, 'Users & Accounts', `${newUser.fullName} (${newUser.email})`, `Provisioned active ${role} account.`);
          break;
        }

        // 2. ADMIN: UPDATE USER STATUS OR DETAILS
        case 'UPDATE_USER_STATUS': {
          if (!hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'The Manage Users permission is required to modify account statuses.' });
          }
          const { userId, status } = payload;
          const target = erp.users.find((u) => u.id === userId);
          if (!target) return res.status(404).json({ error: 'User not found.' });
          if (!['Active', 'Inactive', 'Archived'].includes(status)) {
            return res.status(400).json({ error: 'Select a supported account status.' });
          }
          if (target.role === 'Admin' && !hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'You are not authorized to manage administrator accounts.' });
          }
          if (target.id === actor.id && status !== 'Active') {
            return res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
          }
          const prev = target.status;
          target.status = status;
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
          if (target.role === 'Admin' && !hasUserManagementPermission(actor)) {
            return res.status(403).json({ error: 'You are not authorized to reset administrator passwords.' });
          }
          if (!passwordMeetsRequirements(String(newPassword || ''))) {
            return res.status(400).json({ error: 'Temporary password must be at least 8 characters and include uppercase, lowercase, and numeric characters.' });
          }
          dbStorage.credentials[target.id] = createCredential(target.id, String(newPassword));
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
          if (!name || !gradeLevel) return res.status(400).json({ error: 'Class name and grade level are required.' });
          if (erp.classes.some((c) => c.name.toLowerCase() === String(name).trim().toLowerCase())) {
            return res.status(400).json({ error: `Class "${name}" already exists.` });
          }
          const classId = `cls-${Date.now()}`;
          erp.classes.push({
            id: classId,
            name: String(name).trim(),
            gradeLevel: Number(gradeLevel),
            academicYearId: erp.schoolSettings.currentAcademicYearId,
            roomNumber: String(roomNumber || 'Main Academic Block').trim(),
            capacity: Number(capacity || 35),
            status: 'Active',
          });
          if (sectionName) {
            erp.sections.push({
              id: `sec-${Date.now()}`,
              classId,
              name: String(sectionName).trim(),
              classTeacherId: classTeacherId || 'usr-tch-1',
              capacity: Number(capacity || 30),
              room: String(roomNumber || 'Room 101').trim(),
            });
          }
          addAuditLog(actor, 'Created Academic Class', 'Academic Management', String(name), `Created class ${name} (Grade ${gradeLevel}).`);
          break;
        }

        case 'CREATE_SECTION': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { classId, name, classTeacherId, capacity, room } = payload;
          if (!classId || !name) return res.status(400).json({ error: 'Class and section name are required.' });
          if (erp.sections.some((s) => s.classId === classId && s.name.toLowerCase() === String(name).trim().toLowerCase())) {
            return res.status(400).json({ error: `Section "${name}" already exists in this class.` });
          }
          erp.sections.push({
            id: `sec-${Date.now()}`,
            classId,
            name: String(name).trim(),
            classTeacherId: classTeacherId || 'usr-tch-1',
            capacity: Number(capacity || 30),
            room: String(room || 'Assigned Room').trim(),
          });
          addAuditLog(actor, 'Created Class Section', 'Academic Management', `${classId} · ${name}`, 'Added new section to class.');
          break;
        }

        case 'CREATE_SUBJECT': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { code, name, department, maxMarks, passMarks, isElective } = payload;
          if (!code || !name) return res.status(400).json({ error: 'Subject code and name are required.' });
          if (erp.subjects.some((s) => s.code.toLowerCase() === String(code).trim().toLowerCase())) {
            return res.status(400).json({ error: `Subject code "${code}" already exists.` });
          }
          erp.subjects.push({
            id: `sub-${Date.now()}`,
            code: String(code).trim().toUpperCase(),
            name: String(name).trim(),
            department: String(department || 'General Academics').trim(),
            maxMarks: Number(maxMarks || 100),
            passMarks: Number(passMarks || 40),
            isElective: Boolean(isElective),
            status: 'Active',
          });
          addAuditLog(actor, 'Added Curriculum Subject', 'Academic Management', `${code} — ${name}`, 'Added subject to curriculum.');
          break;
        }

        case 'ASSIGN_TEACHER': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Admin permission required.' });
          const { teacherId, classId, sectionId, subjectId, scheduleSlot } = payload;
          if (!teacherId || !classId || !sectionId || !subjectId) {
            return res.status(400).json({ error: 'Teacher, class, section, and subject are required.' });
          }
          const duplicate = erp.teacherAssignments.find(
            (ta) => ta.classId === classId && ta.sectionId === sectionId && ta.subjectId === subjectId
          );
          if (duplicate) {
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
              scheduleSlot: String(scheduleSlot || 'Mon / Wed / Fri · 09:00 AM').trim(),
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
          if (!classId || !sectionId || !date || !Array.isArray(entries)) {
            return res.status(400).json({ error: 'Class, section, date, and student attendance entries are required.' });
          }

          if (actor.role === 'Teacher') {
            const isAssigned =
              erp.teacherAssignments.some((ta) => ta.teacherId === actor.id && ta.sectionId === sectionId) ||
              erp.sections.some((sec) => sec.id === sectionId && sec.classTeacherId === actor.id);
            if (!isAssigned) {
              return res.status(403).json({ error: 'You are not assigned to record attendance for this class section.' });
            }
          }

          const nowIso = new Date().toISOString();
          for (const item of entries) {
            const existing = erp.attendanceRecords.find(
              (r) => r.studentId === item.studentId && r.classId === classId && r.sectionId === sectionId && r.date === date
            );
            if (existing) {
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
          if (!title || !classId || !sectionId || !subjectId || !maxMarks) {
            return res.status(400).json({ error: 'Assessment title, class, section, subject, and maximum marks are required.' });
          }
          if (Number(maxMarks) <= 0 || Number(passMarks) < 0 || Number(passMarks) > Number(maxMarks)) {
            return res.status(400).json({ error: 'Invalid maximum or passing marks configuration.' });
          }
          const newAssessmentId = `ass-${Date.now()}`;
          erp.assessments.unshift({
            id: newAssessmentId,
            title: String(title).trim(),
            type: type || 'Quiz',
            academicYearId: erp.schoolSettings.currentAcademicYearId,
            termId: erp.academicTerms.find((t) => t.isActive)?.id || 'term-fall-2026',
            classId,
            sectionId,
            subjectId,
            maxMarks: Number(maxMarks),
            passMarks: Number(passMarks || Math.round(Number(maxMarks) * 0.4)),
            weightagePercent: 20,
            scheduledDate: scheduledDate || '2026-10-25',
            dueDate: dueDate || scheduledDate || '2026-10-25',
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
          if (!Array.isArray(marksEntries)) {
            return res.status(400).json({ error: 'Student marks entries are required.' });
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
            if (isNaN(numMarks) || numMarks < 0 || numMarks > assessment.maxMarks) {
              return res.status(400).json({
                error: `Invalid marks (${entry.obtainedMarks}) for student. Marks must be between 0 and ${assessment.maxMarks}.`,
              });
            }
            if (!erp.schoolSettings.allowDecimalMarks && !Number.isInteger(numMarks)) {
              return res.status(400).json({ error: 'School grading policy currently requires whole-number marks.' });
            }
          }

          const nowIso = new Date().toISOString();
          for (const entry of marksEntries) {
            const numMarks = Number(entry.obtainedMarks);
            const { grade } = calculateGrade(numMarks, assessment.maxMarks);
            const existing = erp.studentMarks.find(
              (m) => m.assessmentId === assessmentId && m.studentId === entry.studentId
            );
            if (existing) {
              existing.obtainedMarks = numMarks;
              existing.grade = grade;
              existing.teacherRemarks = String(entry.teacherRemarks || '');
              existing.remarksVisibleToStudent = entry.remarksVisibleToStudent !== false;
              existing.updatedBy = actor.id;
              existing.updatedAt = nowIso;
            } else {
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
            assessment.workflowStatus = 'Approved';

            const enrolled = erp.studentProfiles.filter(
              (sp) => sp.classId === assessment.classId && sp.sectionId === assessment.sectionId
            );
            for (const student of enrolled) {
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
          const nowIso = new Date().toISOString();
          erp.studentEvaluations.unshift({
            id: `eval-${Date.now()}`,
            studentId,
            teacherId: actor.id,
            subjectId: subjectId || 'sub-math',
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

          let createdCount = 0;
          for (const sp of targetStudents) {
            // Prevent duplicate challan for same student & period
            const exists = erp.feeChallans.some(
              (c) => c.studentId === sp.userId && c.feePeriod.toLowerCase() === String(feePeriod).trim().toLowerCase() && c.status !== 'Cancelled'
            );
            if (exists) continue;

            const challanId = `chl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
            const challanNo = `NSA-CHL-2026-${1010 + erp.feeChallans.length + createdCount}`;
            erp.feeChallans.unshift({
              id: challanId,
              challanNo,
              studentId: sp.userId,
              classId: sp.classId,
              sectionId: sp.sectionId,
              feeStructureId: fsObj.id,
              feePeriod: String(feePeriod).trim(),
              issueDate: new Date().toISOString().slice(0, 10),
              dueDate,
              items: [
                { id: `ci-${Date.now()}-1`, label: 'Tuition Fee', category: 'Tuition', amount: fsObj.tuitionFee },
                { id: `ci-${Date.now()}-2`, label: 'Science & Computing Lab', category: 'Lab', amount: fsObj.laboratoryFee },
                { id: `ci-${Date.now()}-3`, label: 'Library & Periodicals', category: 'Library', amount: fsObj.libraryFee },
                { id: `ci-${Date.now()}-4`, label: 'Digital Campus Infrastructure', category: 'Technology', amount: fsObj.technologyFee },
                { id: `ci-${Date.now()}-5`, label: 'Athletics & Sports', category: 'Sports', amount: fsObj.sportsFee },
              ],
              discountAmount: Number(discountAmount || 0),
              discountReason: String(discountReason || '').trim(),
              status: 'Issued',
              paymentInstructions: `Payable at ${erp.schoolSettings.bankName} (Acct: ${erp.schoolSettings.bankAccountNo}) quoting Challan No. ${challanNo}.`,
              createdBy: actor.id,
              createdAt: new Date().toISOString(),
            });
            createdCount++;
          }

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
              error: `Payment amount ($${payAmt.toFixed(2)}) exceeds the remaining challan balance ($${summary.remainingBalance.toFixed(2)}).`,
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

          const receiptNo = `NSA-RCP-2026-${String(505 + erp.payments.length).padStart(4, '0')}`;
          const isOfficeCash = normalizedMethod === 'Cash Counter';
          erp.payments.unshift({
            id: `pay-${Date.now()}`,
            receiptNo,
            challanId: challan.id,
            studentId: challan.studentId,
            amount: payAmt,
            paymentDate: paymentDate || new Date().toISOString().slice(0, 10),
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
              `Submitted $${payAmt.toFixed(2)} via ${normalizedMethod}; funds are not applied to the balance until verified.`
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
            message: `Payment of $${payAmt.toFixed(2)} recorded for Challan ${challan.challanNo}. Remaining balance: $${updatedSummary.remainingBalance.toFixed(2)}.`,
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
            `Recorded $${payAmt.toFixed(2)} via ${normalizedMethod}. New status: ${updatedSummary.computedStatus}.`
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
            `Manual transfer of $${payment.amount.toFixed(2)} ${decision === 'confirm' ? 'verified' : 'rejected'}.${payment.verificationNote ? ` Note: ${payment.verificationNote}` : ''}`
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
              error: `Payment amount ($${payAmt.toFixed(2)}) exceeds the remaining challan balance ($${summary.remainingBalance.toFixed(2)}).`,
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
          const receiptNo = `NSA-RCP-2026-${String(505 + erp.payments.length).padStart(4, '0')}`;
          erp.payments.unshift({
            id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            receiptNo,
            challanId: challan.id,
            studentId: challan.studentId,
            amount: payAmt,
            paymentDate: paymentDate || new Date().toISOString().slice(0, 10),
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
            `Recorded $${payAmt.toFixed(2)} from ${student.userId}; cash handover remains pending.`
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
            `Submitted $${handedOver.toFixed(2)} against $${amountCollected.toFixed(2)} collected.${isDiscrepancy ? ' Discrepancy flagged for office review.' : ''}`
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
            `Office recorded $${received.toFixed(2)} against $${handover.amountCollected.toFixed(2)} collected.${noteText ? ` Note: ${noteText}` : ''}`
          );
          break;
        }

        case 'CREATE_FINE': {
          if (actor.role !== 'Admin') return res.status(403).json({ error: 'Only Administrators can issue fines.' });
          const { studentId, challanId, category, reason, amount, dueDate } = payload;
          if (!studentId || !reason || !amount || Number(amount) <= 0) {
            return res.status(400).json({ error: 'Student, reason, and positive fine amount are required.' });
          }
          erp.fines.unshift({
            id: `fine-${Date.now()}`,
            studentId,
            challanId: challanId || null,
            category: category || 'Late Fee',
            reason: String(reason).trim(),
            amount: Number(amount),
            issuedDate: new Date().toISOString().slice(0, 10),
            dueDate: dueDate || '2026-11-05',
            status: 'Unpaid',
            createdBy: actor.id,
          });
          addAuditLog(actor, 'Issued Student Fine', 'Finance', `${studentId} — $${Number(amount).toFixed(2)}`, `Issued ${category} fine: ${reason}`);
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
          addAuditLog(actor, 'Waived Student Fine', 'Finance', `${fine.id} ($${fine.amount})`, `Reason: ${fine.waivedReason}`);
          break;
        }

        // 10. ANNOUNCEMENTS
        case 'CREATE_ANNOUNCEMENT': {
          if (actor.role !== 'Admin' && actor.role !== 'Teacher') {
            return res.status(403).json({ error: 'Unauthorized to publish announcements.' });
          }
          const { title, message, audienceType, targetClassId, targetSectionId, isPinned, publishDate, expiryDate, status } = payload;
          if (!title || !message) {
            return res.status(400).json({ error: 'Announcement title and message are required.' });
          }
          const effectiveAudience = actor.role === 'Teacher' ? 'Class' : audienceType || 'All';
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
            status: status || 'Published',
            publishDate: publishDate || new Date().toISOString().slice(0, 10),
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
          if (ann && !ann.readByUserIds.includes(actor.id)) {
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
          erp.notifications.forEach((n) => {
            if (n.userId === actor.id) n.isRead = true;
          });
          break;
        }

        case 'UPDATE_SCHOOL_SETTINGS': {
          if (actor.role !== 'Admin') {
            return res.status(403).json({ error: 'Only Administrators can modify school settings.' });
          }
          Object.assign(erp.schoolSettings, payload, { updatedAt: new Date().toISOString() });
          addAuditLog(actor, 'Updated Institutional Settings', 'School Settings', erp.schoolSettings.name, 'Updated school configuration and policy flags.');
          break;
        }

        default:
          return res.status(400).json({ error: `Unsupported mutation action: ${action}` });
      }

      saveDatabase();
      return res.json({
        success: true,
        state: getScopedStateForUser(actor),
      });
    } catch (err: any) {
      console.error('Mutation error:', err);
      return res.status(500).json({ error: err.message || 'Internal server error processing request.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: DEMO_MODE ? false : undefined,
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/database/**'] },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Hussain High School portal running on http://${HOST}:${PORT}`);
  });
}

startServer();
