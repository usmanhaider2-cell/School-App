import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ERPDatabaseState, User } from '../types/erp.ts';
import { INITIAL_ERP_STATE } from '../data/seedData.ts';

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface ERPContextValue {
  currentUser: User | null;
  state: ERPDatabaseState;
  isLoading: boolean;
  isMutating: boolean;
  sessionExpired: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  toasts: ToastMessage[];
  addToast: (title: string, message: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;
  login: (identifier: string, password: string, rememberMe?: boolean) => Promise<{ ok: boolean; error?: string }>;
  register: (fullName: string, email: string, username: string, password: string, confirmPassword: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; demoResetToken?: string; error?: string }>;
  confirmPasswordReset: (email: string, resetToken: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  mutate: (action: string, payload: Record<string, any>, successTitle?: string) => Promise<{ ok: boolean; error?: string }>;
  exportCSV: (filename: string, headers: string[], rows: (string | number)[][]) => void;
  clearSessionExpired: () => void;
}

const ERPContext = createContext<ERPContextValue | undefined>(undefined);

const TOKEN_STORAGE_KEY = 'nsa_erp_session_token';
const THEME_STORAGE_KEY = 'aurevia_theme';

function withSchoolBranding(state: ERPDatabaseState): ERPDatabaseState {
  const schoolSettings = { ...state.schoolSettings };
  if (
    ['Aurevia Education', 'Northstar Academy', 'Northstar'].includes(schoolSettings.name)
  ) {
    schoolSettings.name = INITIAL_ERP_STATE.schoolSettings.name;
  }
  if (
    ['Clarity, Scholarship, Institutional Excellence', 'Clarity, Character, and Academic Excellence'].includes(
      schoolSettings.motto
    )
  ) {
    schoolSettings.motto = INITIAL_ERP_STATE.schoolSettings.motto;
  }
  if (
    ['450 Lexington Collegiate Ave, New York, NY 10017', 'New York, NY'].includes(
      schoolSettings.address
    )
  ) {
    schoolSettings.address = INITIAL_ERP_STATE.schoolSettings.address;
  }
  if (schoolSettings.timezone === 'America/New_York') {
    schoolSettings.timezone = INITIAL_ERP_STATE.schoolSettings.timezone;
  }
  if (schoolSettings.email === 'registrar@aurevia.edu') schoolSettings.email = '';
  if (schoolSettings.phone === '+1 (212) 555-0194') schoolSettings.phone = '';
  if (schoolSettings.bankName === 'First Metropolitan Institutional Bank') {
    schoolSettings.bankName = '';
  }
  if (schoolSettings.bankAccountTitle === 'Aurevia Education Tuition & Endowment Trust') {
    schoolSettings.bankAccountTitle = '';
  }
  if (schoolSettings.bankAccountNo === 'US89-FMIB-0049-8821-9012') {
    schoolSettings.bankAccountNo = '';
  }

  const feeChallans = state.feeChallans.map((challan) =>
    challan.paymentInstructions.includes('First Metropolitan Institutional Bank')
      ? {
          ...challan,
          paymentInstructions: 'Please contact the school office for verified payment instructions.',
        }
      : challan
  );
  return { ...state, schoolSettings, feeChallans };
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [state, setState] = useState<ERPDatabaseState>(INITIAL_ERP_STATE);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_STORAGE_KEY));
  const [isLoading, setIsLoading] = useState<boolean>(true);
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
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          setCurrentUser(data.user);
          setState(withSchoolBranding(data.state));
          setToken(savedToken);
        } else {
          const errData = await res.json().catch(() => ({}));
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setCurrentUser(null);
          if (errData.code === 'SESSION_EXPIRED') {
            setSessionExpired(true);
          }
        }
      } catch (err) {
        console.error('Session verification error:', err);
      } finally {
        setIsLoading(false);
      }
    }
    verifySession();
  }, []);

  const login = async (identifier: string, password: string, rememberMe = false) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, rememberMe }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Authentication failed.' };
      }
      sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setCurrentUser(data.user);
      setState(withSchoolBranding(data.state));
      setSessionExpired(false);
      addToast('Signed In', `Welcome back, ${data.user.fullName} (${data.user.role} Portal).`, 'success');
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'Unable to reach authentication server. Please try again.' };
    }
  };

  const register = async (
    fullName: string,
    email: string,
    username: string,
    password: string,
    confirmPassword: string
  ) => {
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, username, password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to create account.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach the registration server. Please try again.' };
    }
  };

  const logout = async () => {
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore network error on logout
      }
    }
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setCurrentUser(null);
    addToast('Signed Out', 'Your institutional session has been closed securely.', 'info');
  };

  const requestPasswordReset = async (email: string) => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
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
      const res = await fetch('/api/auth/reset-password', {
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
      const res = await fetch('/api/auth/change-password', {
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

  const mutate = async (action: string, payload: Record<string, any>, successTitle = 'Changes Saved') => {
    if (!token) return { ok: false, error: 'Session expired. Please sign in again.' };
    setIsMutating(true);
    try {
      const res = await fetch('/api/mutate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, payload }),
      });
      const data = await res.json();
      setIsMutating(false);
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
      setState(withSchoolBranding(data.state));
      // Sync currentUser if updated
      if (currentUser) {
        const updatedMe = data.state.users.find((u: User) => u.id === currentUser.id);
        if (updatedMe) setCurrentUser(updatedMe);
      }
      addToast(successTitle, 'Database updated and synchronized.', 'success');
      return { ok: true };
    } catch (err: any) {
      setIsMutating(false);
      addToast('Network Error', 'Could not reach server. Please retry.', 'error');
      return { ok: false, error: 'Network error.' };
    }
  };

  const exportCSV = useCallback(
    (filename: string, headers: string[], rows: (string | number)[][]) => {
      const escapeCell = (val: string | number) => {
        const s = String(val ?? '');
        if (s.includes(',') || s.includes('"') || s.includes('\n')) {
          return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
      };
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

  return (
    <ERPContext.Provider
      value={{
        currentUser,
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
        register,
        logout,
        requestPasswordReset,
        confirmPasswordReset,
        changePassword,
        mutate,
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
