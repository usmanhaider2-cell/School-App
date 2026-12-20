import React from 'react';

// Keep the full filtered collection available to totals, export and printing.
export function usePage<T>(rows: T[], label: string, filters: unknown[], size = 25) {
  const key = JSON.stringify(filters);
  const [cursor, setCursor] = React.useState({ key, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = cursor.key === key ? Math.min(cursor.page, pages) : 1;
  React.useEffect(() => { setCursor({ key, page: 1 }); }, [key]);
  const start = (page - 1) * size;
  const style = 'min-h-10 rounded-lg border px-3 font-semibold disabled:opacity-60';
  const controls = pages > 1 && (
    <nav aria-label={label + ' pages'} className="flex flex-wrap items-center justify-center gap-2 p-3 text-xs">
      <button type="button" className={style} disabled={page === 1}
        onClick={() => setCursor({ key, page: page - 1 })}>Previous</button>
      <span aria-live="polite">{start + 1}–{Math.min(start + size, rows.length)} of {rows.length}</span>
      <button type="button" className={style} disabled={page === pages}
        onClick={() => setCursor({ key, page: page + 1 })}>Next</button>
    </nav>
  );
  return { rows: rows.slice(start, start + size), controls };
}
