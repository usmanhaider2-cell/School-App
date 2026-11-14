/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ERPProvider, useERP } from './context/ERPContext.tsx';
import { AuthScreen } from './components/auth/AuthScreen.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { SchoolHomepage } from './components/SchoolHomepage.tsx';
import { SchoolLogo } from './components/ui/SchoolLogo.tsx';

function RootRouter() {
  const { currentUser, isLoading, sessionExpired, clearSessionExpired } = useERP();
  const [verificationToken, setVerificationToken] = React.useState(() =>
    window.location.pathname === '/portal' ? new URLSearchParams(window.location.hash.slice(1)).get('verify') : null,
  );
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

  if (!currentUser || verificationToken !== null) {
    return showPortalLogin || sessionExpired ? (
      <AuthScreen verificationToken={verificationToken} onBackToHome={() => {
        setVerificationToken(null);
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

export default function App() {
  return (
    <ERPProvider>
      <RootRouter />
    </ERPProvider>
  );
}
