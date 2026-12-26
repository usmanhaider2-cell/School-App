import type { Response } from 'express';
import type { DatabasePool } from './database.ts';

// Only send a fixed wake-up byte. Even the user who caused a change is private.
// Never hold a database connection or a write-queue slot for an open response.
export class LiveSync {
  private clients = new Map<Response, { session: string; userId: string; expires: number }>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private monitor?: ReturnType<typeof setInterval>;
  private version?: string;
  private checking = false;

  constructor(private pool?: () => DatabasePool) {}

  subscribe(res: Response, session: string, userId: string, expires: number) {
    if (res.destroyed) return;
    if (
      this.clients.size >= 2000 ||
      [...this.clients.values()].filter((c) => c.session === session).length >= 4
    ) {
      res.sendStatus(429);
      return;
    }
    res.set({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    this.clients.set(res, { session, userId, expires: Math.min(expires, Date.now() + 300000) });
    res.once('close', () => this.remove(res));
    if (!this.heartbeat) {
      this.heartbeat = setInterval(() => this.send('.'), 15000);
      if (this.pool) {
        void this.checkDatabase();
        this.monitor = setInterval(() => void this.checkDatabase(), 4000);
      }
    }
    // Close the race between taking the initial snapshot and subscribing.
    res.write('!');
  }

  private remove(res: Response) {
    this.clients.delete(res);
    if (!this.clients.size) {
      clearInterval(this.heartbeat);
      clearInterval(this.monitor);
      this.heartbeat = undefined;
      this.version = undefined;
    }
  }

  // Optional for independent servers sharing one database. Statistics are hints
  // only (delayed or resettable), never a source of application data.
  private async checkDatabase() {
    if (this.checking || !this.pool) return;
    this.checking = true;
    try {
      const { rows } = await this.pool().query(`SELECT sum(n_tup_ins+n_tup_upd+n_tup_del)::text AS revision
        FROM pg_catalog.pg_stat_user_tables WHERE schemaname='public'
        AND relname NOT IN ('sessions','signup_verifications')`);
      const revision = String(rows[0]?.revision);
      if (this.clients.size && revision !== this.version) {
        if (this.version !== undefined) this.changed();
        this.version = revision;
      }
    } catch {
      /* Local writes and periodic client reconciliation still work. */
    } finally {
      this.checking = false;
    }
  }

  private send(byte: string, userId?: string) {
    for (const [res, client] of this.clients) {
      if (res.destroyed || res.writableEnded || client.expires <= Date.now()) {
        this.remove(res);
        if (!res.destroyed) res.end();
      } else if ((!userId || userId === client.userId) && !res.write(byte)) {
        this.remove(res);
        res.destroy();
      }
    }
  }

  changed(userId?: string) {
    this.send('!', userId);
  }
  revoke(userId: string, keep?: string) {
    for (const [res, client] of this.clients) {
      if (client.userId === userId && client.session !== keep) {
        this.remove(res);
        res.end();
      }
    }
  }

  close(session?: string) {
    for (const [res, client] of this.clients) {
      if (!session || client.session === session) {
        this.remove(res);
        res.end();
      }
    }
  }
}
