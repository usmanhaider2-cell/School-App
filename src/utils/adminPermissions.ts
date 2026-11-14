import {
  ADMIN_ACCESS_MODULES,
  AdminAccessModule,
  AdminModuleAccess,
  User,
} from '../types/erp.ts';

export function isFullAccessAdmin(user: Pick<User, 'role' | 'permissions'> | null | undefined): boolean {
  return user?.role === 'Admin' && user.permissions?.includes('ALL_MODULES') === true;
}

export function getAdminModuleAccessLevel(
  user: Pick<User, 'role' | 'permissions' | 'moduleAccess'> | null | undefined,
  module: AdminAccessModule
): 'view' | 'manage' | null {
  if (user?.role !== 'Admin') return null;
  if (isFullAccessAdmin(user)) return 'manage';

  if (user.moduleAccess) return user.moduleAccess[module] || null;
  if (module === 'users' && user.permissions?.includes('MANAGE_USERS')) return 'manage';
  if (
    (module === 'overview' || module === 'exams') &&
    user.permissions?.includes('VIEW_REPORTS')
  ) {
    return 'view';
  }
  return null;
}

export function canAccessAdminModule(
  user: Pick<User, 'role' | 'permissions' | 'moduleAccess'> | null | undefined,
  module: AdminAccessModule,
  requiredLevel: 'view' | 'manage' = 'view'
): boolean {
  const level = getAdminModuleAccessLevel(user, module);
  return level === 'manage' || (requiredLevel === 'view' && level === 'view');
}

export function normalizeAdminModuleAccess(value: unknown): AdminModuleAccess | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const allowedModules = new Set<string>(ADMIN_ACCESS_MODULES.map(({ id }) => id));
  const normalized: AdminModuleAccess = {};
  for (const [module, level] of Object.entries(value)) {
    if (!allowedModules.has(module) || (level !== 'view' && level !== 'manage')) {
      return null;
    }
    normalized[module as AdminAccessModule] = level;
  }
  return normalized;
}

export function getAdminAccessSummary(user: Pick<User, 'role' | 'permissions' | 'moduleAccess'>): string {
  if (isFullAccessAdmin(user)) return 'Full access';
  const granted = ADMIN_ACCESS_MODULES
    .filter(({ id }) => getAdminModuleAccessLevel(user, id))
    .map(({ id, label }) => `${label} (${getAdminModuleAccessLevel(user, id)})`);
  return granted.length ? granted.join(', ') : 'No module access';
}
