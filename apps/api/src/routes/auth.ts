import { Router, type CookieOptions, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { addDays, loginSchema, signupSchema, TRIAL_PLAN_KEY } from '@btv/shared';
import { users } from '@btv/core';
import { withAdminAllowlist } from '../auth/admins.js';
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../auth/password.js';
import { createSession, deleteSession, SESSION_COOKIE } from '../auth/sessions.js';
import { conflict, HttpError } from '../errors.js';
import { ah, currentEntitlements, currentUser, requireAuth } from '../middleware.js';
import {
  loadPlan,
  recordEvent,
  resolveEntitlements,
  toUserDTO,
  type SubscriptionUser,
} from '../services/subscription.js';
import { parse } from '../validate.js';
import type { AppDeps } from '../deps.js';

export function authRouter(deps: AppDeps): Router {
  const { db, config } = deps;
  const router = Router();

  const cookieOptions = (expires?: Date): CookieOptions => ({
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    ...(expires ? { expires } : {}),
  });

  async function userBody(user: SubscriptionUser) {
    const e = resolveEntitlements(user, await loadPlan(db, user.plan));
    return toUserDTO(withAdminAllowlist(user, config.ADMIN_EMAILS), e);
  }

  async function startSession(res: Response, userId: string) {
    const { token, expiresAt } = await createSession(db, userId, config.SESSION_TTL_DAYS);
    res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
  }

  router.post(
    '/signup',
    deps.limiters.auth,
    ah(async (req, res) => {
      const input = parse(signupSchema, req.body);
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);
      if (existing.length)
        throw conflict('email_taken', 'An account with this email already exists.');
      const passwordHash = await hashPassword(input.password);
      const [user] = await db
        .insert(users)
        .values({
          email: input.email,
          passwordHash,
          // Every new account starts a free trial; afterwards it needs a plan (see /plans).
          plan: TRIAL_PLAN_KEY,
          subscriptionStatus: 'trialing',
          trialEndsAt: addDays(new Date(), config.TRIAL_DAYS),
        })
        .onConflictDoNothing()
        .returning();
      if (!user) throw conflict('email_taken', 'An account with this email already exists.');
      await recordEvent(db, {
        userId: user.id,
        type: 'trial_started',
        data: { days: config.TRIAL_DAYS, endsAt: user.trialEndsAt?.toISOString() },
      });
      await startSession(res, user.id);
      res.status(201).json({ user: await userBody(user) });
    }),
  );

  router.post(
    '/login',
    deps.limiters.auth,
    ah(async (req, res) => {
      const input = parse(loginSchema, req.body);
      const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
      const ok = user
        ? await verifyPassword(user.passwordHash, input.password)
        : await verifyAgainstDummy(input.password);
      if (!user || !ok) {
        throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect.');
      }
      // A fresh session id on every login prevents session fixation.
      if (req.sessionId) await deleteSession(db, req.sessionId);
      await startSession(res, user.id);
      res.json({ user: await userBody(user) });
    }),
  );

  router.post(
    '/logout',
    ah(async (req, res) => {
      if (req.sessionId) await deleteSession(db, req.sessionId);
      res.clearCookie(SESSION_COOKIE, cookieOptions());
      res.status(204).end();
    }),
  );

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: toUserDTO(currentUser(req), currentEntitlements(req)) });
  });

  return router;
}
