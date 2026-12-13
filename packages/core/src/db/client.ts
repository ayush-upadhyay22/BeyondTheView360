import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ConnectionOptions } from 'node:tls';
import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

export interface DbHandle {
  db: Database;
  pool: pg.Pool;
  close: () => Promise<void>;
}

function isLocalUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1/i.test(url);
}

function useSsl(url: string): boolean {
  if (isLocalUrl(url)) return false;
  return (
    process.env.NODE_ENV === 'production' ||
    /rds\.amazonaws\.com|render\.com|neon\.tech|sslmode=|ssl=true/i.test(url)
  );
}

/** pg's URL parser can override Pool `ssl` when sslmode is present — strip it. */
function stripSslMode(url: string): string {
  return url
    .replace(/([?&])sslmode=[^&]*/gi, '$1')
    .replace(/\?&/, '?')
    .replace(/[?&]$/, '')
    .replace(/&&+/g, '&');
}

/**
 * Prefer Amazon's RDS CA bundle so Node can verify the server cert.
 * Falls back to encrypt-only if the bundle is missing (e.g. incomplete deploy).
 */
function sslOptions(): ConnectionOptions | boolean {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../../certs/rds-global-bundle.pem'),
    resolve(process.cwd(), 'packages/core/certs/rds-global-bundle.pem'),
    resolve(process.cwd(), 'certs/rds-global-bundle.pem'),
  ];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    return { rejectUnauthorized: true, ca: readFileSync(path, 'utf8') };
  }
  // Encrypt traffic but skip CA verify (common PaaS workaround).
  return { rejectUnauthorized: false };
}

export function createDb(url: string, opts: { max?: number } = {}): DbHandle {
  const ssl = useSsl(url);
  const pool = new pg.Pool({
    connectionString: ssl ? stripSslMode(url) : url,
    max: opts.max ?? 10,
    ...(ssl ? { ssl: sslOptions() } : {}),
  });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}
