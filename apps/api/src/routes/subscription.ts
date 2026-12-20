import { Router, type Response } from 'express';
import { asc, eq } from 'drizzle-orm';
import { requestPlanSchema } from '@btv/shared';
import { plans, users } from '@btv/core';
import { badRequest, forbidden, notFound } from '../errors.js';
import { ah, currentEntitlements, currentUser, requireAuth } from '../middleware.js';
import {
  loadPlan,
  recordEvent,
  resolveEntitlements,
  toPlanDTO,
  toUserDTO,
} from '../services/subscription.js';
import { usageFor } from '../services/usage.js';
import { withAdminAllowlist } from '../auth/admins.js';
import { parse } from '../validate.js';
import type { AppDeps } from '../deps.js';

/** `GET /plans`: the catalogue shown on the Plans page (public plans only, no login needed). */
export function plansRouter({ db }: AppDeps): Router {
  const router = Router();
  router.get(
    '/',
    ah(async (_req, res) => {
      const rows = await db
        .select()
        .from(plans)
        .where(eq(plans.isPublic, true))
        .orderBy(asc(plans.sortOrder), asc(plans.name));
      res.json({ plans: rows.map(toPlanDTO) });
    }),
  );
  return router;
}

/**
 * Until a payment provider is connected, choosing a plan means *requesting* it: the request
 * shows up in the admin dashboard and an admin approves it by assigning the plan.
 * EXTENSION POINT (payments): replace the request with a checkout session and let the provider's
 * webhook set `plan`, `subscriptionStatus` and `currentPeriodEndsAt`.
 */
export function subscriptionRouter(deps: AppDeps): Router {
  const { db, config } = deps;
  const router = Router();
  router.use(requireAuth);

  async function respond(userId: string, res: Response, status = 200) {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw notFound('User');
    const e = resolveEntitlements(user, await loadPlan(db, user.plan));
    const dto = toUserDTO(withAdminAllowlist(user, config.ADMIN_EMAILS), e);
    res.status(status).json({ user: dto });
  }

  /** What the user has used this month; counters reset on their billing day. */
  router.get(
    '/usage',
    ah(async (req, res) => {
      res.json({ usage: await usageFor(db, currentUser(req).id, currentEntitlements(req)) });
    }),
  );

  router.post(
    '/request',
    ah(async (req, res) => {
      const user = currentUser(req);
      const e = currentEntitlements(req);
      const { plan: key, months } = parse(requestPlanSchema, req.body);
      if (e.status === 'suspended') {
        throw forbidden('Your account is suspended. Please contact support.');
      }
      const plan = await loadPlan(db, key);
      if (!plan?.isPublic) throw notFound('Plan');
      // Asking for the plan you are on is a renewal / longer term, so it is allowed.
      const price =
        months === 1 ? plan.priceMonthlyCents : plan.termPrices?.[String(months) as '3' | '12'];
      if (!price) {
        throw badRequest(
          `The ${plan.name} plan is not offered for ${months} month${months === 1 ? '' : 's'}.`,
        );
      }
      if (user.requestedPlan === key && user.requestedMonths === months) {
        return respond(user.id, res, 200);
      }
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({ requestedPlan: key, requestedMonths: months, planRequestedAt: new Date() })
          .where(eq(users.id, user.id));
        await recordEvent(tx, {
          userId: user.id,
          type: 'plan_requested',
          data: { plan: key, months },
        });
      });
      await respond(user.id, res, 201);
    }),
  );

  router.delete(
    '/request',
    ah(async (req, res) => {
      const user = currentUser(req);
      if (user.requestedPlan) {
        await db.transaction(async (tx) => {
          await tx
            .update(users)
            .set({ requestedPlan: null, requestedMonths: null, planRequestedAt: null })
            .where(eq(users.id, user.id));
          await recordEvent(tx, {
            userId: user.id,
            type: 'plan_request_cancelled',
            data: { plan: user.requestedPlan },
          });
        });
      }
      await respond(user.id, res);
    }),
  );

  return router;
}
