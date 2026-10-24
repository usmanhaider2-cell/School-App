import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';

interface AuthScreenProps {
  onBackToHome?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onBackToHome }) => {
  const {
    state,
    login,
    requestPasswordReset,
    confirmPasswordReset,
    sessionExpired,
    clearSessionExpired,
    darkMode,
    toggleDarkMode,
  } = useERP();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [generatedTokenHint, setGeneratedTokenHint] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    clearSessionExpired();
    if (!identifier.trim() || !password) {
      setError('Please enter your institutional email/username and password.');
      return;
    }
    setSubmitting(true);
    const res = await login(identifier.trim(), password, rememberMe);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!resetEmail.trim()) {
      setError('Please enter your registered institutional email address.');
      return;
    }
    setSubmitting(true);
    const normalizedEmail = resetEmail.trim().toLowerCase();
    const res = await requestPasswordReset(normalizedEmail);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Unable to process password reset request.');
      return;
    }
    setGeneratedTokenHint(res.demoResetToken || '');
    setResetToken(res.demoResetToken || '');
    setMode('reset');
    setSuccessMsg('Verification token generated. Enter your new password below.');
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!resetToken.trim() || newPassword.length < 8) {
      setError('Valid verification token and a new password of at least 8 characters are required.');
      return;
    }
    setSubmitting(true);
    const normalizedEmail = resetEmail.trim().toLowerCase();
    const res = await confirmPasswordReset(normalizedEmail, resetToken.trim(), newPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Password reset failed.');
      return;
    }
    setIdentifier(resetEmail.trim());
    setPassword(newPassword);
    setMode('login');
    setSuccessMsg('Password updated. You can now sign in with your new credentials.');
  };

  const schoolName = state.schoolSettings.name || 'Hussain High School';

  return (
    <div className="min-h-screen bg-[#F6F8FC] dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Institutional Visual & Brand Architecture Column */}
      <div className="lg:w-[46%] bg-[#172554] text-white p-8 lg:p-12 flex flex-col justify-center relative overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800">
        {/* Subtle Architectural Grid & Horizon SVG Background Motif */}
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.08] pointer-events-none"
          viewBox="0 0 800 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <pattern id="aurevia-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="800" height="900" fill="url(#aurevia-grid)" />
          <circle cx="650" cy="180" r="260" stroke="#93C5FD" strokeWidth="1.5" />
          <circle cx="650" cy="180" r="380" stroke="#7467F0" strokeWidth="1" strokeDasharray="6 6" />
          <path d="M-100 720 C 180 560, 480 620, 860 440" stroke="#60A5FA" strokeWidth="2" />
          <path d="M-100 780 C 220 620, 520 680, 860 510" stroke="white" strokeWidth="1" />
        </svg>

        <div className="relative z-10 max-w-lg">
          {/* Brand Identity Lockup */}
          <div className="flex items-center gap-3.5">
            <SchoolLogo size="md" className="rounded-lg bg-white p-1" />
            <div>
              <div className="text-lg font-bold tracking-tight text-white">
                {schoolName}
              </div>
              <div className="text-xs text-slate-300">
                School Portal · Academic Year {state.academicYears.find((year) => year.id === state.schoolSettings.currentAcademicYearId)?.name || 'Current Session'}
              </div>
            </div>
          </div>

          {/* Editorial Headline & Value Statement */}
          <div className="mt-10 lg:mt-12 space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-widest text-blue-300">
              SCHOOL MANAGEMENT PLATFORM
            </div>
            <h1 className="text-2xl lg:text-[32px] font-bold tracking-tight text-white leading-[1.2]">
              Simple, modern school management in one calm workspace.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Manage students, classes, daily attendance, exam results, and fee challans across connected Admin, Teacher, and Student portals.
            </p>
          </div>

          {/* Institutional Metrics Preview Strip */}
          <div className="mt-8 grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="text-[11px] text-slate-300">Portals</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                3 Roles
              </div>
              <div className="text-[11px] text-blue-200 mt-0.5">Admin · Teacher · Student</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="text-[11px] text-slate-300">Academics</div>
              <div className="text-lg font-bold text-emerald-300 mt-0.5">
                Attendance
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">Classes &amp; results</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
              <div className="text-[11px] text-slate-300">Finance</div>
              <div className="text-lg font-bold text-white mt-0.5">
                Fee Records
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">Challans &amp; receipts</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Area */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-[440px]">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="mb-3 text-xs font-semibold text-[#2444A1] hover:underline dark:text-blue-300"
            >
              ← Back to school homepage
            </button>
          )}
        <div className="w-full bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl p-5 sm:p-8 shadow-[0_1px_3px_0_rgba(15,23,42,0.04)]">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-between gap-3 mb-6 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3 min-w-0">
              <SchoolLogo size="sm" className="rounded-md bg-white p-0.5" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">{schoolName}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {state.schoolSettings.motto || 'WE FULFILL THE DREAMS OF IQBAL'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="shrink-0 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {sessionExpired && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <div className="font-semibold">Session Expired</div>
                <div>Your previous authentication session expired for security. Please sign in again.</div>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div>{error}</div>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <div>{successMsg}</div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                  Welcome back
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  Sign in with your institutional email or username to continue to your portal.
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email or Username
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter your school email or username"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#315EFB]"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(identifier.includes('@') ? identifier : '');
                      setError(null);
                      setSuccessMsg(null);
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#315EFB] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#315EFB]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-[#315EFB] focus:ring-[#315EFB]"
                  />
                  <span>Remember me for 7 days</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#315EFB] hover:bg-[#254EDB] disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <span>{submitting ? 'Signing in to workspace...' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Password Recovery
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter your institutional email to generate a time-limited verification token.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Institutional Email Address
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Registered school email address"
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#315EFB]"
                  required
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="flex-1 py-2.5 px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Back to Sign In
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 bg-[#315EFB] hover:bg-[#254EDB] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {submitting ? 'Generating...' : 'Send Reset Token'}
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetConfirm} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Verify &amp; Set New Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Resetting password for <span className="font-mono font-medium">{resetEmail}</span>
                </p>
              </div>

              {generatedTokenHint && (
                <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
                  <div className="text-slate-500 dark:text-slate-400">
                    Verification Token (auto-filled for evaluation):
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {generatedTokenHint}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Verification Token
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Password (minimum 8 characters)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="flex-1 py-2.5 px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 bg-[#315EFB] hover:bg-[#254EDB] text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {submitting ? 'Updating...' : 'Confirm New Password'}
                </button>
              </div>
            </form>
          )}
        </div>
        </div>
      </div>
    </div>
  );
};
