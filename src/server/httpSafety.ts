import type { Express, Request, Response, NextFunction } from 'express';
import { tokenDigest } from './accountEmail.ts';

// Single-instance budget. Store digests only and bound memory even with many unique names.
export class RequestBudget {
  private buckets = new Map<string, { expires: number; hits: number }>();
  constructor(private capacity = 20000) {}
  allow(raw: string, max: number, now = Date.now()) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.expires > now) break;
      this.buckets.delete(key);
    }
    const key = tokenDigest(raw);
    const current = this.buckets.get(key);
    if (current) return ++current.hits <= max;
    if (this.buckets.size >= this.capacity) return false;
    this.buckets.set(key, { expires: now + 60000, hits: 1 });
    return true;
  }
}

export function validJSON(value: unknown, depth = 0): boolean {
  if (depth > 8) return false;
  if (typeof value === 'string') return value.length <= 16000 && !value.includes('\0');
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.length <= 5000 && value.every(v => validJSON(v, depth + 1));
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    return keys.length <= 128 && keys.every(k => k.length <= 128 &&
      !['__proto__', 'constructor', 'prototype'].includes(k) && validJSON((value as Record<string, unknown>)[k], depth + 1));
  }
  return value === null || typeof value === 'boolean';
}

export function installHeaders(app: Express, production: boolean) {
  // Never trust forwarded headers unless the operator configured the exact proxy topology.
  if (process.env.TRUST_PROXY_HOPS === '1') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Frame-Options', 'DENY');
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (production) res.set('Content-Security-Policy', [
      "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
      "form-action 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'",
    ].join('; '));
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST') {
      if (['cross-site','same-site'].includes(req.get('Sec-Fetch-Site') ?? '')) {
        return res.status(403).json({ error: 'Use the school portal to submit this form.' });
      }
      if (req.is('application/json') === false) return res.status(415).json({ error: 'Send JSON data.' });
    }
    next();
  });
}

const budget = new RequestBudget();
export function guardBody(req: Request, res: Response, next: NextFunction) {
  const path = req.path.toLowerCase().replace(/\/$/, '');
  if (req.method === 'POST') {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || !validJSON(body) ||
        (path === '/mutate' && (typeof body.action !== 'string' || body.action.length > 80 ||
          !body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)))) {
      return res.status(400).json({ error: 'Invalid form data. Check the fields and try again.' });
    }
    if (path.startsWith('/auth/') && path !== '/auth/logout') {
      const login = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
      if (!budget.allow('auth:' + req.ip, 120) ||
          (path === '/auth/login' && !budget.allow('login:' + req.ip + ':' + login, 10))) {
        res.set('Retry-After', '60');
        return res.status(429).json({ error: 'Too many requests. Wait a minute before trying again.' });
      }
    }
    if (path === '/mutate' && !budget.allow('write:' + (req.get('authorization') || req.ip), 180)) {
      res.set('Retry-After', '60');
      return res.status(429).json({ error: 'Please wait a minute before saving again.' });
    }
  }
  next();
}

export function requestError(err: { type?: string }, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.too.large') return res.status(413).json({error: 'This request is too large.'});
  if (err?.type === 'entity.parse.failed') return res.status(400).json({error: 'Invalid JSON.'});
  console.error('School API request failed. Details withheld.');
  return res.status(500).json({error: 'Unable to process this request.'});
}
