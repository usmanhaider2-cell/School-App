/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ERPProvider, useERP } from './context/ERPContext.tsx';
import { AuthScreen } from './components/auth/AuthScreen.tsx';
import { AppShell } from './components/layout/AppShell.tsx';

function RootRouter() {
  const { currentUser, isLoading } = useERP();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F6F8FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#172554] flex items-center justify-center text-white font-bold">
              A
            </div>
            <div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white">
                Aurevia Education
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

  if (!currentUser) {
    return <AuthScreen />;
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
