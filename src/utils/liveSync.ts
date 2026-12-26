// Reuse unchanged collections so unrelated updates don't reset form effects.
// Only retain keys present in the new server-authorized snapshot.
export function reconcile<T extends object>(previous: T, next: T): T {
  const keys = Object.keys(next) as (keyof T)[];
  let changed = keys.length !== Object.keys(previous).length;
  const result = { ...next };
  for (const key of keys) {
    if (JSON.stringify(previous[key]) === JSON.stringify(next[key])) result[key] = previous[key];
    else changed = true;
  }
  return changed ? result : previous;
}

// One active read, plus at most one queued read. A failed or superseded
// snapshot is retried even when there are no subsequent writes.
export function watchPortal(
  token: string,
  refresh: (signal: AbortSignal) => Promise<boolean>,
  expire: () => void
) {
  let stopped = false,
    busy = false,
    dirty = false;
  let stream: AbortController | undefined;
  let timer: number | undefined, retry: number | undefined, watchdog: number | undefined;
  let delay = 1000;
  const scope = new AbortController();
  function enqueue(wait = 200 + Math.random() * 500) {
    if (stopped) return;
    dirty = true;
    if (!document.hidden && !busy && timer === undefined) timer = window.setTimeout(run, wait);
  }
  async function run() {
    timer = undefined;
    if (stopped || document.hidden) return;
    dirty = false;
    busy = true;
    let ok = false;
    try {
      ok = await refresh(scope.signal);
    } catch {
      /* temporary outage */
    } finally {
      busy = false;
      if (dirty || !ok) enqueue(ok ? 400 : 4500);
    }
  }
  function disconnect() {
    window.clearTimeout(retry);
    window.clearTimeout(watchdog);
    stream?.abort();
    stream = undefined;
  }
  async function connect() {
    disconnect();
    if (stopped || document.hidden) return;
    const controller = new AbortController();
    stream = controller;
    const arm = () => {
      window.clearTimeout(watchdog);
      watchdog = window.setTimeout(() => controller.abort(), 35000);
    };
    arm();
    try {
      const response = await fetch('/api/live', {
        headers: { Authorization: 'Bearer ' + token },
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'error',
      });
      if (stream !== controller) return;
      if (response.status === 401) {
        disconnect();
        expire();
        return;
      }
      if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/plain'))
        return;
      const reader = response.body.getReader();
      while (stream === controller) {
        const { done, value } = await reader.read();
        if (done || stream !== controller) break;
        arm();
        if (value.includes(33)) enqueue(); // ! invalidates, . keeps the connection alive
        if (value.includes(46)) delay = 1000;
      }
    } catch {
      /* reconnect on network loss */
    } finally {
      if (stream === controller) {
        disconnect();
        retry = window.setTimeout(connect, delay + Math.random() * 500);
        delay = Math.min(30000, delay * 2);
      }
    }
  }
  function resume() {
    if (document.hidden) {
      disconnect();
      return;
    }
    delay = 1000;
    enqueue();
    void connect();
  }
  const fallback = window.setInterval(() => enqueue(), 60000);
  const options = { signal: scope.signal };
  document.addEventListener('visibilitychange', resume, options);
  window.addEventListener('online', resume, options);
  window.addEventListener('pagehide', disconnect, options);
  window.addEventListener('pageshow', resume, options);
  void connect();
  return () => {
    stopped = true;
    scope.abort();
    disconnect();
    window.clearTimeout(timer);
    window.clearInterval(fallback);
  };
}
