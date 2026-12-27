import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useERP, type StudentRequest } from '../../context/ERPContext.tsx';

export function StudentRequests() {
  const { studentRequests, addToast } = useERP();
  const [rows, setRows] = useState<StudentRequest[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const list = await studentRequests();
      if (current !== sequence.current) return;
      setRows(list);
      setPage((p) => Math.min(p, Math.max(0, Math.ceil(list.length / 5) - 1)));
      setError('');
    } catch {
      if (current !== sequence.current) return;
      setRows([]);
      setError('Could not load requests. Check your access and try again.');
    }
  }, [studentRequests]);
  useEffect(() => {
    if (busy) return;
    void load();
    const update = () => {
      if (!document.hidden) void load();
    };
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      sequence.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [load, busy]);
  const decide = async (row: StudentRequest, decision: 'approve' | 'reject') => {
    const approve = decision === 'approve';
    const prompt = approve
      ? 'I checked this name, email and admission number against the school register. Create a Student login?'
      : 'Reject this request? The student can apply again after 24 hours.';
    if (busy || !window.confirm([prompt, row.fullName, row.email, row.admissionNo].join('\n'))) return;
    setBusy(true);
    try {
      await studentRequests({ id: row.id, decision });
      addToast(
        approve ? 'Student account approved' : 'Request rejected',
        approve ? 'Use the verified email to enroll the student separately.' : 'No account was created.',
        'success'
      );
    } catch {
      addToast(
        'Decision not confirmed',
        'Refresh the list and check the student record before retrying.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ui-panel p-4 space-y-3" aria-label="Student signup requests">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={18} />
          Student signup requests ({rows.length})
        </h2>
        <button
          type="button"
          className="flex items-center gap-2 text-sm font-medium"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw size={15} />
          Refresh requests
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm opacity-75">No requests awaiting approval.</p>
      ) : (
        <>
          <p className="text-sm opacity-80">
            Email verified. Check each name, email and admission number against the school register. Approval
            grants login only. Enrollment is separate.
          </p>
          {rows.slice(page * 5, page * 5 + 5).map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap gap-3 items-center justify-between border-t border-slate-200 dark:border-slate-700 pt-3"
            >
              <div className="text-sm min-w-0 break-all">
                <strong>
                  <bdi>{row.fullName}</bdi>
                </strong>{' '}
                · @{row.username}
                <p>{row.email}</p>
                <p className="opacity-80">
                  Admission no. <bdi>{row.admissionNo}</bdi> · Verified{' '}
                  {new Date(row.verifiedAt).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' })}
                </p>
              </div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg border px-3 py-2"
                  onClick={() => void decide(row, 'reject')}
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-[#1e5b48] px-3 py-2 text-white"
                  onClick={() => void decide(row, 'approve')}
                >
                  Approve
                </button>
              </div>
            </div>
          ))}
          {rows.length > 5 && (
            <div className="flex gap-4 text-sm">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              Page {page + 1} of {Math.ceil(rows.length / 5)}
              <button disabled={page * 5 + 5 >= rows.length} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
