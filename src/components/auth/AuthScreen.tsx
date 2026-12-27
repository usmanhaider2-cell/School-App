import { portalFetch } from '../../utils/portalClient.ts';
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
  ShieldCheck,
  BookOpen,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext.tsx';
import { SchoolLogo } from '../ui/SchoolLogo.tsx';
import { Role } from '../../types/erp.ts';

interface AuthScreenProps {
  onBackToHome?: () => void;
  verificationToken?: string | null;
  invitation?: string | null;
  recoveryCode?: string | null;
  onSignedIn?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onBackToHome, verificationToken, invitation, recoveryCode, onSignedIn }) => {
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

  const [mode, setMode] = useState<'login' | 'signup' | 'sent' | 'complete' | 'forgot' | 'reset' | 'invite' | 'confirmed'>(
    invitation != null ? 'invite' : recoveryCode != null ? 'reset' : verificationToken != null ? 'complete' : 'login',
  );
  const [wait, setWait] = useState(0);
  React.useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<Role | ''>('');
  const [fullName, setFullName] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [demoLink, setDemoLink] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState(recoveryCode || '');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [demoCode, setDemoCode] = useState(false);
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
    // Fetch workspace code while the server verifies the credentials.
    void import('../layout/AppShell.tsx').catch(() => undefined);
    const res = await login(identifier.trim(), password, rememberMe, selectedRole);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
    } else {
      window.history.replaceState(null, '', '/portal');
      onSignedIn?.();
    }
  };

  const submitRegistration = async (event: React.FormEvent, complete: boolean) => {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const response = await portalFetch(complete ? '/api/auth/signup/complete' : '/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(complete
          ? { token: verificationToken, fullName, admissionNo, username: signupUsername, password: signupPassword, confirmPassword: signupConfirmPassword }
          : { email: signupEmail }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Registration is temporarily unavailable.');
        return;
      }
      if (complete) {
        window.history.replaceState(null, '', '/portal');
        setIdentifier(signupUsername);
        setPassword('');
        setSignupPassword('');
        setSignupConfirmPassword('');
        setSelectedRole('Student');
        setSuccessMsg('Email verified. Your request is awaiting school approval. You can sign in only after approval. Contact the school office if you have not heard back within seven days.');
        setMode('login');
      } else {
        setDemoLink(data.demoLink || '');
        setWait(60);
        setMode('sent');
      }
    } catch {
      setError('Could not reach the portal. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const backToLogin = () => {
    window.history.replaceState(null, '', '/portal');
    setError(null);
    setSuccessMsg(null);
    setResetToken('');
    setDemoCode(false);
    setNewPassword('');
    setConfirmPassword('');
    setMode('login');
  };

  const approveInvitation = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const response = await portalFetch('/api/auth/confirm-invitation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invitation }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.error || 'Could not verify your email.');
      window.history.replaceState(null, '', '/portal');
      setMode('confirmed');
    } catch {
      setError('Could not reach the school portal. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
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
    window.history.replaceState(null, '', '/portal');
    setWait(60);
    setDemoCode(Boolean(res.demoResetToken));
    setResetToken(res.demoResetToken || '');
    setMode('reset');
    setSuccessMsg(res.demoResetToken ? null : 'If an active account matches that address, check your inbox and spam folder for a recovery code.');
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!resetToken.trim() || !resetEmail.trim()) {
      setError('Enter your email and recovery code.');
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
    setPassword('');
    backToLogin();
    setSuccessMsg('Password updated. Your previous sessions are closed. Sign in with your new password.');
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
        <div className="portal-login-form" aria-busy={submitting}>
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
            <div role="status" className="mb-5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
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

              <fieldset>
                <legend className="mb-2 text-xs font-semibold">Choose your portal</legend>
                <div className="portal-role-grid">
                  {([
                    ['Admin', 'Administrator', ShieldCheck],
                    ['Teacher', 'Teacher', BookOpen],
                    ['Student', 'Student', GraduationCap],
                  ] as const).map(([role, label, Icon]) => (
                    <label key={role}>
                      <input className="sr-only" type="radio" name="portal-role" value={role}
                        checked={selectedRole === role} onChange={() => setSelectedRole(role)} required />
                      <span><Icon size={19} aria-hidden="true" />{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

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
                      setPassword('');
                      setWait(0);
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
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-slate-600 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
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
                    setWait(0);
                    setMode('signup');
                  }}
                  className="font-semibold text-[#315EFB] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {(mode === 'signup' || mode === 'sent') && (
            <form onSubmit={(event) => submitRegistration(event, false)} className="space-y-5">
              <div className="portal-mail-icon"><Mail size={24} aria-hidden="true" /></div>
              <div>
                <h2 className="portal-form-title">{mode === 'sent' ? 'Check your inbox' : 'Request student access'}</h2>
                <p className="portal-form-intro">
                  {mode === 'sent'
                    ? <>If the address is eligible, a verification link will arrive at <strong>{signupEmail}</strong>. The link is valid for 30 minutes.</>
                    : 'Use the email on your school record. You will need your admission number and school approval.'}
                </p>
              </div>
              {mode === 'signup' && (
                <label className="portal-field">
                  Email address
                  <input type="email" autoComplete="email" required maxLength={254} value={signupEmail}
                    onChange={(event) => setSignupEmail(event.target.value)} />
                </label>
              )}
              {mode === 'sent' && demoLink && (
                <a href={new URL(demoLink).pathname + new URL(demoLink).hash} className="portal-submit">Open demo verification link <ArrowRight size={16} /></a>
              )}
              <button type="submit" disabled={submitting || (mode === 'sent' && wait > 0)} className={mode === 'sent' ? 'portal-secondary' : 'portal-submit'}>
                {submitting ? 'Sending…' : mode === 'sent' ? (wait ? `Resend in ${wait}s` : 'Resend verification link') : 'Send verification link'}
                {mode === 'signup' && <ArrowRight size={16} />}
              </button>
              <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
                {mode === 'sent' && <button type="button" disabled={submitting} className="portal-text-action"
                  onClick={() => { setError(null); setMode('signup'); }}>Use another email</button>}
                <button type="button" disabled={submitting} className="portal-text-action"
                  onClick={() => { setError(null); setMode('login'); }}>Back to sign in</button>
              </div>
            </form>
          )}

          {mode === 'complete' && (
            <form onSubmit={(event) => submitRegistration(event, true)} className="space-y-5">
              <div className="portal-mail-icon"><ShieldCheck size={24} aria-hidden="true" /></div>
              <div>
                <h2 className="portal-form-title">Request student access</h2>
                <p className="portal-form-intro">The school will check these details before allowing you to sign in.</p>
              </div>
              <label className="portal-field">
                Full name
                <input type="text" autoComplete="name" required maxLength={100} value={fullName}
                  onChange={(event) => setFullName(event.target.value)} />
              </label>
              <label className="portal-field">
                Admission number
                <input type="text" required maxLength={50} value={admissionNo} autoComplete="off"
                  onChange={(event) => setAdmissionNo(event.target.value)} />
              </label>
              <label className="portal-field">
                Username
                <input type="text" autoComplete="username" required minLength={3} maxLength={32} value={signupUsername}
                  onChange={(event) => setSignupUsername(event.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="portal-field">
                  Password
                  <input type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                    aria-describedby="signup-password-help" value={signupPassword}
                    onChange={(event) => setSignupPassword(event.target.value)} />
                </label>
                <label className="portal-field">
                  Confirm password
                  <input type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                    value={signupConfirmPassword} onChange={(event) => setSignupConfirmPassword(event.target.value)} />
                </label>
              </div>
              <p id="signup-password-help" className="portal-form-hint">Use at least 8 characters with an uppercase letter, a lowercase letter, and a number.</p>
              <button type="submit" className="portal-submit" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Verify email and request approval'} <ArrowRight size={16} />
              </button>
              <button type="button" disabled={submitting} className="portal-text-action"
                onClick={() => { window.history.replaceState(null, '', '/portal'); setError(null); setMode('signup'); }}>Request a new link</button>
            </form>
          )}

          {(mode === 'invite' || mode === 'confirmed') && (
            <div className="space-y-5">
              <div className="portal-mail-icon"><ShieldCheck size={24} /></div>
              <div>
                <h2 className="portal-form-title">{mode === 'confirmed' ? 'Email verified' : 'Confirm your email'}</h2>
                <p className="portal-form-intro">{mode === 'confirmed'
                  ? 'Let the school know it can now finish creating your account. The confirmation is valid for 30 minutes.'
                  : 'Confirm only if you expected this school invitation. You do not need to share a password or code.'}</p>
              </div>
              {mode === 'invite' && <button type="button" className="portal-submit" disabled={submitting} onClick={approveInvitation}>
                {submitting ? 'Verifying…' : 'Confirm my email'}
              </button>}
              <button type="button" disabled={submitting} className="portal-text-action" onClick={backToLogin}>Back to sign in</button>
            </div>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-5">
              <div className="portal-mail-icon"><Mail size={24} /></div>
              <div>
                <h2 className="portal-form-title">Forgot password?</h2>
                <p className="portal-form-intro">Enter the email on your school profile. We’ll send recovery instructions to that inbox.</p>
              </div>
              <label className="portal-field">Registered email
                <input type="email" required maxLength={254} autoComplete="email" value={resetEmail}
                  onChange={(event) => setResetEmail(event.target.value)} />
              </label>
              <button type="submit" disabled={submitting} className="portal-submit">
                {submitting ? 'Sending…' : 'Send recovery email'} <ArrowRight size={16} />
              </button>
              <button type="button" disabled={submitting} className="portal-text-action" onClick={backToLogin}>Back to sign in</button>
              <button type="button" disabled={submitting} className="portal-text-action ml-5" onClick={() => setMode('reset')}>I have a code</button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetConfirm} className="space-y-4">
              <div className="portal-mail-icon"><KeyRound size={24} /></div>
              <div>
                <h2 className="portal-form-title">Reset password</h2>
                <p className="portal-form-intro">Use the latest code within 15 minutes. Never share it with anyone.</p>
              </div>
              <label className="portal-field">Registered email
                <input type="email" autoComplete="email" required maxLength={254} value={resetEmail}
                  onChange={(event) => setResetEmail(event.target.value)} />
              </label>
              <label className="portal-field">Recovery code
                <input type="text" autoComplete="one-time-code" spellCheck={false} autoCapitalize="none" required
                  value={resetToken} onChange={(event) => setResetToken(event.target.value)} />
              </label>
              {demoCode && <p className="portal-form-hint">Demo only · Recovery code filled in automatically.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="portal-field">New password
                  <input type="password" required minLength={8} maxLength={128} autoComplete="new-password"
                    value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
                </label>
                <label className="portal-field">Confirm password
                  <input type="password" required minLength={8} maxLength={128} autoComplete="new-password"
                    value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                </label>
              </div>
              <p className="portal-form-hint">Use 8–128 characters with an uppercase letter, a lowercase letter and a number.</p>
              <button type="submit" disabled={submitting} className="portal-submit">{submitting ? 'Updating…' : 'Update password'}</button>
              <div className="flex flex-wrap justify-center gap-4">
                <button type="button" className="portal-text-action disabled:opacity-60" disabled={submitting || wait > 0 || !resetEmail.trim()}
                  onClick={() => handleForgotSubmit()}>{wait ? `Resend in ${wait}s` : 'Resend code'}</button>
                <button type="button" disabled={submitting} className="portal-text-action" onClick={backToLogin}>Back to sign in</button>
              </div>
            </form>
          )}
        </div>
        <p className="portal-login-footer">Hussain High School · School portal</p>
      </main>
    </div>
  );
};
