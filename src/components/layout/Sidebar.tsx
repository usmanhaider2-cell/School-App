import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarCheck,
  Award,
  DollarSign,
  UserCheck,
  MessageSquare,
  Megaphone,
  Bell,
  FileSpreadsheet,
  ShieldAlert,
  Settings,
  Lock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
  LogOut,
  X,
} from 'lucide-react';
import { AureviaMark } from '../ui/AureviaMark.tsx';
import { AcademicYear, Role } from '../../types/erp.ts';

export type NavGroupKey = 'OVERVIEW' | 'ACADEMICS' | 'FINANCE' | 'ADMINISTRATION';

export interface SidebarNavItem {
  id: string;
  label: string;
  group: NavGroupKey;
  icon: React.FC<{ className?: string }>;
  badgeCount?: number;
}

export const SIDEBAR_GROUPS: Array<{ key: NavGroupKey; title: string }> = [
  { key: 'OVERVIEW', title: 'Overview' },
  { key: 'ACADEMICS', title: 'Academics' },
  { key: 'FINANCE', title: 'Finance' },
  { key: 'ADMINISTRATION', title: 'Administration' },
];

export const ADMIN_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', group: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'notifications', label: 'Notifications', group: 'OVERVIEW', icon: Bell },
  { id: 'announcements', label: 'Announcements', group: 'OVERVIEW', icon: Megaphone },
  { id: 'student-profiles', label: 'Student Profiles', group: 'ACADEMICS', icon: UserCheck },
  { id: 'academics', label: 'Classes & Subjects', group: 'ACADEMICS', icon: BookOpen },
  { id: 'attendance', label: 'Attendance', group: 'ACADEMICS', icon: CalendarCheck },
  { id: 'exams', label: 'Exams & Results', group: 'ACADEMICS', icon: Award },
  { id: 'finance', label: 'Fees & Payments', group: 'FINANCE', icon: DollarSign },
  { id: 'reports', label: 'Reports & Exports', group: 'FINANCE', icon: FileSpreadsheet },
  { id: 'users', label: 'Students & Teachers', group: 'ADMINISTRATION', icon: Users },
  { id: 'feedback', label: 'Feedback', group: 'ADMINISTRATION', icon: MessageSquare },
  { id: 'audit', label: 'Activity History', group: 'ADMINISTRATION', icon: ShieldAlert },
  { id: 'school-settings', label: 'School Settings', group: 'ADMINISTRATION', icon: Settings },
  { id: 'security', label: 'Account Security', group: 'ADMINISTRATION', icon: Lock },
];

export const TEACHER_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', group: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'notifications', label: 'Notifications', group: 'OVERVIEW', icon: Bell },
  { id: 'announcements', label: 'Announcements', group: 'OVERVIEW', icon: Megaphone },
  { id: 'my-classes', label: 'My Classes', group: 'ACADEMICS', icon: Users },
  { id: 'attendance', label: 'Take Attendance', group: 'ACADEMICS', icon: CalendarCheck },
  { id: 'assessments', label: 'Assignments & Quizzes', group: 'ACADEMICS', icon: BookOpen },
  { id: 'marks', label: 'Enter Marks', group: 'ACADEMICS', icon: Award },
  { id: 'evaluations', label: 'Student Remarks', group: 'ACADEMICS', icon: UserCheck },
  { id: 'fee-standing', label: 'Class Fee Status', group: 'FINANCE', icon: DollarSign },
  { id: 'security', label: 'Account Security', group: 'ADMINISTRATION', icon: Lock },
];

export const STUDENT_NAV: SidebarNavItem[] = [
  { id: 'overview', label: 'Dashboard', group: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'notifications', label: 'Notifications', group: 'OVERVIEW', icon: Bell },
  { id: 'announcements', label: 'Announcements', group: 'OVERVIEW', icon: Megaphone },
  { id: 'results', label: 'Marks & Results', group: 'ACADEMICS', icon: Award },
  { id: 'attendance', label: 'My Attendance', group: 'ACADEMICS', icon: CalendarCheck },
  { id: 'assignments', label: 'Assignments & Exams', group: 'ACADEMICS', icon: BookOpen },
  { id: 'challans', label: 'Fee Challans', group: 'FINANCE', icon: DollarSign },
  { id: 'payments', label: 'Payment Receipts', group: 'FINANCE', icon: FileSpreadsheet },
  { id: 'fines', label: 'Fines & Dues', group: 'FINANCE', icon: ShieldAlert },
  { id: 'profile', label: 'My Profile', group: 'ADMINISTRATION', icon: UserCheck },
  { id: 'feedback', label: 'Send Feedback', group: 'ADMINISTRATION', icon: MessageSquare },
  { id: 'settings', label: 'Password & Security', group: 'ADMINISTRATION', icon: Lock },
];

export function getRoleNavigationItems(
  role: Role,
  badges?: {
    unreadNotifications?: number;
    pendingApprovals?: number;
    openFeedback?: number;
  }
): SidebarNavItem[] {
  const base =
    role === 'Admin' ? ADMIN_NAV : role === 'Teacher' ? TEACHER_NAV : STUDENT_NAV;

  return base.map((item) => {
    if (
      item.id === 'notifications' &&
      badges?.unreadNotifications &&
      badges.unreadNotifications > 0
    ) {
      return { ...item, badgeCount: badges.unreadNotifications };
    }
    if (item.id === 'exams' && badges?.pendingApprovals && badges.pendingApprovals > 0) {
      return { ...item, badgeCount: badges.pendingApprovals };
    }
    if (item.id === 'feedback' && badges?.openFeedback && badges.openFeedback > 0) {
      return { ...item, badgeCount: badges.openFeedback };
    }
    return item;
  });
}

interface SidebarProps {
  schoolName: string;
  schoolCode: string;
  userRole: Role;
  userFullName: string;
  userEmail: string;
  academicYears: AcademicYear[];
  currentAcademicYear?: AcademicYear;
  onAcademicYearChange: (yearId: string) => void;
  navItems?: SidebarNavItem[];
  unreadNotificationsCount?: number;
  pendingApprovalsCount?: number;
  openFeedbackCount?: number;
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  schoolName,
  schoolCode,
  userRole,
  userFullName,
  userEmail,
  academicYears,
  currentAcademicYear,
  onAcademicYearChange,
  navItems,
  unreadNotificationsCount = 0,
  pendingApprovalsCount = 0,
  openFeedbackCount = 0,
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
}) => {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<NavGroupKey, boolean>>({
    OVERVIEW: false,
    ACADEMICS: false,
    FINANCE: false,
    ADMINISTRATION: false,
  });

  const resolvedNavItems = useMemo(() => {
    if (navItems && navItems.length > 0) return navItems;
    return getRoleNavigationItems(userRole, {
      unreadNotifications: unreadNotificationsCount,
      pendingApprovals: pendingApprovalsCount,
      openFeedback: openFeedbackCount,
    });
  }, [
    navItems,
    userRole,
    unreadNotificationsCount,
    pendingApprovalsCount,
    openFeedbackCount,
  ]);

  const toggleGroup = (key: NavGroupKey) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const securityTabId = userRole === 'Student' ? 'settings' : 'security';

  const renderNavigationGroups = (isMobileDrawer: boolean) => {
    const isIconRail = !isMobileDrawer && collapsed;

    return (
      <nav
        aria-label={`${userRole} Workspace Navigation`}
        className="flex-1 px-3 py-3 space-y-4 overflow-y-auto"
      >
        {SIDEBAR_GROUPS.map(({ key, title }) => {
          const groupItems = resolvedNavItems.filter((item) => item.group === key);
          if (groupItems.length === 0) return null;

          const isGroupCollapsed = !isIconRail && collapsedGroups[key];

          return (
            <div key={key} className="space-y-1">
              {!isIconRail ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(key)}
                  aria-expanded={!isGroupCollapsed}
                  className="w-full px-2.5 pb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-interactive-blue)] rounded"
                >
                  <span>{title}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      isGroupCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-white/10 mx-2 my-1.5" />
              )}

              {!isGroupCollapsed &&
                groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <div key={item.id} className="relative group">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id);
                          if (isMobileDrawer) {
                            onCloseMobile();
                          }
                        }}
                        className={`w-full min-h-[40px] flex items-center ${
                          isIconRail ? 'justify-center px-2' : 'justify-between px-3'
                        } gap-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                          active
                            ? 'bg-[var(--color-interactive-blue)] text-white font-semibold shadow-xs'
                            : 'text-slate-300 hover:bg-white/[0.08] hover:text-white font-medium'
                        }`}
                        aria-current={active ? 'page' : undefined}
                        title={isIconRail ? item.label : undefined}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          {!isIconRail && <span className="truncate">{item.label}</span>}
                        </div>

                        {!isIconRail && item.badgeCount && item.badgeCount > 0 ? (
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              active
                                ? 'text-white font-bold'
                                : 'text-blue-300 font-semibold'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        ) : null}

                        {isIconRail && item.badgeCount && item.badgeCount > 0 ? (
                          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-xs bg-[var(--color-interactive-blue)] ring-2 ring-[var(--color-brand-navy)]" />
                        ) : null}
                      </button>

                      {/* Accessible Floating Tooltip when Desktop Sidebar is Collapsed */}
                      {isIconRail && (
                        <div
                          role="tooltip"
                          className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-lg border border-slate-700 z-50"
                        >
                          <div className="text-[10px] uppercase tracking-wider text-slate-400">
                            {title}
                          </div>
                          <div>
                            {item.label}
                            {item.badgeCount ? ` · ${item.badgeCount}` : ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          );
        })}
      </nav>
    );
  };

  const renderUserProfileArea = (isMobileDrawer: boolean) => {
    const isIconRail = !isMobileDrawer && collapsed;

    return (
      <div className="p-3 border-t border-white/10 space-y-2 bg-black/15">
        {!isIconRail ? (
          <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/10 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--color-interactive-blue)] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {userFullName.charAt(0) || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{userFullName}</div>
                <div className="text-[11px] text-slate-300 truncate font-mono">{userEmail}</div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-white/10 text-[11px]">
              <span className="text-blue-200/90 font-medium">{userRole} Account</span>
              <button
                type="button"
                onClick={() => {
                  onSelectTab(securityTabId);
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded"
                title="Account & Security Settings"
              >
                <Lock className="w-3 h-3" />
                <span>Security</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => onSelectTab(securityTabId)}
              className="w-9 h-9 rounded-xl bg-[var(--color-interactive-blue)] text-white flex items-center justify-center text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              title={`${userFullName} (${userRole}) — Account Security`}
            >
              {userFullName.charAt(0) || 'U'}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onLogout}
          className={`w-full min-h-[40px] flex items-center ${
            isIconRail ? 'justify-center px-2' : 'justify-start px-3'
          } gap-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-red-500/20 hover:text-red-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400`}
          title={isIconRail ? 'Sign Out' : undefined}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!isIconRail && <span>Sign Out</span>}
        </button>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Persistent Collapsible Sidebar (248px expanded / 72px icon rail) */}
      <aside
        aria-label="Primary Institutional Sidebar"
        className={`hidden lg:flex flex-col bg-[var(--color-brand-navy)] text-slate-200 border-r border-slate-800/80 transition-all duration-200 shrink-0 no-print select-none ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        {/* Branding Section */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3 overflow-hidden">
            <AureviaMark size="sm" variant="light" />
            {!collapsed && (
              <div className="truncate">
                <div className="text-sm font-bold tracking-tight text-white truncate">
                  {schoolName}
                </div>
                <div className="text-[11px] text-blue-200/80 truncate">
                  {userRole} Workspace · {schoolCode}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Academic Session Selector */}
        {!collapsed && (
          <div className="px-3.5 pt-3.5 pb-1">
            <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                <span className="text-[11px] text-slate-300 truncate">Academic Session</span>
              </div>
              {userRole === 'Admin' && academicYears.length > 1 ? (
                <select
                  value={currentAcademicYear?.id || ''}
                  onChange={(e) => onAcademicYearChange(e.target.value)}
                  aria-label="Academic Session Selector"
                  className="bg-transparent text-xs font-mono font-semibold text-white focus:outline-none cursor-pointer"
                >
                  {academicYears.map((ay) => (
                    <option
                      key={ay.id}
                      value={ay.id}
                      className="bg-[var(--color-brand-navy)] text-white"
                    >
                      {ay.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-mono font-semibold text-white tabular-nums">
                  {currentAcademicYear?.name || '2026–2027'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Navigation Groups: Overview, Academics, Finance, Administration */}
        {renderNavigationGroups(false)}

        {/* User Profile Area */}
        {renderUserProfileArea(false)}
      </aside>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <aside
            aria-label="Mobile Navigation Drawer"
            className="relative w-72 max-w-[85vw] bg-[var(--color-brand-navy)] text-white flex flex-col z-10 shadow-2xl"
          >
            {/* Mobile Branding Header */}
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <AureviaMark size="sm" variant="light" />
                <div className="truncate">
                  <div className="text-sm font-bold truncate">{schoolName}</div>
                  <div className="text-[11px] text-blue-200 truncate">
                    {userRole} Portal · AY {currentAcademicYear?.name || '2026–2027'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                aria-label="Close Navigation Drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Academic Session Bar */}
            <div className="px-3.5 pt-3 pb-1">
              <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Calendar className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                  <span className="text-[11px] text-slate-300 truncate">Academic Session</span>
                </div>
                {userRole === 'Admin' && academicYears.length > 1 ? (
                  <select
                    value={currentAcademicYear?.id || ''}
                    onChange={(e) => onAcademicYearChange(e.target.value)}
                    aria-label="Mobile Academic Session Selector"
                    className="bg-transparent text-xs font-mono font-semibold text-white focus:outline-none cursor-pointer"
                  >
                    {academicYears.map((ay) => (
                      <option
                        key={ay.id}
                        value={ay.id}
                        className="bg-[var(--color-brand-navy)] text-white"
                      >
                        {ay.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-mono font-semibold text-white tabular-nums">
                    {currentAcademicYear?.name || '2026–2027'}
                  </span>
                )}
              </div>
            </div>

            {/* Mobile Navigation Groups */}
            {renderNavigationGroups(true)}

            {/* Mobile User Profile Area */}
            {renderUserProfileArea(true)}
          </aside>
        </div>
      )}
    </>
  );
};
