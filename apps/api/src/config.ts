import { z } from 'zod';
import {
  baseEnvSchema,
  envBool,
  envInt,
  envOptionalString,
  assertQueueEnv,
  assertStorageEnv,
  parseEnv,
  queueEnvSchema,
  storageEnvSchema,
} from '@btv/core';
import { DEFAULT_TRIAL_DAYS } from '@btv/shared';

const originList = z
  .string()
  .default('http://localhost:5173')
  .transform((s) =>
    s
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );

export const apiEnvSchema = baseEnvSchema
  .merge(storageEnvSchema)
  .merge(queueEnvSchema)
  .extend({
    PORT: envInt(4000, 1, 65535),
    CORS_ORIGINS: originList,
    WEB_ORIGIN: z
      .string()
      .url()
      .default('http://localhost:5173')
      .transform((s) => s.replace(/\/+$/, '')),
    TRUST_PROXY: envInt(0, 0, 10),
    SESSION_TTL_DAYS: envInt(30, 1, 365),
    /** Length of the free trial every new account gets. */
    TRIAL_DAYS: envInt(DEFAULT_TRIAL_DAYS, 1, 365),
    /**
     * Comma-separated emails allowed into the admin area. When set, an account must be on this
     * list *and* have the admin role; when empty, the role alone decides (local development).
     */
    ADMIN_EMAILS: z
      .string()
      .default('')
      .transform((s) =>
        s
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
    COOKIE_SECURE: envOptionalString,
    UPLOAD_URL_TTL_SECONDS: envInt(900, 60, 3600),
    JSON_BODY_LIMIT: z.string().default('100kb'),
    RATE_LIMIT_ENABLED: envBool(true),
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export interface ApiConfig extends ApiEnv {
  cookieSecure: boolean;
  isProduction: boolean;
}

export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const parsed = parseEnv(apiEnvSchema, env);
  assertStorageEnv(parsed);
  assertQueueEnv(parsed);
  const cookieSecure =
    parsed.COOKIE_SECURE === undefined
      ? parsed.NODE_ENV === 'production'
      : ['true', '1', 'yes'].includes(parsed.COOKIE_SECURE.toLowerCase());
  return { ...parsed, cookieSecure, isProduction: parsed.NODE_ENV === 'production' };
}
