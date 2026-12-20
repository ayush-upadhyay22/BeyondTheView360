/**
 * One-process production host (free PaaS / AWS free tier):
 * API + built SPA + in-process panorama worker.
 *
 * Defaults: QUEUE_DRIVER=inline, STORAGE_DRIVER=database (Postgres only).
 * On AWS, set STORAGE_DRIVER=s3 + S3_BUCKET and attach an IAM role (leave access keys empty).
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Job } from 'bullmq';
import {
  createDb,
  createLogger,
  createStorage,
  loadEnvFiles,
  sceneJobId,
  scenes,
  storageKeys,
  type ProcessSceneJobData,
} from '@btv/core';
import { createSceneProcessor } from '@btv/worker';
import { createApp, createRateLimiters, loadApiConfig } from './app.js';
import { ensureAdminAccount } from './auth/ensure-admin.js';
import { createInlineSceneQueue } from './inline-queue.js';
import { runDueUsageChecks } from './services/usage.js';

const here = dirname(fileURLToPath(import.meta.url));
loadEnvFiles(resolve(here, '..'));

process.env.QUEUE_DRIVER ??= 'inline';
process.env.STORAGE_DRIVER ??= 'database';

applyPlatformDefaults();

const config = loadApiConfig();
if (config.QUEUE_DRIVER !== 'inline') {
  throw new Error('host.ts requires QUEUE_DRIVER=inline');
}

const logger = createLogger({
  name: 'host',
  level: config.LOG_LEVEL,
  pretty: config.NODE_ENV === 'development',
});

sharp.cache({ memory: 32, files: 0, items: 10 });
sharp.concurrency(1);

const dbHandle = createDb(config.DATABASE_URL);
const storage = createStorage(config, { db: dbHandle.db });
const maxInputPixels = Number(process.env.MAX_INPUT_PIXELS ?? 67_108_864);
const maxOutputWidth = Number(process.env.MAX_OUTPUT_WIDTH ?? 4096);
const processor = createSceneProcessor({
  db: dbHandle.db,
  storage,
  logger,
  maxInputPixels: Number.isFinite(maxInputPixels) ? maxInputPixels : 67_108_864,
  maxOutputWidth: Number.isFinite(maxOutputWidth) && maxOutputWidth > 0 ? maxOutputWidth : 4096,
});

const queue = createInlineSceneQueue({
  attempts: config.JOB_ATTEMPTS,
  logger,
  run: async (sceneId, attempt, attempts) => {
    const job = {
      id: sceneJobId(sceneId),
      data: { sceneId },
      attemptsMade: attempt,
      opts: { attempts },
      updateProgress: async () => undefined,
    } as unknown as Job<ProcessSceneJobData>;
    await processor(job);
  },
});

const webDist = resolve(here, '../../web/dist');
const list = (value: string | undefined) =>
  (value ?? '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const app = createApp({
  config,
  db: dbHandle.db,
  logger,
  storage,
  queue,
  limiters: createRateLimiters(config),
  checks: {
    database: () => dbHandle.db.execute(sql`select 1`),
    storage: () => storage.head(storageKeys.original('00000000-0000-0000-0000-000000000000')),
  },
  spa: {
    dir: webDist,
    mediaOrigins: list(process.env.CSP_MEDIA_ORIGINS),
    embedAncestors: list(process.env.EMBED_FRAME_ANCESTORS ?? '*'),
  },
});

const server = app.listen(config.PORT, '0.0.0.0', () => {
  logger.info(`host listening on http://0.0.0.0:${config.PORT}`);
});

/** Pages stay up when Postgres is down. API calls that need the DB still fail. */
let dbReady = false;

async function connectDatabase(): Promise<void> {
  if (process.env.MIGRATE_ON_START === '0') {
    dbReady = true;
    return;
  }
  const folder = resolve(here, '../../../packages/core/drizzle');
  try {
    await migrate(dbHandle.db, { migrationsFolder: folder });
    dbReady = true;
    logger.info('database migrations applied');
    await failStuckScenes({ maxAgeMs: 0 });
    await bootstrapAdmin();
  } catch (err) {
    const cause = err instanceof Error && 'cause' in err ? err.cause : err;
    logger.error({ err: cause ?? err }, 'database unavailable; serving the site without it');
  }
}

/**
 * Optional first-admin bootstrap: when ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD are set
 * (in the host's environment, never in the repo) the account is created on start-up if missing.
 * It is idempotent and keeps an existing password, so the two variables can be removed after
 * the first successful start; the account stays.
 */
async function bootstrapAdmin(): Promise<void> {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !password) return;
  try {
    const result = await ensureAdminAccount(dbHandle.db, email, password);
    logger.info({ email, result }, 'admin bootstrap');
  } catch (err) {
    // Not the error object: query errors can echo their parameters (including the password hash).
    const cause = err instanceof Error && 'cause' in err ? err.cause : err;
    logger.error(
      { email, code: (cause as { code?: string } | undefined)?.code },
      'admin bootstrap failed',
    );
  }
}

/**
 * Inline queue is in-memory only. After an OOM/crash, scenes can sit forever in
 * queued/processing. Do NOT auto-reprocess them on boot — that re-OOMs t3.micro
 * and causes a 502 crash loop. Mark them failed so the site stays up; users Retry.
 */
const STUCK_FAIL_MESSAGE =
  'Processing was interrupted (server ran out of memory or restarted). Click Retry with a smaller 2K–4K panorama.';

async function failStuckScenes(opts: { maxAgeMs: number }): Promise<number> {
  const filters = [inArray(scenes.status, ['queued', 'processing'])];
  if (opts.maxAgeMs > 0) {
    filters.push(lt(scenes.updatedAt, new Date(Date.now() - opts.maxAgeMs)));
  }
  const rows = await dbHandle.db
    .select({ id: scenes.id })
    .from(scenes)
    .where(and(...filters))
    .limit(100);

  for (const row of rows) {
    await dbHandle.db
      .update(scenes)
      .set({ status: 'failed', progress: 0, error: STUCK_FAIL_MESSAGE })
      .where(eq(scenes.id, row.id));
  }
  if (rows.length) {
    logger.warn({ count: rows.length }, 'marked stuck scenes as failed (avoid OOM crash loop)');
  }
  return rows.length;
}

void connectDatabase();

const stuckMinutes = Number(process.env.STUCK_SCENE_MINUTES ?? 2);
const sweepMs = Number(process.env.SWEEP_INTERVAL_SECONDS ?? 60) * 1000;
let sweeping = false;
const sweepTimer = setInterval(
  () => {
    if (!dbReady || sweeping) return;
    sweeping = true;
    void failStuckScenes({
      maxAgeMs: Math.max(1, stuckMinutes) * 60_000,
    })
      .catch((err: unknown) => logger.error({ err }, 'stuck-scene sweep failed'))
      .finally(() => {
        sweeping = false;
      });
  },
  Number.isFinite(sweepMs) && sweepMs >= 15_000 ? sweepMs : 60_000,
);
sweepTimer.unref();

/** Monthly renewal check: recounts usage for users whose cycle rolled over and files admin issues. */
let checkingUsage = false;
const usageTimer = setInterval(() => {
  if (!dbReady || checkingUsage) return;
  checkingUsage = true;
  void runDueUsageChecks(dbHandle.db)
    .then(({ checked, filed }) => {
      if (checked) logger.info({ checked, filed }, 'monthly usage check');
    })
    .catch((err: unknown) => logger.error({ err }, 'monthly usage check failed'))
    .finally(() => {
      checkingUsage = false;
    });
}, 60 * 60_000);
usageTimer.unref();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down host');
  clearInterval(sweepTimer);
  clearInterval(usageTimer);
  const force = setTimeout(() => process.exit(1), 60_000);
  force.unref();
  server.close(async () => {
    await Promise.allSettled([queue.close(), dbHandle.close()]);
    process.exit(0);
  });
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

/** Fill WEB_ORIGIN / CORS / CSP from known PaaS + AWS env when the operator did not set them. */
function applyPlatformDefaults(): void {
  // EB / CloudFormation sometimes inject empty strings; treat those as unset.
  for (const key of [
    'WEB_ORIGIN',
    'CORS_ORIGINS',
    'AWS_APP_URL',
    'EB_PUBLIC_URL',
    'S3_ENDPOINT',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'CSP_MEDIA_ORIGINS',
  ] as const) {
    if (process.env[key]?.trim() === '') delete process.env[key];
  }

  const platformOrigin = detectPlatformOrigin();
  if (platformOrigin) {
    process.env.WEB_ORIGIN ??= platformOrigin;
    process.env.CORS_ORIGINS ??= platformOrigin;
  }

  if (
    (process.env.STORAGE_DRIVER ?? 'database') === 's3' &&
    process.env.S3_BUCKET &&
    !process.env.CSP_MEDIA_ORIGINS
  ) {
    const region = process.env.S3_REGION || 'us-east-1';
    const bucket = process.env.S3_BUCKET;
    process.env.CSP_MEDIA_ORIGINS =
      region === 'us-east-1'
        ? `https://${bucket}.s3.amazonaws.com,https://${bucket}.s3.us-east-1.amazonaws.com`
        : `https://${bucket}.s3.${region}.amazonaws.com`;
  }

  // Elastic Beanstalk / ALB sit in front of the app.
  if (
    process.env.TRUST_PROXY === undefined &&
    (process.env.AWS_EXECUTION_ENV ||
      process.env.ELASTIC_BEANSTALK_ENVIRONMENT_NAME ||
      process.env.AWS_APP_RUNNER_SERVICE_ARN)
  ) {
    process.env.TRUST_PROXY = '1';
  }
}

function detectPlatformOrigin(): string | undefined {
  const strip = (url: string) => url.replace(/\/+$/, '');
  if (process.env.RENDER_EXTERNAL_URL) return strip(process.env.RENDER_EXTERNAL_URL);
  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return strip(`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`);
  }
  // Set by aws/cloudformation.yml or the EB environment console.
  if (process.env.AWS_APP_URL) return strip(process.env.AWS_APP_URL);
  if (process.env.EB_PUBLIC_URL) return strip(process.env.EB_PUBLIC_URL);
  return undefined;
}
