import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Settings,
  Lock,
  Search,
  Menu,
  X,
  LogOut,
  Sun,
  Moon,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronDown,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';
import { Sidebar, getRoleNavigationItems } from './Sidebar.tsx';
const AdminPortal = React.lazy(() => import('../portals/AdminPortal.tsx').then(m => ({ default: m.AdminPortal })));
const TeacherPortal = React.lazy(() => import('../portals/TeacherPortal.tsx').then(m => ({ default: m.TeacherPortal })));
const StudentPortal = React.lazy(() => import('../portals/StudentPortal.tsx').then(m => ({ default: m.StudentPortal })));
import {
  AccountProfile,
  AdminDashboard,
  StudentDashboard,
  TeacherDashboard,
} from '../portals/RoleDashboards.tsx';
import { ADMIN_ACCESS_MODULES, User } from '../../types/erp.ts';
import {
  canAccessAdminModule,
  getAdminModuleAccessLevel,
  isFullAccessAdmin,
} from '../../utils/adminPermissions.ts';

const Timetable = React.lazy(() => import('../portals/Timetable.tsx'));

type SearchResult = { label: string; sub: string; tab: string; studentId?: string };

function isAdminTabAllowed(
  tab: string,
  user: User | null
): boolean {
  if (user?.role !== 'Admin') return true;
  if (tab === 'timetable') return canAccessAdminModule(user,'academics');
  if (tab === 'create-student') {
    return canAccessAdminModule(user, 'users', 'manage') &&
      canAccessAdminModule(user, 'student-profiles', 'manage');
  }
  if (tab === 'create-teacher') {
    return canAccessAdminModule(user, 'users', 'manage') &&
      canAccessAdminModule(user, 'teachers', 'manage');
  }
  if (tab === 'finance' || tab === 'feedback' || tab === 'reports' || tab === 'audit' || tab === 'users-legacy') {
    return isFullAccessAdmin(user);
  }
  const module = ADMIN_ACCESS_MODULES.find(({ id }) => id === tab);
  return module ? canAccessAdminModule(user, module.id) : isFullAccessAdmin(user);
}

export const AppShell: React.FC = () => {
  const {
    currentUser,
    state,
    logout,
    mutate,
    darkMode,
    toggleDarkMode,
    isMutating,
    refreshSchedule,
    toasts,
    removeToast,
  } = useERP();

  const [attendanceSection, setAttendanceSection] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Global search state
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [selectedSearchIdx, setSelectedSearchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Header dropdowns
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  const unreadNotifCount = useMemo(
    () =>
      state.notifications.filter((n) => n.userId === currentUser?.id && !n.isRead).length,
    [state.notifications, currentUser?.id]
  );

  const openFeedbackCount = useMemo(() => {
    if (currentUser?.role !== 'Admin') return 0;
    return state.feedbackSubmissions.filter(
      (f) => f.status === 'Submitted' || f.status === 'Under Review'
    ).length;
  }, [state.feedbackSubmissions, currentUser?.role]);

  const navItems = useMemo(
    () =>
      getRoleNavigationItems(currentUser?.role || 'Student', {
        unreadNotifications: unreadNotifCount,
        openFeedback: openFeedbackCount,
      })
        .filter((item) => item.id !== 'fee-collection' || state.schoolSettings.teacherFeeCollectionEnabled)
        .filter((item) =>
          currentUser?.role !== 'Admin' ||
          (item.id === 'timetable' && canAccessAdminModule(currentUser,'academics')) ||
          (['documents', 'finance'].includes(item.id) && isFullAccessAdmin(currentUser)) ||
          ADMIN_ACCESS_MODULES.some(({ id }) => id === item.id && canAccessAdminModule(currentUser, id))
        ),
    [currentUser, unreadNotifCount, openFeedbackCount, state.schoolSettings.teacherFeeCollectionEnabled]
  );

  const safeActiveTab = currentUser?.role === 'Admin' && !isAdminTabAllowed(activeTab, currentUser)
    ? navItems[0]?.id || ''
    : activeTab;
  useEffect(()=>{ if(safeActiveTab!=='attendance') setAttendanceSection(''); },[safeActiveTab]);
  const scheduleReader = React.useRef(refreshSchedule);
  scheduleReader.current = refreshSchedule;
  useEffect(()=>{
    if (!currentUser || currentUser.role==='Admin' || !['overview','timetable'].includes(safeActiveTab)) return;
    const sync = () => { if (!document.hidden) void scheduleReader.current(); };
    if (safeActiveTab==='timetable') sync();
    const timer = window.setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[currentUser?.id,currentUser?.role,safeActiveTab]);
  const activeAdminModule = ADMIN_ACCESS_MODULES.find(({ id }) => id === safeActiveTab);
  const activeAdminTabIsReadOnly = Boolean(
    currentUser?.role === 'Admin' &&
    activeAdminModule &&
    getAdminModuleAccessLevel(currentUser, activeAdminModule.id) === 'view'
  );
  const disableAdminInteractions =
    activeAdminTabIsReadOnly && safeActiveTab !== 'notifications' && safeActiveTab !== 'student-profiles';
  const showNotifications = currentUser?.role !== 'Admin' ||
    canAccessAdminModule(currentUser, 'notifications');

  useEffect(() => {
    if (safeActiveTab !== activeTab) setActiveTab(safeActiveTab);
  }, [safeActiveTab, activeTab]);

  const activeNavObj =
    navItems.find((n) => n.id === safeActiveTab) ||
    (safeActiveTab === 'create-student'
      ? { label: 'Add Student' }
      : safeActiveTab === 'create-teacher'
        ? { label: 'Add Teacher' }
        : navItems[0]);

  // Keyboard shortcut Cmd+K / Ctrl+K to activate global search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchExpanded(true);
        setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if (e.key === 'Escape') {
        setSearchExpanded(false);
        setGlobalSearch('');
        setNotifPopoverOpen(false);
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
        setHelpModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Global search results scoped strictly to the user's authorized state
  const userIndex = useMemo(() => new Map(state.users.map(u => [u.id, u])), [state.users]);
  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: SearchResult[] = [];

    navItems.forEach((item) => {
      if (
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      ) {
        results.push({ label: item.label, sub: `${item.group} Module`, tab: item.id });
      }
    });

    if (currentUser?.role === 'Admin' || currentUser?.role === 'Teacher') {
      state.studentProfiles.forEach((sp) => {
        const u = userIndex.get(sp.userId);
        if (
          u?.fullName.toLowerCase().includes(q) ||
          sp.admissionNo.toLowerCase().includes(q) ||
          sp.rollNo.toLowerCase().includes(q)
        ) {
          results.push({
            label: `${u?.fullName} (${sp.admissionNo})`,
            sub: 'Student Record',
            studentId: sp.userId,
            tab: currentUser.role === 'Admin'
              ? canAccessAdminModule(currentUser, 'student-profiles')
                ? 'student-profiles'
                : canAccessAdminModule(currentUser, 'attendance')
                  ? 'attendance'
                  : canAccessAdminModule(currentUser, 'exams')
                    ? 'exams'
                    : 'overview'
              : 'my-classes',
          });
        }
      });
    }

    if (currentUser?.role === 'Admin') {
      state.teacherProfiles.forEach((tp) => {
        const u = userIndex.get(tp.userId);
        if (
          u?.fullName.toLowerCase().includes(q) ||
          tp.employeeId.toLowerCase().includes(q) ||
          tp.department.toLowerCase().includes(q)
        ) {
          results.push({
            label: `${u?.fullName} (${tp.employeeId})`,
            sub: `Faculty · ${tp.department}`,
            tab: canAccessAdminModule(currentUser, 'users')
              ? 'users'
              : canAccessAdminModule(currentUser, 'teachers')
                ? 'teachers'
                : 'academics',
          });
        }
      });
    }

    state.classes.forEach((cls) => {
      if (cls.name.toLowerCase().includes(q)) {
        results.push({
          label: cls.name,
          sub: 'Academic Class',
          tab:
            currentUser?.role === 'Admin'
              ? canAccessAdminModule(currentUser, 'academics')
                ? 'academics'
                : canAccessAdminModule(currentUser, 'attendance')
                  ? 'attendance'
                  : canAccessAdminModule(currentUser, 'exams')
                    ? 'exams'
                    : 'overview'
              : currentUser?.role === 'Teacher'
                ? 'my-classes'
                : 'overview',
        });
      }
    });

    state.feeChallans.forEach((c) => {
      if (c.challanNo.toLowerCase().includes(q) || c.feePeriod.toLowerCase().includes(q)) {
        results.push({
          label: `${c.challanNo} — ${c.feePeriod}`,
          sub: `Challan · ${c.status}`,
          tab: currentUser?.role === 'Admin' ? 'finance' : 'challans',
        });
      }
    });

    return results.slice(0, 8);
  }, [globalSearch, navItems, state, currentUser, userIndex]);

  const openSearchResult = (result: SearchResult) => {
    if (result.tab === 'student-profiles' && result.studentId) {
      setSelectedStudentId(result.studentId);
    }
    setActiveTab(result.tab);
    setGlobalSearch('');
    setSearchExpanded(false);
    setSelectedSearchIdx(0);
  };

  const recentNotifications = useMemo(
    () =>
      state.notifications
        .filter((n) => n.userId === currentUser?.id)
        .slice(0, 5),
    [state.notifications, currentUser?.id]
  );

  return (
    <div className="workspace min-h-screen bg-[var(--bg-canvas)] text-[var(--color-text-primary)] flex">
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:text-black focus:p-3" href="#workspace-main">Skip to main content</a>
      {isMutating && <div role="status" className="fixed top-3 left-1/2 z-[100] -translate-x-1/2 rounded-xl bg-[#173b31] px-4 py-2 text-sm text-white shadow-md">Saving changes…</div>}
      <Sidebar
        schoolName={state.schoolSettings.name}
        userRole={currentUser?.role || 'Student'}
        userFullName={currentUser?.fullName || 'User'}
        userEmail={currentUser?.email || ''}
        navItems={navItems}
        activeTab={safeActiveTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={logout}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="workspace-header h-16 bg-[var(--bg-surface)] border-b border-[var(--color-border-subtle)] px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30 no-print">
          {/* Left: Mobile Drawer Trigger + Breadcrumbs & Current Page Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              aria-label="Open Navigation Drawer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
              <SchoolLogo size="sm" className="h-8 w-7 rounded bg-white p-0.5" />
              <span className="font-medium text-[#475569] dark:text-slate-400 hidden sm:inline">
                {state.schoolSettings.name || 'Hussain High School'}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-medium text-[#475569] dark:text-slate-400 hidden md:inline">
                {currentUser?.role} Portal
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden md:inline">/</span>
              <span className="font-semibold text-[#0F172A] dark:text-white truncate">
                {activeNavObj?.label}
              </span>
            </div>
          </div>

          {/* Center/Right: Expandable Global Search + Notifications + Theme + Support + Profile */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Compact Search Control that Expands when Activated */}
            <div
              className={`relative min-w-0 shrink-0 transition-all duration-200 ${
                searchExpanded ? 'w-44 sm:w-64 md:w-80' : 'w-10 sm:w-44 md:w-60'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                aria-label="Search school records"
                type="text"
                value={globalSearch}
                onFocus={() => setSearchExpanded(true)}
                onBlur={() => {
                  setTimeout(() => setSearchExpanded(false), 180);
                }}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setSelectedSearchIdx(0);
                }}
                onKeyDown={(e) => {
                  if (searchResults.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedSearchIdx((prev) => (prev + 1) % searchResults.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedSearchIdx((prev) =>
                      prev - 1 < 0 ? searchResults.length - 1 : prev - 1
                    );
                  } else if (e.key === 'Enter' && searchResults[selectedSearchIdx]) {
                    e.preventDefault();
                    openSearchResult(searchResults[selectedSearchIdx]);
                  }
                }}
                placeholder="Search students, classes, or pages..."
                className="w-full min-w-0 pl-8 pr-12 max-sm:pr-0 py-1.5 text-xs bg-[#F6F8FC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[#1e5b48]"
              />
              <span className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-600 dark:text-slate-300 pointer-events-none">
                ⌘K
              </span>

              {globalSearch.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-lg overflow-hidden z-50">
                  <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-[10px] font-medium text-slate-500 flex items-center justify-between">
                    <span>Search Results</span>
                    <span className="font-mono">↑↓ to select · ↵ to open</span>
                  </div>
                  {searchResults.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-slate-500 text-center">
                      No matching records found. Try searching by name, ID, or page title.
                    </div>
                  ) : (
                    searchResults.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => openSearchResult(res)}
                        className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer ${
                          idx === selectedSearchIdx
                            ? 'bg-blue-50/80 dark:bg-slate-800 text-[#1e5b48] dark:text-blue-400'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-900 dark:text-white'
                        }`}
                      >
                        <span className="font-medium truncate">{res.label}</span>
                        <span className="text-[11px] text-slate-400 ml-2 shrink-0">{res.sub}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Help & Institutional Support Trigger */}
            <button
              onClick={() => setHelpModalOpen(true)}
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer hidden sm:inline-flex"
              aria-label="Help & Support"
              title="Help & Support"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleDarkMode}
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Dropdown */}
            {showNotifications && <div className="relative">
              <button
                onClick={() => {
                  setNotifPopoverOpen(!notifPopoverOpen);
                  setProfileMenuOpen(false);
                }}
                className="relative p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#1e5b48] text-white font-mono text-[10px] font-bold rounded-md flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {notifPopoverOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Notifications ({unreadNotifCount} unread)
                    </span>
                    <button
                      onClick={() => {
                        mutate('MARK_NOTIFICATIONS_READ', {});
                      }}
                      className="text-[11px] font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {recentNotifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">
                        You are all caught up.
                      </div>
                    ) : (
                      recentNotifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            mutate('MARK_NOTIFICATIONS_READ', { notificationId: n.id });
                            setNotifPopoverOpen(false);
                            setActiveTab('notifications');
                          }}
                          className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            !n.isRead ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {n.title}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {n.createdAt.slice(0, 10)}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <button
                      onClick={() => {
                        setNotifPopoverOpen(false);
                        setActiveTab('notifications');
                      }}
                      className="w-full py-1.5 text-center text-xs font-semibold text-[#1e5b48] hover:underline cursor-pointer"
                    >
                      View All Notifications →
                    </button>
                  </div>
                </div>
              )}
            </div>}

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

            {/* User Avatar & Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setProfileMenuOpen(!profileMenuOpen);
                  setNotifPopoverOpen(false);
                }}
                className="flex items-center gap-2.5 text-left px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[#173b31] dark:bg-[#1e5b48] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {currentUser?.fullName.charAt(0) || 'U'}
                </div>
                <div className="hidden sm:block text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white leading-none">
                    {currentUser?.fullName}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{currentUser?.role}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden z-50 py-1.5 text-xs">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {currentUser?.fullName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                      {currentUser?.email}
                    </div>
                  </div>
                  {(currentUser?.role !== 'Admin' || canAccessAdminModule(currentUser, 'security')) && (
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveTab(currentUser?.role === 'Student' ? 'settings' : 'security');
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Password &amp; Security</span>
                    </button>
                  )}
                  {currentUser?.role === 'Admin' && canAccessAdminModule(currentUser, 'school-settings') && (
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveTab('school-settings');
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-400" />
                      <span>School Settings</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      logout();
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 flex items-center gap-2.5 font-medium cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Portal Workspace */}
        <main id="workspace-main" tabIndex={-1} aria-busy={isMutating} className="ui-page flex-1 p-3 sm:p-5 lg:p-8">
          <React.Suspense fallback={<p role="status">Loading module…</p>}>
          <AnimatePresence mode="wait">
            <motion.div
              key={`${currentUser?.role || 'guest'}-${safeActiveTab}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              {safeActiveTab !== 'overview' && (
                <div className="mb-5">
                  <h1 className="ui-page-title">{activeNavObj?.label}</h1>
                </div>
              )}
              {safeActiveTab === 'timetable' && (
                <React.Suspense fallback={<p>Loading timetable…</p>}>
                  <Timetable attendance={section=>{ setAttendanceSection(section); setActiveTab('attendance'); }}/>
                </React.Suspense>
              )}
              {safeActiveTab === 'overview' && currentUser?.role === 'Admin' && (
                <AdminDashboard setActiveTab={setActiveTab} />
              )}
              {safeActiveTab === 'overview' && currentUser?.role === 'Teacher' && (
                <TeacherDashboard setActiveTab={setActiveTab} />
              )}
              {safeActiveTab === 'overview' && currentUser?.role === 'Student' && (
                <StudentDashboard setActiveTab={setActiveTab} />
              )}
              {safeActiveTab === 'profile' && currentUser?.role !== 'Student' && (
                <>
                  {activeAdminTabIsReadOnly && (
                    <p role="status" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                      This module is available in view-only mode.
                    </p>
                  )}
                  <div
                    inert={disableAdminInteractions}
                    aria-disabled={disableAdminInteractions}
                    className={disableAdminInteractions
                      ? '[&_button]:cursor-not-allowed [&_button]:opacity-60 [&_input]:cursor-not-allowed [&_select]:cursor-not-allowed [&_textarea]:cursor-not-allowed'
                      : undefined}
                  >
                    <AccountProfile />
                  </div>
                </>
              )}
              {safeActiveTab !== 'overview' && safeActiveTab !== 'timetable' && currentUser?.role === 'Admin' && (
                <>
                  {activeAdminTabIsReadOnly && (
                    <p role="status" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                      This module is available in view-only mode.
                    </p>
                  )}
                  <div
                    inert={disableAdminInteractions}
                    aria-disabled={disableAdminInteractions}
                    className={disableAdminInteractions
                      ? '[&_button]:cursor-not-allowed [&_button]:opacity-60 [&_input]:cursor-not-allowed [&_select]:cursor-not-allowed [&_textarea]:cursor-not-allowed'
                      : undefined}
                  >
                    <AdminPortal
                      activeTab={safeActiveTab}
                      setActiveTab={setActiveTab}
                      selectedStudentId={selectedStudentId}
                      setSelectedStudentId={setSelectedStudentId}
                    />
                  </div>
                </>
              )}
              {safeActiveTab !== 'overview' && safeActiveTab !== 'timetable' && currentUser?.role === 'Teacher' && (
                <TeacherPortal initialSection={attendanceSection} activeTab={safeActiveTab} setActiveTab={setActiveTab} />
              )}
              {safeActiveTab !== 'overview' && safeActiveTab !== 'timetable' && currentUser?.role === 'Student' && (
                <StudentPortal activeTab={safeActiveTab} setActiveTab={setActiveTab} />
              )}
              {currentUser?.role === 'Admin' && !safeActiveTab && (
                <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                  No Admin modules are assigned to this account. Contact a full-access administrator.
                </section>
              )}
            </motion.div>
          </AnimatePresence>
          </React.Suspense>
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="px-4 sm:px-6 py-4 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-muted)] flex flex-wrap items-center justify-between gap-2 no-print">
          <span>
            © {new Date().getFullYear()} {state.schoolSettings.name} · {state.schoolSettings.motto}
          </span>
          <span className="font-mono text-[11px]">
            Signed in as {currentUser?.email}
          </span>
        </footer>
      </div>

      {/* Help & Support Modal */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <SchoolLogo size="sm" className="rounded-md bg-white p-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {state.schoolSettings.name} Support &amp; Shortcuts
                  </h3>
                  <p className="text-[11px] text-slate-500">Institutional Help Desk</p>
                </div>
              </div>
              <button
                onClick={() => setHelpModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Keyboard Navigation
                </div>
                <div className="flex items-center justify-between">
                  <span>Activate Global Search</span>
                  <kbd className="px-2 py-0.5 font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
                    ⌘K / Ctrl+K
                  </kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Dismiss Modals / Search</span>
                  <kbd className="px-2 py-0.5 font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
                    Esc
                  </kbd>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                <div className="font-semibold text-slate-900 dark:text-white">
                  School Contact Information
                </div>
                {state.schoolSettings.email && <div>Email: {state.schoolSettings.email}</div>}
                {state.schoolSettings.phone && <div>Phone: {state.schoolSettings.phone}</div>}
                {state.schoolSettings.address && <div>Location: {state.schoolSettings.address}</div>}
                {!state.schoolSettings.email && !state.schoolSettings.phone && (
                  <div>Contact details will be added after confirmation by the school.</div>
                )}
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                onClick={() => setHelpModalOpen(false)}
                className="px-4 py-2 bg-[#1e5b48] hover:bg-[#174a3b] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      <div className={`fixed right-4 z-50 space-y-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none no-print ${
        safeActiveTab === 'academics' ? 'top-4' : 'bottom-4'
      }`}>
        {(safeActiveTab === 'timetable' ? toasts.slice(-1) : toasts).map((t) => (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className="pointer-events-none bg-[#173b31] text-white border border-white/15 rounded-2xl p-3.5 shadow-lg flex items-start justify-between gap-3 text-xs"
          >
            <div className="flex items-start gap-2.5">
              {t.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold">{t.title}</div>
                <div className="text-slate-300 mt-0.5">{t.message}</div>
              </div>
            </div>
            <button
              aria-label="Dismiss notification"
              onClick={() => removeToast(t.id)}
              className="pointer-events-auto text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
