import { mergeSave } from '../utils/compactSave.ts';
import { reconcile, watchPortal } from '../utils/liveSync.ts';
import { csvCell, endPortalSession, portalFetch } from '../utils/portalClient.ts';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ERPDatabaseState, Role, User } from '../types/erp.ts';
import { createEmptyERPState } from '../data/emptyState.ts';

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

export interface StudentRequest {
  id: string; fullName: string; email: string; username: string; admissionNo: string; verifiedAt: string;
}
interface ERPContextValue {
  studentRequests: (review?: {id: string; decision: 'approve' | 'reject'}) => Promise<StudentRequest[]>;
  currentUser: User | null;
  demoMode: boolean;
  state: ERPDatabaseState;
  isLoading: boolean;
  isMutating: boolean;
  sessionExpired: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  toasts: ToastMessage[];
  addToast: (title: string, message: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;
  login: (identifier: string, password: string, rememberMe: boolean, requestedRole: Role) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; demoResetToken?: string; error?: string }>;
  confirmPasswordReset: (email: string, resetToken: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  mutate: (action: string, payload: Record<string, any>, successTitle?: string) => Promise<{ ok: boolean; error?: string; demoLink?: string; savedAt?: string; approved?: boolean }>;
  exportCSV: (filename: string, headers: string[], rows: (string | number)[][]) => void;
  clearSessionExpired: () => void;
}

const ERPContext = createContext<ERPContextValue | undefined>(undefined);

const TOKEN_STORAGE_KEY = 'nsa_erp_session_token';
const THEME_STORAGE_KEY = 'aurevia_theme';

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [state, setState] = useState<ERPDatabaseState>(createEmptyERPState);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_STORAGE_KEY));
  const [isLoading, setIsLoading] = useState(() => Boolean(token));
  const pendingSave = React.useRef(false);
  const [restoreError, setRestoreError] = useState(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem(THEME_STORAGE_KEY) === 'dark'
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (title: string, message: string, type: ToastMessage['type'] = 'success') => {
      const id = `tst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        removeToast(id);
      }, 4500);
    },
    [removeToast]
  );

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  useEffect(() => {
    async function verifySession() {
      const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!savedToken) {
        setIsLoading(false);
        return;
      }
      try {
        const res = await portalFetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (!data.user?.id || !Array.isArray(data.state?.users)) throw new Error('Invalid response');
          setCurrentUser(data.user);
          setState(data.state);
          setDemoMode(data.demo === true);
          setToken(savedToken);
        } else {
          if (![401, 403].includes(res.status)) { setRestoreError(true); return; }
          const errData = await res.json().catch(() => ({}));
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setCurrentUser(null);
          if (errData.code === 'SESSION_EXPIRED') {
            setSessionExpired(true);
          }
        }
      } catch (err) {
        setRestoreError(true);
      } finally {
        setIsLoading(false);
      }
    }
    verifySession();
  }, []);

  const login = async (
    identifier: string,
    password: string,
    rememberMe: boolean,
    requestedRole: Role
  ) => {
    try {
      const res = await portalFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, rememberMe, requestedRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Authentication failed.' };
      }
      if (!data.token || !data.user?.id || !Array.isArray(data.state?.users)) {
        return { ok: false, error: 'Unable to load your workspace. Please retry.' };
      }
      if (data.user?.role !== requestedRole) {
        if (data.token) {
          try {
            const logoutResponse = await endPortalSession(data.token);
            if (!logoutResponse.ok) {
              console.error('Could not close the session after a portal mismatch.');
            }
          } catch (logoutError) {
            console.error('Could not close the session after a portal mismatch:', logoutError);
          }
        }
        return {
          ok: false,
          error: `These credentials belong to the ${data.user?.role || 'unknown'} module. Select that module or use credentials for the selected module.`,
        };
      }
      sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setCurrentUser(data.user);
      setState(data.state);
      setDemoMode(data.demo === true);
      setSessionExpired(false);
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'Unable to reach authentication server. Please try again.' };
    }
  };

  const logout = async () => {
    let closed = true;
    if (token) {
      try {
        const result = await endPortalSession(token);
        closed = result.ok || result.status === 401;
      } catch {
        closed = false;
      }
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setCurrentUser(null);
    setDemoMode(false);
    setState(createEmptyERPState());
    if (!closed) window.alert('Signed out on this device. We could not confirm server sign-out.');
  };

  const requestPasswordReset = async (email: string) => {
    try {
      const res = await portalFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not initiate password reset.' };
      }
      return { ok: true, demoResetToken: data.demoResetToken };
    } catch {
      return { ok: false, error: 'Network error requesting password reset.' };
    }
  };

  const confirmPasswordReset = async (email: string, resetToken: string, newPassword: string) => {
    try {
      const res = await portalFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, resetToken, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Password reset failed.' };
      }
      addToast('Password Reset Complete', 'You can now sign in with your new password.', 'success');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error resetting password.' };
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!token) return { ok: false, error: 'Not authenticated.' };
    try {
      const res = await portalFetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Failed to update password.' };
      }
      addToast('Password Updated', 'Your account password has been changed.', 'success');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error updating password.' };
    }
  };

  // Refresh a published timetable only on student/teacher reading screens.
  // A response from before a mutation, logout or account switch must not replace new data.
  const saveVersion = React.useRef(0);
  useEffect(() => {
    if (!token || !currentUser) return;
    const active = () => sessionStorage.getItem(TOKEN_STORAGE_KEY) === token;
    const expire = () => {
      if (!active()) return;
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      setCurrentUser(null);
      setState(createEmptyERPState());
      setToken(null);
      setSessionExpired(true);
    };
    return watchPortal(token, async signal => {
      if (!active() || pendingSave.current) return false;
      const version = saveVersion.current;
      const response = await fetch('/api/auth/me?sync=1', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
        cache: 'no-store', redirect: 'error', headers: { Authorization: 'Bearer ' + token },
      });
      if (signal.aborted || !active()) return true;
      if (response.status === 401 || response.status === 403) {
        expire();
        return true;
      }
      if (!response.ok) return false;
      const data = await response.json();
      if (signal.aborted || !active()) return true;
      if (pendingSave.current || version !== saveVersion.current ||
          data.user?.id !== currentUser.id || !Array.isArray(data.state?.users)) return false;
      setState(previous => reconcile(previous, data.state));
      setCurrentUser(previous => previous && reconcile(previous, data.user));
      return true;
    }, expire);
  }, [token, currentUser?.id]);

  const uncertain = React.useRef<{ body: string; id: string } | null>(null);
  const mutate = async (action: string, payload: Record<string, any>, successTitle = 'Changes Saved') => {
    if (!token) return { ok: false, error: 'Session expired. Please sign in again.' };
    if (pendingSave.current) {
      const message = 'A save is already in progress. Wait for it to finish.';
      addToast('Please wait', message, 'info');
      return { ok: false, error: message };
    }
    saveVersion.current++;
    pendingSave.current = true;
    setIsMutating(true);
    try {
      const body = /PASSWORD|ACCOUNT_EMAIL|CREATE_USER/.test(action) ? '' : JSON.stringify({ action, payload });
      const submission = uncertain.current?.body === body ? uncertain.current.id :
        Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      uncertain.current = body ? { body, id: submission } : null;
      const reminder = window.setTimeout(() => {
        if (pendingSave.current && sessionStorage.getItem(TOKEN_STORAGE_KEY) === token)
          addToast('Still saving', 'Waiting for the server. Please keep this page open.', 'info');
      }, 4000);
      const res = await portalFetch('/api/mutate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, payload, compact: true, submission }),
      }).finally(() => window.clearTimeout(reminder));
      const data = await res.json();
      if (sessionStorage.getItem(TOKEN_STORAGE_KEY) !== token) return { ok: false, error: 'Session changed.' };
      if (!res.ok) {
        if (res.status === 401 && data.code === 'SESSION_EXPIRED') {
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setCurrentUser(null);
          setSessionExpired(true);
        }
        addToast('Operation Failed', data.error || 'Could not complete request.', 'error');
        return { ok: false, error: data.error || 'Operation failed.' };
      }
      uncertain.current = null;
      if (data.delta && data.success) {
        setState(previous => mergeSave(previous, data.delta, data.fullAdmin === true));
        addToast(successTitle, 'Changes were saved and synchronized.', 'success');
        return { ok: true };
      }
      if (action === 'REQUEST_ACCOUNT_EMAIL') {
        return { ok: true, approved: data.approved, demoLink: demoMode ? data.demoLink : undefined };
      }
      if (!Array.isArray(data.state?.users)) throw new Error('Invalid response');
      setState(data.state);
      // Sync currentUser if updated
      if (currentUser) {
        const updatedMe = data.state.users.find((u: User) => u.id === currentUser.id);
        if (updatedMe) setCurrentUser(updatedMe);
      }
      addToast(
        successTitle,
        demoMode
          ? 'Saved for this demo session. Changes reset when the demo server restarts.'
          : 'Changes were saved and synchronized.',
        'success'
      );
      const savedAt = action === 'UPDATE_SCHOOL_SETTINGS' ? data.state.schoolSettings.updatedAt :
        data.state.users.find((u: User) => u.id === currentUser?.id)?.updatedAt;
      return { ok: true, savedAt };
    } catch (err: any) {
      const message = 'Save could not be confirmed. Refresh and check the record before retrying.';
      addToast('Connection interrupted', message, 'error');
      return { ok: false, error: message };
    } finally {
      pendingSave.current = false;
      setIsMutating(false);
    }
  };

  const studentRequests = useCallback<ERPContextValue['studentRequests']>(async review => {
    if (!token) throw new Error('Sign in to review requests.');
    const response = await portalFetch('/api/student-requests', {
      method: review ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: review && JSON.stringify(review),
    });
    const data = await response.json();
    if (sessionStorage.getItem(TOKEN_STORAGE_KEY) !== token) throw new Error('Session changed.');
    if (!response.ok) throw new Error(data.error || 'Please refresh the request list.');
    return data.requests ?? [];
  }, [token]);

  const exportCSV = useCallback(
    (filename: string, headers: string[], rows: (string | number)[][]) => {
      const escapeCell = csvCell;
      const csvContent = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      addToast('Export Generated', `Downloaded ${filename} (${rows.length} records).`, 'info');
    },
    [addToast]
  );

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  if (restoreError) return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-xl font-bold">School portal temporarily unavailable</h1>
      <p className="my-4" role="alert">Check your connection and retry. Your session has been kept on this device.</p>
      <button className="rounded-lg bg-slate-900 px-4 py-3 text-white" onClick={() => location.reload()}>Retry</button>
      <button className="ml-4 underline" onClick={() => { sessionStorage.removeItem(TOKEN_STORAGE_KEY); location.reload(); }}>Forget this session</button>
    </main>
  );

  return (
    <ERPContext.Provider
      value={{
        currentUser,
        demoMode,
        state,
        isLoading,
        isMutating,
        sessionExpired,
        darkMode,
        toggleDarkMode,
        toasts,
        addToast,
        removeToast,
        login,
        logout,
        requestPasswordReset,
        confirmPasswordReset,
        changePassword,
        mutate,
        studentRequests,
        exportCSV,
        clearSessionExpired,
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
