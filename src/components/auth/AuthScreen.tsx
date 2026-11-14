import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight,
  ArrowLeft,
  GraduationCap,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';
import { Role } from '../../types/erp.ts';

interface AuthScreenProps {
  onBackToHome?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onBackToHome }) => {
  const {
    state,
    login,
    register,
    requestPasswordReset,
    confirmPasswordReset,
    sessionExpired,
    clearSessionExpired,
    darkMode,
    toggleDarkMode,
  } = useERP();

  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>('login');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<Role | ''>('');
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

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
    if (!selectedRole || !identifier.trim() || !password) {
      setError('Please select a module and enter your institutional email/username and password.');
      return;
    }
    setSubmitting(true);
    const res = await login(identifier.trim(), password, rememberMe, selectedRole);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    const res = await register(
      fullName,
      signupEmail,
      signupUsername,
      signupPassword,
      signupConfirmPassword
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Unable to create account.');
      return;
    }
    setIdentifier(signupUsername);
    setPassword(signupPassword);
    setSelectedRole('Student');
    setMode('login');
    setSuccessMsg('Account created successfully. Sign in with your new credentials.');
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

  return (
    <div className="portal-login">
      <section className="portal-cover">
        <div className="portal-cover-brand">
          <SchoolLogo size="md" className="rounded-xl bg-white p-1.5" />
          <div>
            <p>Hussain High School</p>
            <span>Ali Pur Chatha, Gujranwala</span>
          </div>
        </div>
        <div className="portal-cover-copy">
          <p className="portal-eyebrow">Hussain High School Portal</p>
          <h1>The school<br />workspace<span>.</span></h1>
          <p>Attendance, classes, exam results, and fee records in one place for administrators, teachers, and students.</p>
        </div>
        <div className="portal-cover-footer">
          <GraduationCap size={20} aria-hidden="true" />
          <span>{state.schoolSettings.motto}</span>
        </div>
      </section>

      <main className="portal-login-main">
        <div className="portal-login-top">
          {onBackToHome && (
            <button type="button" onClick={onBackToHome} className="portal-back">
              <ArrowLeft size={16} /> School website
            </button>
          )}
          <button
            type="button"
            onClick={toggleDarkMode}
            className="portal-theme"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
        <div className="portal-login-form">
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
            <div role="alert" className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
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
                <h2 className="portal-form-title">
                  Welcome back
                </h2>
                <p className="portal-form-intro">
                  Sign in with your school email or username.
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-role"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Choose module
                </label>
                <select
                  id="login-role"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as Role | '')}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#315EFB]"
                  required
                >
                  <option value="">Select a module</option>
                  <option value="Admin">Admin Dashboard</option>
                  <option value="Teacher">Teacher Dashboard</option>
                  <option value="Student">Student Dashboard</option>
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Sign in with an account assigned to the selected module.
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
                    autoComplete="username"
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
                    autoComplete="current-password"
                    placeholder="Enter your password"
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
                  <span>Keep session active for 7 days in this tab</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="portal-submit"
              >
                <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                New to the school portal?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    setMode('signup');
                  }}
                  className="font-semibold text-[#315EFB] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignupSubmit} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Create your account
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Register a student account to access the school portal.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Full name</label>
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email</label>
                <input type="email" value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)} placeholder="Your school email" className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white" required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Username</label>
                <input type="text" value={signupUsername} onChange={(e) => setSignupUsername(e.target.value)} placeholder="Choose a username" autoComplete="username" className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white" required />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Password</label>
                  <input type="password" value={signupPassword} onChange={(e) => setSignupPassword(e.target.value)} placeholder="Min. 8 characters" autoComplete="new-password" className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white" required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Confirm password</label>
                  <input type="password" value={signupConfirmPassword} onChange={(e) => setSignupConfirmPassword(e.target.value)} placeholder="Repeat password" autoComplete="new-password" className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 rounded-xl text-slate-900 dark:text-white" required />
                </div>
              </div>
              <button type="submit" disabled={submitting} className="portal-submit">
                <span>{submitting ? 'Creating account…' : 'Create account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                Already registered?{' '}
                <button type="button" onClick={() => setMode('login')} className="font-semibold text-[#315EFB] hover:underline cursor-pointer">
                  Sign in
                </button>
              </p>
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
        <p className="portal-login-footer">Hussain High School · School portal</p>
      </main>
    </div>
  );
};
