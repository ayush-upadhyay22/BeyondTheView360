import type { z } from 'zod';
import { assertStorageEnv, baseEnvSchema, envInt, parseEnv, queueEnvSchema, storageEnvSchema } from '@btv/core';

export const workerEnvSchema = baseEnvSchema
  .merge(storageEnvSchema)
  .merge(queueEnvSchema)
  .extend({
    WORKER_CONCURRENCY: envInt(2, 1, 64),
    MAX_INPUT_PIXELS: envInt(268_435_456, 1_000_000, 1_073_741_824),
    MAX_OUTPUT_WIDTH: envInt(8192, 1024, 16384),
    STUCK_SCENE_MINUTES: envInt(15, 1, 24 * 60),
    SWEEP_INTERVAL_SECONDS: envInt(60, 5, 3600),
    PENDING_UPLOAD_TTL_HOURS: envInt(24, 1, 24 * 30),
  });

export type WorkerConfig = z.infer<typeof workerEnvSchema> & { REDIS_URL: string };

export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const parsed = parseEnv(workerEnvSchema, env);
  assertStorageEnv(parsed);
  if (!parsed.REDIS_URL) {
    throw new Error(
      'Invalid environment configuration:\n  - REDIS_URL: Required for the standalone worker',
    );
  }
  return { ...parsed, REDIS_URL: parsed.REDIS_URL };
}
