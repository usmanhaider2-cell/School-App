import type { Request, Response, NextFunction } from 'express';
import { gzip } from 'node:zlib';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Compress only portal snapshots. Short replies, verification codes and errors
// stay on the normal JSON path. Tokens are freshly random on each login.
export function sendPortal(req: Request, res: Response, data: object) {
  res.vary('Accept-Encoding');
  if (!req.acceptsEncodings('gzip')) return res.json(data);
  const body = JSON.stringify(data);
  res.type('json');
  if (body.length < 16384) return res.send(body);
  gzip(body, { level: 2 }, (error, bytes) => {
    if (res.destroyed) return;
    if (error) res.send(body);
    else res.set('Content-Encoding', 'gzip').send(bytes);
  });
}

export function assetEncoding(dist: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const file = req.path;
    if (/^\/assets\/[\w.-]+-[\w-]{8,}\.(js|css)$/.test(file)) {
      res.vary('Accept-Encoding');
      if (req.acceptsEncodings('gzip') && existsSync(path.join(dist, file + '.gz'))) {
        res.type(file.endsWith('.js') ? 'js' : 'css').set('Content-Encoding', 'gzip');
        req.url = file + '.gz';
      }
    }
    next();
  };
}
