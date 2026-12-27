import { StudentRequests } from './StudentRequests.tsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, MoreVertical, Plus, Search, UserRound, X } from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { ADMIN_ACCESS_MODULES, AdminAccessModule, AdminModuleAccess, Role, User } from '../../types/erp.ts';
import { StatusIndicator } from '../ui/PrintDocuments.tsx';
import {
  canAccessAdminModule,
  getAdminAccessSummary,
  getAdminModuleAccessLevel,
  isFullAccessAdmin,
} from '../../utils/adminPermissions.ts';

type DirectoryRole = Role;

const PAGE_SIZE = 20;
const PASSWORD_REQUIREMENTS = 'At least 8 characters, including uppercase, lowercase, and a number.';

export const UserAccountManagement: React.FC<{
  initialRole?: Role;
  autoOpenCreate?: boolean;
}> = ({ initialRole, autoOpenCreate = true }) => {
  const { state, currentUser, mutate, isMutating } = useERP();
  const canManageUsers = canAccessAdminModule(currentUser, 'users', 'manage');
  const canManageAdministrators = isFullAccessAdmin(currentUser);
  const [role, setRole] = useState<DirectoryRole>(initialRole || 'Student');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [openMenuId, setOpenMenuId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [adminFullAccess, setAdminFullAccess] = useState(false);
  const [adminModuleAccess, setAdminModuleAccess] = useState<AdminModuleAccess>({ overview: 'view' });
  const [editAdminFullAccess, setEditAdminFullAccess] = useState(false);
  const [editAdminModuleAccess, setEditAdminModuleAccess] = useState<AdminModuleAccess>({});
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [newAccount, setNewAccount] = useState({
    fullName: '',
    email: '',
    username: '',
    phone: '',
    password: '',
    confirmPassword: '',
    admissionNo: '',
    classId: '',
    sectionId: '',
    dateOfBirth: '',
    gender: '',
    guardianName: '',
    guardianPhone: '',
    employeeId: '',
    department: '',
  });
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  useEffect(() => {
    if (initialRole) {
      setRole(initialRole);
      setCreateOpen(autoOpenCreate);
    }
  }, [initialRole, autoOpenCreate]);

  const availableSections = state.sections.filter((section) => section.classId === newAccount.classId);
  const studentProfilesByUser = useMemo(
    () => new Map(state.studentProfiles.map((profile) => [profile.userId, profile])),
    [state.studentProfiles]
  );
  const teacherProfilesByUser = useMemo(
    () => new Map(state.teacherProfiles.map((profile) => [profile.userId, profile])),
    [state.teacherProfiles]
  );
  const classesById = useMemo(
    () => new Map(state.classes.map((item) => [item.id, item])),
    [state.classes]
  );
  const sectionsById = useMemo(
    () => new Map(state.sections.map((item) => [item.id, item])),
    [state.sections]
  );
  const selectedUser = state.users.find((user) => user.id === selectedId);
  const userProfile = selectedUser?.role === 'Student'
    ? studentProfilesByUser.get(selectedUser.id)
    : selectedUser?.role === 'Teacher'
      ? teacherProfilesByUser.get(selectedUser.id)
      : undefined;

  useEffect(() => {
    if (selectedUser?.role !== 'Admin') return;
    setEditAdminFullAccess(isFullAccessAdmin(selectedUser));
    const access: AdminModuleAccess = {};
    ADMIN_ACCESS_MODULES.forEach(({ id }) => {
      const level = getAdminModuleAccessLevel(selectedUser, id);
      if (level) access[id] = level;
    });
    setEditAdminModuleAccess(access);
  }, [selectedUser]);

  useEffect(() => {
    if (role === 'Admin' && !canManageAdministrators) {
      setRole('Student');
      setPage(1);
      setSelectedId('');
    }
  }, [role, canManageAdministrators]);

  const canCreateRole = (targetRole: Role) =>
    canManageUsers &&
    (targetRole === 'Admin'
      ? canManageAdministrators
      : targetRole === 'Student'
        ? canAccessAdminModule(currentUser, 'student-profiles', 'manage')
        : canAccessAdminModule(currentUser, 'teachers', 'manage'));

  const matchingUsers = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase();
    return state.users
      .filter((user) => user.role === role)
      .filter((user) => statusFilter === 'All' || user.status === statusFilter)
      .filter((user) => {
        if (!normalized) return true;
        const studentProfile = studentProfilesByUser.get(user.id);
        const teacherProfile = teacherProfilesByUser.get(user.id);
        return [
          user.fullName,
          user.id,
          user.email,
          user.username,
          studentProfile?.admissionNo,
          teacherProfile?.employeeId,
        ].some((value) => value?.toLocaleLowerCase().includes(normalized));
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [role, search, statusFilter, state.users, studentProfilesByUser, teacherProfilesByUser]);

  const totalPages = Math.max(1, Math.ceil(matchingUsers.length / PAGE_SIZE));
  const pagedUsers = matchingUsers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const startCreate = (nextRole: Role) => {
    if (
      (nextRole === 'Admin' && !canManageAdministrators) ||
      (nextRole === 'Student' && !canAccessAdminModule(currentUser, 'student-profiles', 'manage')) ||
      (nextRole === 'Teacher' && !canAccessAdminModule(currentUser, 'teachers', 'manage'))
    ) return;
    setRole(nextRole);
    setFormError('');
    setCreateOpen(true);
  };

  const changeRole = (nextRole: DirectoryRole) => {
    setRole(nextRole);
    setPage(1);
    setSearch('');
    setStatusFilter('All');
    setSelectedId('');
    setCreateOpen(false);
  };

  const passwordIsValid = (password: string) =>
    password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password);

  const verifiedSignup = role === 'Student' && state.users.some((user) =>
    user.role === 'Student' && user.emailVerifiedAt &&
    user.email.toLowerCase() === newAccount.email.trim().toLowerCase() &&
    !studentProfilesByUser.has(user.id),
  );

  const [invitation, setInvitation] = useState<{ email: string; role: Role; approved?: boolean; demoLink?: string }>();
  const inviteEmail = newAccount.email.trim().toLowerCase();
  const currentInvite = invitation?.email === inviteEmail && invitation.role === role ? invitation : undefined;

  const requestVerification = async () => {
    setFormError('');
    const result = await mutate('REQUEST_ACCOUNT_EMAIL', { role, email: inviteEmail });
    if (!result.ok) return setFormError(result.error || 'Could not send an invitation.');
    setInvitation({ email: inviteEmail, role, approved: result.approved, demoLink: result.demoLink });
  };

  const submitNewAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!canManageUsers || (role === 'Admin' && !canManageAdministrators)) {
      setFormError('You do not have permission to create this account.');
      return;
    }
    if (
      (role === 'Student' && !canAccessAdminModule(currentUser, 'student-profiles', 'manage')) ||
      (role === 'Teacher' && !canAccessAdminModule(currentUser, 'teachers', 'manage'))
    ) {
      setFormError('Manage access to the matching module is required to create this account.');
      return;
    }
    if (role === 'Admin' && !adminFullAccess && Object.keys(adminModuleAccess).length === 0) {
      setFormError('Select at least one module access level for the administrator account.');
      return;
    }
    if (!verifiedSignup && !passwordIsValid(newAccount.password)) {
      setFormError(PASSWORD_REQUIREMENTS);
      return;
    }
    if (!verifiedSignup && newAccount.password !== newAccount.confirmPassword) {
      setFormError('The password and confirmation do not match.');
      return;
    }

    const result = await mutate('CREATE_USER', {
      role,
      fullName: newAccount.fullName,
      email: newAccount.email,
      username: newAccount.username,
      phone: newAccount.phone,
      password: newAccount.password,
      fullAccess: role === 'Admin' ? adminFullAccess : undefined,
      moduleAccess: role === 'Admin' && !adminFullAccess ? adminModuleAccess : undefined,
      studentDetails: role === 'Student'
        ? {
            admissionNo: newAccount.admissionNo,
            classId: newAccount.classId,
            sectionId: newAccount.sectionId,
            dateOfBirth: newAccount.dateOfBirth,
            gender: newAccount.gender,
            guardianName: newAccount.guardianName,
            guardianPhone: newAccount.guardianPhone,
          }
        : undefined,
      teacherDetails: role === 'Teacher'
        ? { employeeId: newAccount.employeeId, department: newAccount.department }
        : undefined,
    }, verifiedSignup ? 'Student enrolled' : `${role} Account Created`);
    if (result.ok) {
      setCreateOpen(false);
      setInvitation(undefined);
      setNewAccount((previous) => ({
        ...previous,
        fullName: '',
        email: '',
        username: '',
        phone: '',
        password: '',
        confirmPassword: '',
        admissionNo: '',
        classId: '',
        sectionId: '',
        dateOfBirth: '',
        gender: '',
        guardianName: '',
        guardianPhone: '',
        employeeId: '',
        department: '',
      }));
      setRole(role);
      setAdminFullAccess(false);
      setAdminModuleAccess({ overview: 'view' });
    }
  };

  const saveAdminPermissions = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!selectedUser || selectedUser.role !== 'Admin' || !canManageAdministrators) {
      setFormError('Only a full-access administrator can change administrator permissions.');
      return;
    }
    if (selectedUser.id === currentUser?.id) {
      setFormError('You cannot change your own administrator permissions.');
      return;
    }
    if (!editAdminFullAccess && Object.keys(editAdminModuleAccess).length === 0) {
      setFormError('Select at least one module access level.');
      return;
    }
    setSavingPermissions(true);
    const result = await mutate('UPDATE_ADMIN_PERMISSIONS', {
      userId: selectedUser.id,
      fullAccess: editAdminFullAccess,
      moduleAccess: editAdminFullAccess ? undefined : editAdminModuleAccess,
    }, 'Administrator Access Updated');
    setSavingPermissions(false);
    if (result.ok) setFormError('');
  };

  const submitPasswordReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!selectedUser || selectedUser.id === currentUser?.id) {
      setFormError('Use Account Security to change your own password.');
      return;
    }
    if (selectedUser.role === 'Admin' && !canManageAdministrators) {
      setFormError('You do not have permission to manage administrator accounts.');
      return;
    }
    if (!passwordIsValid(resetPassword)) {
      setFormError(PASSWORD_REQUIREMENTS);
      return;
    }
    if (resetPassword !== confirmResetPassword) {
      setFormError('The temporary password and confirmation do not match.');
      return;
    }
    const result = await mutate('ADMIN_RESET_USER_PASSWORD', {
      userId: selectedUser.id,
      newPassword: resetPassword,
    }, 'Temporary Password Set');
    if (result.ok) {
      setResetPassword('');
      setConfirmResetPassword('');
      setShowResetPassword(false);
    }
  };

  const updateStatus = async (user: User) => {
    if (user.id === currentUser?.id) return;
    if (user.role === 'Admin' && !canManageAdministrators) return;
    const nextStatus = user.status === 'Active' ? 'Inactive' : 'Active';
    if (!window.confirm(`${nextStatus === 'Inactive' ? 'Deactivate' : 'Activate'} ${user.fullName}'s account?`)) return;
    await mutate('UPDATE_USER_STATUS', { userId: user.id, status: nextStatus }, 'Account Status Updated');
  };

  const setField = (field: keyof typeof newAccount, value: string) =>
    setNewAccount((previous) => ({ ...previous, [field]: value }));
  const setModuleAccessLevel = (
    setter: React.Dispatch<React.SetStateAction<AdminModuleAccess>>,
    module: AdminAccessModule,
    level: string
  ) => {
    setter((previous) => {
      const next = { ...previous };
      if (level === 'view' || level === 'manage') next[module] = level;
      else delete next[module];
      return next;
    });
  };

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white';

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">User &amp; Account Management</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search accounts, review role-specific details, and manage access securely.
          </p>
        </div>
        {canCreateRole(role) && (
          <button
            type="button"
            onClick={() => startCreate(role)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e5b48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174a3b] focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <Plus className="h-4 w-4" /> Add {role === 'Admin' ? 'Administrator' : role}
          </button>
        )}
      </header>

      {canManageAdministrators && !initialRole && <StudentRequests />}
      {!canManageUsers && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Your account can view this directory but does not have Manage access to User Accounts.
        </div>
      )}

      <div className="ui-panel overflow-hidden">
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 p-2 dark:border-slate-800">
          {(canManageAdministrators
            ? ['Student', 'Teacher', 'Admin'] as DirectoryRole[]
            : ['Student', 'Teacher'] as DirectoryRole[]
          ).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => changeRole(item)}
              className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium ${
                role === item
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item === 'Admin' ? 'Administrators' : `${item}s`}
              <span className="ml-2 text-xs opacity-70">
                {state.users.filter((user) => user.role === item).length}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row dark:border-slate-800">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder={`Search ${role === 'Admin' ? 'administrators' : `${role.toLowerCase()}s`} by name, ID, username, or email`}
              aria-label="Search accounts"
              className={`${inputClass} pl-9`}
            />
          </label>
          <select
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
            aria-label="Filter by account status"
            className={`${inputClass} sm:w-44`}
          >
            <option>All</option>
            <option>Active</option>
            <option>Inactive</option>
            <option>Archived</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Name / ID</th>
                <th className="px-4 py-3 font-semibold">Username / Email</th>
                <th className="px-4 py-3 font-semibold">{role === 'Student' ? 'Class' : role === 'Teacher' ? 'Department' : 'Access'}</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedUsers.map((user) => {
                const student = studentProfilesByUser.get(user.id);
                const teacher = teacherProfilesByUser.get(user.id);
                const schoolClass = student ? classesById.get(student.classId) : undefined;
                const section = student ? sectionsById.get(student.sectionId) : undefined;
                return (
                  <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{user.fullName}</div>
                      <div className="mt-0.5 font-mono text-xs text-slate-500">
                        {student?.admissionNo || teacher?.employeeId || user.id}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{user.username}</div>
                      <div className="text-xs text-slate-500">{user.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {role === 'Student'
                        ? [schoolClass?.name, section?.name].filter(Boolean).join(' · ') || 'Not assigned'
                        : role === 'Teacher'
                          ? teacher?.department || 'Not specified'
                          : getAdminAccessSummary(user)}
                    </td>
                    <td className="px-4 py-3"><StatusIndicator status={user.status} /></td>
                    <td className="relative px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setSelectedId(user.id); setFormError(''); }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenMenuId((open) => open === user.id ? '' : user.id)}
                          aria-label={`More actions for ${user.fullName}`}
                          aria-expanded={openMenuId === user.id}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                      {openMenuId === user.id && (
                        <div className="absolute right-4 top-12 z-20 w-48 rounded-lg border border-slate-200 bg-white p-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900">
                          <button type="button" onClick={() => { setSelectedId(user.id); setFormError(''); setOpenMenuId(''); }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">View account details</button>
                          {canManageUsers && user.id !== currentUser?.id && (user.role !== 'Admin' || canManageAdministrators) && (
                            <>
                              <button type="button" onClick={() => { setSelectedId(user.id); setFormError(''); setOpenMenuId(''); }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Set temporary password</button>
                              <button type="button" onClick={() => { void updateStatus(user); setOpenMenuId(''); }} className="w-full rounded-md px-3 py-2 text-left text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">{user.status === 'Active' ? 'Deactivate account' : 'Activate account'}</button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {pagedUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-sm text-slate-500">
                    No {role.toLowerCase()} accounts match your search and filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
          <span className="text-slate-500">Showing {matchingUsers.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, matchingUsers.length)} of {matchingUsers.length}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">Previous</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">Next</button>
          </div>
        </footer>
      </div>

      {selectedUser && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedId('');
        }}>
          <aside role="dialog" aria-modal="true" aria-labelledby="account-details-title" className="h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-blue-50 p-2.5 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><UserRound className="h-5 w-5" /></span>
                <div>
                  <h2 id="account-details-title" className="text-lg font-bold text-slate-900 dark:text-white">Account details</h2>
                  <p className="text-sm text-slate-500">{selectedUser.role}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId('')} aria-label="Close details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
            </div>
            <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60 sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Full name</dt><dd className="mt-1 font-medium">{selectedUser.fullName}</dd></div>
              <div><dt className="text-xs text-slate-500">Account ID</dt><dd className="mt-1 font-mono">{selectedUser.id}</dd></div>
              <div><dt className="text-xs text-slate-500">Username</dt><dd className="mt-1">{selectedUser.username}</dd></div>
              <div><dt className="text-xs text-slate-500">Email</dt><dd className="mt-1 break-all">{selectedUser.email}</dd></div>
              <div><dt className="text-xs text-slate-500">Phone</dt><dd className="mt-1">{selectedUser.phone || 'Not provided'}</dd></div>
              <div><dt className="text-xs text-slate-500">Status</dt><dd className="mt-1"><StatusIndicator status={selectedUser.status} /></dd></div>
              {selectedUser.role === 'Student' && userProfile && 'admissionNo' in userProfile && (
                <>
                  <div><dt className="text-xs text-slate-500">Admission number</dt><dd className="mt-1">{userProfile.admissionNo}</dd></div>
                  <div><dt className="text-xs text-slate-500">Guardian</dt><dd className="mt-1">{userProfile.guardianName} · {userProfile.guardianPhone}</dd></div>
                </>
              )}
              {selectedUser.role === 'Teacher' && userProfile && 'employeeId' in userProfile && (
                <>
                  <div><dt className="text-xs text-slate-500">Employee ID</dt><dd className="mt-1">{userProfile.employeeId}</dd></div>
                  <div><dt className="text-xs text-slate-500">Department</dt><dd className="mt-1">{userProfile.department}</dd></div>
                </>
              )}
              {selectedUser.role === 'Admin' && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Module access</dt><dd className="mt-1">{getAdminAccessSummary(selectedUser)}</dd></div>}
            </dl>

            {formError && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}

            <div className="mt-6 space-y-4">
              {selectedUser.role === 'Admin' && canManageAdministrators && selectedUser.id !== currentUser?.id && (
                <form onSubmit={saveAdminPermissions} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div>
                    <h3 className="font-semibold">Administrator module access</h3>
                    <p className="mt-1 text-xs text-slate-500">Choose whether this account can view or manage each module. Saving closes its active sessions; the account must sign in again.</p>
                  </div>
                  <label className="flex items-start gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={editAdminFullAccess}
                      onChange={(event) => {
                        const fullAccess = event.target.checked;
                        setEditAdminFullAccess(fullAccess);
                        if (!fullAccess && isFullAccessAdmin(selectedUser)) {
                          setEditAdminModuleAccess({ overview: 'view' });
                        }
                      }}
                      className="mt-0.5 accent-[#1e5b48]"
                    />
                    <span>Full access to all modules</span>
                  </label>
                  {!editAdminFullAccess && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ADMIN_ACCESS_MODULES.map(({ id, label }) => (
                        <label key={id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                          <span>{label}</span>
                          <select
                            aria-label={`${label} access level`}
                            value={editAdminModuleAccess[id] || ''}
                            onChange={(event) => setModuleAccessLevel(setEditAdminModuleAccess, id, event.target.value)}
                            className={`${inputClass} w-28 py-1.5`}
                          >
                            <option value="">No access</option>
                            <option value="view">View</option>
                            <option value="manage">Manage</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                  <button type="submit" disabled={savingPermissions} className="w-full rounded-lg bg-[#1e5b48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174a3b] disabled:opacity-50">
                    {savingPermissions ? 'Saving access…' : 'Save module access'}
                  </button>
                </form>
              )}

              {canManageUsers && selectedUser.id !== currentUser?.id && (
                <button type="button" onClick={() => updateStatus(selectedUser)} disabled={selectedUser.role === 'Admin' && !canManageAdministrators} className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  {selectedUser.status === 'Active' ? 'Deactivate account' : 'Activate account'}
                </button>
              )}

              {canManageUsers && selectedUser.id !== currentUser?.id && (selectedUser.role !== 'Admin' || canManageAdministrators) && (
                <form onSubmit={submitPasswordReset} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div>
                    <h3 className="font-semibold">Set temporary password</h3>
                    <p className="mt-1 text-xs text-slate-500">The current password is never shown. Share the new temporary password securely with the account holder.</p>
                  </div>
                  <label className="block text-xs font-medium">Temporary password
                    <span className="relative mt-1 block">
                      <input required minLength={8} autoComplete="new-password" type={showResetPassword ? 'text' : 'password'} value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} className={`${inputClass} pr-10`} />
                      <button type="button" onClick={() => setShowResetPassword((visible) => !visible)} aria-label={showResetPassword ? 'Hide temporary password' : 'Show temporary password'} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500">{showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                    </span>
                  </label>
                  <label className="block text-xs font-medium">Confirm temporary password
                    <input required minLength={8} autoComplete="new-password" type={showResetPassword ? 'text' : 'password'} value={confirmResetPassword} onChange={(event) => setConfirmResetPassword(event.target.value)} className={`${inputClass} mt-1`} />
                  </label>
                  <p className="text-xs text-slate-500">{PASSWORD_REQUIREMENTS}</p>
                  <button type="submit" className="w-full rounded-lg bg-[#1e5b48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174a3b]">Set temporary password</button>
                </form>
              )}
            </div>
          </aside>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCreateOpen(false);
        }}>
          <form onSubmit={submitNewAccount} className="my-auto max-h-[95vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7" role="dialog" aria-modal="true" aria-labelledby="create-account-title">
            <div className="flex items-start justify-between">
              <div>
                <h2 id="create-account-title" className="text-lg font-bold">Add {role === 'Admin' ? 'Administrator' : role}</h2>
                <p className="mt-1 text-sm text-slate-500">New account passwords are stored only as salted hashes.</p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close account form" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
            </div>

            {role !== 'Admin' && (
              <label className="block text-sm font-medium">Account type
                <select value={role} onChange={(event) => { setRole(event.target.value as Role); setFormError(''); }} className={`${inputClass} mt-1`}>
                  <option value="Student">Student</option>
                  <option value="Teacher">Teacher</option>
                </select>
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Full name<input required value={newAccount.fullName} onChange={(event) => setField('fullName', event.target.value)} className={`${inputClass} mt-1`} /></label>
              <label className="block text-sm font-medium">Email<input required type="email" value={newAccount.email} onChange={(event) => setField('email', event.target.value)} className={`${inputClass} mt-1`} /></label>
              {!verifiedSignup && (
                <div className="sm:col-span-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
                  <p role="status" className="text-xs leading-relaxed">
                    {currentInvite?.approved ? 'Email confirmed. Create this account within 30 minutes of confirmation.'
                      : currentInvite ? 'Ask the recipient to open the link and confirm their email. Then click Create account. The link expires in 30 minutes.'
                      : 'Before creating an account, send a link to verify that the recipient owns this email address.'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <button type="button" disabled={!inviteEmail || !canCreateRole(role) || isMutating}
                      onClick={requestVerification} className="disabled:opacity-50">
                      {currentInvite ? 'Check or resend verification' : 'Send verification link'}
                    </button>
                    {currentInvite?.demoLink && <a target="_blank" rel="noopener noreferrer"
                      href={new URL(currentInvite.demoLink).pathname + new URL(currentInvite.demoLink).hash}>
                      Open demo invitation
                    </a>}
                  </div>
                </div>
              )}
              {!verifiedSignup && <label className="block text-sm font-medium">Username<input required value={newAccount.username} onChange={(event) => setField('username', event.target.value)} className={`${inputClass} mt-1`} /></label>}
              <label className="block text-sm font-medium">Phone (optional)<input type="tel" value={newAccount.phone} onChange={(event) => setField('phone', event.target.value)} className={`${inputClass} mt-1`} /></label>
              {role === 'Student' && (
                <>
                  <label className="block text-sm font-medium">Admission number<input required value={newAccount.admissionNo} onChange={(event) => setField('admissionNo', event.target.value)} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-medium">Class<select required value={newAccount.classId} onChange={(event) => { setField('classId', event.target.value); setField('sectionId', ''); }} className={`${inputClass} mt-1`}><option value="">Select class</option>{state.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                  <label className="block text-sm font-medium">Section<select required value={newAccount.sectionId} onChange={(event) => setField('sectionId', event.target.value)} className={`${inputClass} mt-1`}><option value="">Select section</option>{availableSections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                  <label className="block text-sm font-medium">Date of birth<input required type="date" value={newAccount.dateOfBirth} onChange={(event) => setField('dateOfBirth', event.target.value)} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-medium">Gender<select required value={newAccount.gender} onChange={(event) => setField('gender', event.target.value)} className={`${inputClass} mt-1`}><option value="">Select gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option></select></label>
                  <label className="block text-sm font-medium">Guardian name<input required value={newAccount.guardianName} onChange={(event) => setField('guardianName', event.target.value)} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-medium sm:col-span-2">Guardian phone<input required value={newAccount.guardianPhone} onChange={(event) => setField('guardianPhone', event.target.value)} className={`${inputClass} mt-1`} /></label>
                </>
              )}
              {role === 'Teacher' && (
                <>
                  <label className="block text-sm font-medium">Employee ID<input required value={newAccount.employeeId} onChange={(event) => setField('employeeId', event.target.value)} className={`${inputClass} mt-1`} /></label>
                  <label className="block text-sm font-medium">Department<input required value={newAccount.department} onChange={(event) => setField('department', event.target.value)} className={`${inputClass} mt-1`} /></label>
                </>
              )}
              {role === 'Admin' && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700 sm:col-span-2">
                  <div>
                    <h3 className="text-sm font-semibold">Administrator module access</h3>
                    <p className="mt-1 text-xs text-slate-500">Grant only the modules this administrator needs.</p>
                  </div>
                  <label className="flex items-start gap-2 text-sm font-medium">
                    <input type="checkbox" checked={adminFullAccess} onChange={(event) => setAdminFullAccess(event.target.checked)} className="mt-0.5 accent-[#1e5b48]" />
                    <span>Full access to all modules</span>
                  </label>
                  {!adminFullAccess && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ADMIN_ACCESS_MODULES.map(({ id, label }) => (
                        <label key={id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                          <span>{label}</span>
                          <select
                            aria-label={`${label} access level`}
                            value={adminModuleAccess[id] || ''}
                            onChange={(event) => setModuleAccessLevel(setAdminModuleAccess, id, event.target.value)}
                            className={`${inputClass} w-28 py-1.5`}
                          >
                            <option value="">No access</option>
                            <option value="view">View</option>
                            <option value="manage">Manage</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!verifiedSignup && <>
              <label className="block text-sm font-medium">Initial password
                <span className="relative mt-1 block">
                  <input required minLength={8} autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={newAccount.password} onChange={(event) => setField('password', event.target.value)} className={`${inputClass} pr-10`} />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                </span>
              </label>
              <label className="block text-sm font-medium">Confirm password<input required minLength={8} autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={newAccount.confirmPassword} onChange={(event) => setField('confirmPassword', event.target.value)} className={`${inputClass} mt-1`} /></label>
              </>}
            </div>
            <p className="text-xs text-slate-500">{verifiedSignup ? 'This student already verified their email. Saving will enroll them using their existing sign-in.' : PASSWORD_REQUIREMENTS}{role === 'Admin' && ' You can adjust this administrator’s access later from account details.'}</p>
            {formError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}
            <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold dark:border-slate-700">Cancel</button>
              <button type="submit" disabled={isMutating || !canCreateRole(role)} className="rounded-lg bg-[#1e5b48] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#174a3b] disabled:opacity-50">{verifiedSignup ? 'Enroll student' : 'Create account'}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
