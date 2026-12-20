// Run after Vite finishes. Verify the exact bytes sent by the gzip middleware.
import { gunzipSync } from 'node:zlib';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

let bundles = 0;
for (const file of readdirSync('dist', { recursive: true })) {
  const name = file.replaceAll('\\', '/');
  assert(!/(^|\/)(\.env(\..*)?|data|certs|database|server\.ts)(\/|$)|\.(dump|backup|pem|key|patch|map)$/i.test(name),
    'Private file or sourcemap detected in public assets');
  if (!/\.(js|css|html)$/.test(file)) continue;
  const bytes = readFileSync(join('dist', file));
  const text = bytes.toString('utf8');
  assert(!/SUPABASE_DATABASE_URL|BEGIN [A-Z ]*PRIVATE KEY|postgres(?:ql)?:\/\/|BREVO_API_KEY|SMTP_URL|__VITE_PRELOAD__/.test(text),
    'Unexpected server marker or unresolved preload in the public build');
  if (!/\.(js|css)$/.test(file)) continue;
  const encoded = readFileSync(join('dist', file + '.gz'));
  assert(gunzipSync(encoded).equals(bytes), 'Precompressed asset differs from Vite output');
  bundles++;
}
assert(bundles > 0, 'No client assets found');
console.log('Checked public asset markers and verified %d gzip files.', bundles);
