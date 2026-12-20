/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ERPProvider, useERP } from './context/ERPContext.tsx';
const AuthScreen = React.lazy(() => import('./components/auth/AuthScreen.tsx').then(m => ({ default: m.AuthScreen })));
const AppShell = React.lazy(() => import('./components/layout/AppShell.tsx').then(m => ({ default: m.AppShell })));
import { SchoolHomepage } from './components/SchoolHomepage.tsx';
import { SchoolLogo } from './components/ui/SchoolLogo.tsx';

function RootRouter() {
  const { currentUser, isLoading, sessionExpired, clearSessionExpired } = useERP();
  const [portalHash, setPortalHash] = React.useState(() => window.location.pathname === '/portal' ? window.location.hash : '');
  const params = new URLSearchParams(portalHash.slice(1));
  const emailFlow = ['invite', 'reset', 'verify'].some(key => params.has(key));
  React.useEffect(() => {
    const updateHash = () => {
      if (window.location.pathname === '/portal') setPortalHash(window.location.hash);
    };
    window.addEventListener('hashchange', updateHash);
    return () => window.removeEventListener('hashchange', updateHash);
  }, []);
  const [showPortalLogin, setShowPortalLogin] = React.useState(() => window.location.pathname === '/portal');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-3">
            <SchoolLogo size="sm" />
            <div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white">
                Hussain High School
              </div>
              <div className="text-xs text-[#64748B]">Loading school workspace...</div>
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-3/4 animate-pulse" />
            <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/2 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser || emailFlow) {
    return showPortalLogin || sessionExpired ? (
      <AuthScreen key={portalHash} verificationToken={params.get('verify')} invitation={params.get('invite')}
        recoveryCode={params.get('reset')} onSignedIn={() => setPortalHash('')} onBackToHome={() => {
        setPortalHash('');
        window.history.replaceState(null, '', '/');
        clearSessionExpired();
        setShowPortalLogin(false);
      }} />
    ) : (
      <SchoolHomepage onPortalLogin={() => {
        window.history.replaceState(null, '', '/portal');
        setShowPortalLogin(true);
      }} />
    );
  }

  return <AppShell />;
}

class WorkspaceBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto max-w-lg p-8">
      <h1 className="text-xl font-bold">Workspace could not load</h1>
      <p role="alert" className="my-4">Check your connection. Reload and check your last change before trying it again.</p>
      <button className="rounded-lg bg-slate-900 px-4 py-3 text-white" onClick={() => location.reload()}>Reload workspace</button>
    </main>;
  }
}

export default function App() {
  return (
    <ERPProvider>
      <WorkspaceBoundary>
        <React.Suspense fallback={<div className="p-6" role="status">Loading school workspace…</div>}>
          <RootRouter />
        </React.Suspense>
      </WorkspaceBoundary>
    </ERPProvider>
  );
}
