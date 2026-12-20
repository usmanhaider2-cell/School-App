export function portalFetch(url: string, init: RequestInit) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(45000), cache: 'no-store', redirect: 'error' });
}

export function csvCell(value: number | string) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/u.test(text)) text = "'" + text;
  return /[,\r\n"]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
