import { useState } from 'react';
import { conflictMessage, versionParts } from '../../utils/editVersion.ts';

// Pin the first edit to its original server snapshot. A background refresh
// must never silently rebase typed values onto somebody else's revision.
export function useSheet(key: string, version: string) {
  const [base, setBase] = useState<{key: string; version: string} | null>(null);
  const dirty = base?.key === key;
  const original = dirty ? base.version : version;
  const clear = () => setBase(null);
  return {
    dirty, clear,
    edit: () => { if (!dirty) setBase({ key, version }); },
    expected: () => versionParts(original),
    warning: original !== version
      ? <p role="alert" className="rounded-xl border border-amber-400 p-3 text-sm">{conflictMessage}</p>
      : null,
  };
}
