import { Router } from 'express';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  addDays,
  addMonths,
  adminIssueListQuerySchema,
  adminUpdateIssueSchema,
  adminUpdateTourSchema,
  adminUpdateUserSchema,
  adminUserListQuerySchema,
  createPlanSchema,
  daysLeft,
  effectiveStatus,
  isTourFrozen,
  planKeyParamSchema,
  TRIAL_PLAN_KEY,
  updatePlanSchema,
  uuidParamSchema,
  type AdminIssueListDTO,
  type AdminOverviewDTO,
  type AdminPlanDTO,
  type AdminUserDetailDTO,
  type AdminUserDTO,
  type SubscriptionStatus,
} from '@btv/shared';
import {
  adminIssues,
  plans,
  scenes,
  subscriptionEvents,
  tours,
  users,
  type PlanRow,
  type UserRow,
} from '@btv/core';
import { badRequest, conflict, notFound } from '../errors.js';
import { ah, currentUser, requireAdmin, requireAuth } from '../middleware.js';
import {
  loadPlan,
  recordEvent,
  resolveEntitlements,
  toPlanDTO,
  type SubscriptionEventType,
} from '../services/subscription.js';
import { checkCurrentCycle, usageFor } from '../services/usage.js';
import { parse } from '../validate.js';
import type { AppDeps } from '../deps.js';

/** SQL equivalents of `effectiveStatus` (shared/subscription.ts), for filtering and counting. */
function statusConditions(now: Date): Record<SubscriptionStatus, SQL> {
  const stored = users.subscriptionStatus;
  return {
    trialing: and(eq(stored, 'trialing'), gt(users.trialEndsAt, now))!,
    active: and(
      eq(stored, 'active'),
      or(isNull(users.currentPeriodEndsAt), gt(users.currentPeriodEndsAt, now)),
    )!,
    suspended: eq(stored, 'suspended'),
    expired: or(
      eq(stored, 'expired'),
      and(eq(stored, 'trialing'), or(isNull(users.trialEndsAt), lte(users.trialEndsAt, now))),
      and(eq(stored, 'active'), lte(users.currentPeriodEndsAt, now)),
    )!,
  };
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

interface UserUsage {
  tourCount: number;
  sceneCount: number;
  storageBytes: number;
}

function toAdminUserDTO(user: UserRow, plan: PlanRow | null, usage: UserUsage): AdminUserDTO {
  const fields = {
    status: user.subscriptionStatus,
    trialEndsAt: user.trialEndsAt,
    currentPeriodEndsAt: user.currentPeriodEndsAt,
  };
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    plan: user.plan,
    planName: plan?.name ?? user.plan,
    status: effectiveStatus(fields),
    storedStatus: user.subscriptionStatus,
    trialEndsAt: iso(user.trialEndsAt),
    currentPeriodEndsAt: iso(user.currentPeriodEndsAt),
    daysLeft: daysLeft(fields),
    requestedPlan: user.requestedPlan,
    requestedMonths: user.requestedMonths,
    planRequestedAt: iso(user.planRequestedAt),
    tourCount: usage.tourCount,
    sceneCount: usage.sceneCount,
    storageBytes: usage.storageBytes,
    extraTours: user.extraTours,
    extraScenes: user.extraScenes,
    createdAt: user.createdAt.toISOString(),
  };
}

const tourCountSql = sql<number>`(select count(*)::int from ${tours} where ${tours.ownerId} = ${users.id})`;
/** Images the user has uploaded, and the bytes they take (as declared/measured at upload). */
const sceneCountSql = sql<number>`(select count(*)::int from ${scenes} inner join ${tours} on ${tours.id} = ${scenes.tourId} where ${tours.ownerId} = ${users.id})`;
const storageBytesSql = sql<number>`(select coalesce(sum(${scenes.sizeBytes}), 0)::float8 from ${scenes} inner join ${tours} on ${tours.id} = ${scenes.tourId} where ${tours.ownerId} = ${users.id})`;
const usageColumns = {
  tourCount: tourCountSql,
  sceneCount: sceneCountSql,
  storageBytes: storageBytesSql,
};

/**
 * Admin dashboard API: who is on which plan, and the tools to change it.
 * Everything here requires `users.role = 'admin'`; grant it with `npm run admin:grant`.
 */
export function adminRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth, requireAdmin);

  async function loadDetail(id: string): Promise<AdminUserDetailDTO> {
    const [row] = await db
      .select({ user: users, plan: plans, ...usageColumns })
      .from(users)
      .leftJoin(plans, eq(plans.key, users.plan))
      .where(eq(users.id, id))
      .limit(1);
    if (!row) throw notFound('User');
    const actor = alias(users, 'actor');
    const events = await db
      .select({ event: subscriptionEvents, actorEmail: actor.email })
      .from(subscriptionEvents)
      .leftJoin(actor, eq(actor.id, subscriptionEvents.actorId))
      .where(eq(subscriptionEvents.userId, id))
      .orderBy(desc(subscriptionEvents.createdAt))
      .limit(50);
    const userTours = await db
      .select({
        id: tours.id,
        title: tours.title,
        editableUntil: tours.editableUntil,
        createdAt: tours.createdAt,
        sceneCount: count(scenes.id),
      })
      .from(tours)
      .leftJoin(scenes, eq(scenes.tourId, tours.id))
      .where(eq(tours.ownerId, id))
      .groupBy(tours.id)
      .orderBy(desc(tours.createdAt));
    return {
      ...toAdminUserDTO(row.user, row.plan, row),
      events: events.map(({ event, actorEmail }) => ({
        id: event.id,
        type: event.type,
        actorEmail,
        data: event.data,
        createdAt: event.createdAt.toISOString(),
      })),
      tours: userTours.map((t) => ({
        id: t.id,
        title: t.title,
        sceneCount: t.sceneCount,
        editableUntil: t.editableUntil.toISOString(),
        frozen: isTourFrozen(t.editableUntil),
        createdAt: t.createdAt.toISOString(),
      })),
      usage: await usageFor(db, id, resolveEntitlements(row.user, row.plan)),
    };
  }

  router.get(
    '/overview',
    ah(async (_req, res) => {
      const now = new Date();
      const c = statusConditions(now);
      const filtered = (cond: SQL) => sql<number>`count(*) filter (where ${cond})::int`;
      const [totals] = await db
        .select({
          total: count(),
          trialing: filtered(c.trialing),
          active: filtered(c.active),
          expired: filtered(c.expired),
          suspended: filtered(c.suspended),
          newLast7Days: filtered(gte(users.createdAt, addDays(now, -7))),
          trialsEndingSoon: filtered(and(c.trialing, lte(users.trialEndsAt, addDays(now, 3)))!),
          pendingRequests: filtered(isNotNull(users.requestedPlan)),
        })
        .from(users);
      const [issues] = await db
        .select({ n: count() })
        .from(adminIssues)
        .where(eq(adminIssues.status, 'open'));
      const byPlan = await db
        .select({ plan: users.plan, name: plans.name, count: count() })
        .from(users)
        .leftJoin(plans, eq(plans.key, users.plan))
        .groupBy(users.plan, plans.name, plans.sortOrder)
        .orderBy(asc(plans.sortOrder));
      const [usage] = await db
        .select({
          tours: sql<number>`(select count(*)::int from ${tours})`,
          scenes: sql<number>`(select count(*)::int from ${scenes})`,
          bytes: sql<number>`(select coalesce(sum(${scenes.sizeBytes}), 0)::float8 from ${scenes})`,
        })
        .from(sql`(select 1) as one`);
      const t = totals!;
      const body: AdminOverviewDTO = {
        totalTours: usage?.tours ?? 0,
        totalScenes: usage?.scenes ?? 0,
        totalStorageBytes: usage?.bytes ?? 0,
        totalUsers: t.total,
        newLast7Days: t.newLast7Days,
        byStatus: {
          trialing: t.trialing,
          active: t.active,
          expired: t.expired,
          suspended: t.suspended,
        },
        byPlan: byPlan.map((p) => ({ plan: p.plan, name: p.name ?? p.plan, count: p.count })),
        trialsEndingSoon: t.trialsEndingSoon,
        pendingRequests: t.pendingRequests,
        openIssues: issues?.n ?? 0,
      };
      res.json(body);
    }),
  );

  router.get(
    '/users',
    ah(async (req, res) => {
      const q = parse(adminUserListQuerySchema, req.query);
      const conditions: SQL[] = [];
      if (q.query) conditions.push(ilike(users.email, `%${escapeLike(q.query)}%`));
      if (q.plan) conditions.push(eq(users.plan, q.plan));
      if (q.status) conditions.push(statusConditions(new Date())[q.status]);
      if (q.requested) conditions.push(isNotNull(users.requestedPlan));
      const where = conditions.length ? and(...conditions) : undefined;

      const order =
        q.sort === 'email'
          ? [asc(users.email)]
          : q.sort === 'trialEnds'
            ? [sql`${users.trialEndsAt} asc nulls last`, asc(users.email)]
            : q.sort === 'tours'
              ? [desc(tourCountSql), asc(users.email)]
              : q.sort === 'scenes'
                ? [desc(sceneCountSql), asc(users.email)]
                : q.sort === 'storage'
                  ? [desc(storageBytesSql), asc(users.email)]
                  : [desc(users.createdAt), asc(users.id)];

      const [[totalRow], rows] = await Promise.all([
        db.select({ n: count() }).from(users).where(where),
        db
          .select({ user: users, plan: plans, ...usageColumns })
          .from(users)
          .leftJoin(plans, eq(plans.key, users.plan))
          .where(where)
          .orderBy(...order)
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize),
      ]);
      res.json({
        users: rows.map((r) => toAdminUserDTO(r.user, r.plan, r)),
        total: totalRow?.n ?? 0,
        page: q.page,
        pageSize: q.pageSize,
      });
    }),
  );

  router.get(
    '/users/:id',
    ah(async (req, res) => {
      const { id } = parse(uuidParamSchema, req.params);
      res.json({ user: await loadDetail(id) });
    }),
  );

  router.patch(
    '/users/:id',
    ah(async (req, res) => {
      const { id } = parse(uuidParamSchema, req.params);
      const input = parse(adminUpdateUserSchema, req.body);
      const actor = currentUser(req);
      const now = new Date();
      // Read, decide and write under a row lock so a concurrent request from the user (or another
      // admin) cannot be overwritten with decisions based on a stale row.
      await db.transaction(async (tx) => {
        const [target] = await tx
          .select()
          .from(users)
          .where(eq(users.id, id))
          .for('update')
          .limit(1);
        if (!target) throw notFound('User');
        const stored = target.subscriptionStatus;

        if (id === actor.id) {
          // Locking yourself out of the dashboard is not recoverable from the dashboard.
          if (input.role && input.role !== 'admin') {
            throw badRequest('You cannot remove your own admin role.');
          }
          if (input.status === 'suspended')
            throw badRequest('You cannot suspend your own account.');
        }
        if (input.extendTrialDays !== undefined) {
          if (
            input.plan !== undefined ||
            input.status !== undefined ||
            input.trialEndsAt !== undefined
          ) {
            throw badRequest(
              'Extending the trial cannot be combined with plan, status or trial end.',
            );
          }
          if (stored === 'suspended') {
            throw badRequest(
              'This account is suspended. Set its status to active or trialing first.',
            );
          }
          const onTrial =
            target.plan === TRIAL_PLAN_KEY ||
            effectiveStatus({
              status: target.subscriptionStatus,
              trialEndsAt: target.trialEndsAt,
              currentPeriodEndsAt: target.currentPeriodEndsAt,
            }) === 'expired';
          if (!onTrial) {
            throw badRequest('This user is on a paid plan. Change their plan or end date instead.');
          }
        }

        if (input.renewMonths !== undefined) {
          if (input.extendTrialDays !== undefined || input.currentPeriodEndsAt !== undefined) {
            throw badRequest(
              'Renewing a plan cannot be combined with extending a trial or a manual end date.',
            );
          }
          if (stored === 'suspended' && input.status !== 'active') {
            throw badRequest('This account is suspended. Set its status to active first.');
          }
          const effectivePlan = input.plan ?? target.plan;
          if (effectivePlan === TRIAL_PLAN_KEY) {
            throw badRequest('Use “extend trial” for accounts on the trial plan.');
          }
        }

        const patch: Partial<typeof users.$inferInsert> = {};
        const events: { type: SubscriptionEventType; data: Record<string, unknown> }[] = [];

        if (input.plan !== undefined) {
          const planChanged = input.plan !== target.plan;
          const nextPlan = await loadPlan(tx, input.plan);
          if (!nextPlan) throw badRequest('Unknown plan.');
          if (planChanged) {
            patch.plan = input.plan;
            events.push({ type: 'plan_changed', data: { from: target.plan, to: input.plan } });
          }
          const lapsed =
            effectiveStatus({
              status: stored,
              trialEndsAt: target.trialEndsAt,
              currentPeriodEndsAt: target.currentPeriodEndsAt,
            }) === 'expired';
          // Handing someone a paid plan (or renewing the one they are on) makes the account active.
          // A suspension is never lifted implicitly: set the status explicitly for that.
          if (
            input.status === undefined &&
            input.plan !== TRIAL_PLAN_KEY &&
            stored !== 'suspended' &&
            (planChanged || lapsed)
          ) {
            patch.subscriptionStatus = 'active';
          }
          if (
            input.currentPeriodEndsAt === undefined &&
            target.currentPeriodEndsAt &&
            target.currentPeriodEndsAt <= now &&
            (planChanged || patch.subscriptionStatus === 'active')
          ) {
            patch.currentPeriodEndsAt = null;
          }
          let grantedMonths = false;
          if (target.requestedPlan === input.plan) {
            patch.requestedPlan = null;
            patch.requestedMonths = null;
            patch.planRequestedAt = null;
            // Approving a request also grants the term the user asked for, unless the admin
            // typed an end date. Renewing a running period of the same plan extends it.
            if (
              target.requestedMonths &&
              input.currentPeriodEndsAt === undefined &&
              input.renewMonths === undefined
            ) {
              const running =
                !planChanged &&
                stored === 'active' &&
                target.currentPeriodEndsAt &&
                target.currentPeriodEndsAt > now;
              const base = running ? target.currentPeriodEndsAt! : now;
              const anchorDay = running
                ? (target.billingAnchorDay ?? base.getUTCDate())
                : now.getUTCDate();
              patch.currentPeriodEndsAt = addMonths(base, target.requestedMonths, anchorDay);
              patch.billingAnchorDay = anchorDay;
              grantedMonths = true;
              events.push({
                type: 'period_changed',
                data: {
                  field: 'currentPeriodEndsAt',
                  from: iso(target.currentPeriodEndsAt),
                  to: iso(patch.currentPeriodEndsAt),
                  months: target.requestedMonths,
                },
              });
            }
          }
          // Assigning a paid plan directly without a manual end date starts a 1-month period
          // anchored to today's purchase day (e.g. 15 Dec -> 15 Jan).
          if (
            !grantedMonths &&
            planChanged &&
            nextPlan.priceMonthlyCents > 0 &&
            input.currentPeriodEndsAt === undefined &&
            input.renewMonths === undefined &&
            stored !== 'suspended'
          ) {
            const anchorDay = now.getUTCDate();
            patch.currentPeriodEndsAt = addMonths(now, 1, anchorDay);
            patch.billingAnchorDay = anchorDay;
            events.push({
              type: 'period_changed',
              data: {
                field: 'currentPeriodEndsAt',
                from: iso(target.currentPeriodEndsAt),
                to: iso(patch.currentPeriodEndsAt),
                months: 1,
              },
            });
          }
        }
        if (
          input.status === 'active' &&
          input.currentPeriodEndsAt === undefined &&
          target.currentPeriodEndsAt &&
          target.currentPeriodEndsAt <= now
        ) {
          patch.currentPeriodEndsAt = null;
        }
        if (input.status !== undefined) patch.subscriptionStatus = input.status;
        if (input.trialEndsAt !== undefined) {
          patch.trialEndsAt = input.trialEndsAt ? new Date(input.trialEndsAt) : null;
        }
        if (input.currentPeriodEndsAt !== undefined) {
          patch.currentPeriodEndsAt = input.currentPeriodEndsAt
            ? new Date(input.currentPeriodEndsAt)
            : null;
          patch.billingAnchorDay = patch.currentPeriodEndsAt
            ? patch.currentPeriodEndsAt.getUTCDate()
            : null;
        }
        if (input.renewMonths !== undefined) {
          const running =
            stored === 'active' && target.currentPeriodEndsAt && target.currentPeriodEndsAt > now;
          const base = running ? target.currentPeriodEndsAt! : now;
          const anchorDay = running
            ? (target.billingAnchorDay ?? base.getUTCDate())
            : now.getUTCDate();
          patch.currentPeriodEndsAt = addMonths(base, input.renewMonths, anchorDay);
          patch.billingAnchorDay = anchorDay;
          patch.subscriptionStatus = 'active';
          events.push({
            type: 'period_changed',
            data: {
              field: 'currentPeriodEndsAt',
              from: iso(target.currentPeriodEndsAt),
              to: iso(patch.currentPeriodEndsAt),
              months: input.renewMonths,
            },
          });
        }
        if (input.extendTrialDays !== undefined) {
          const base = target.trialEndsAt && target.trialEndsAt > now ? target.trialEndsAt : now;
          patch.trialEndsAt = addDays(base, input.extendTrialDays);
          patch.subscriptionStatus = 'trialing';
          if (target.plan !== TRIAL_PLAN_KEY) {
            patch.plan = TRIAL_PLAN_KEY;
            events.push({ type: 'plan_changed', data: { from: target.plan, to: TRIAL_PLAN_KEY } });
          }
          events.push({
            type: 'trial_extended',
            data: { days: input.extendTrialDays, endsAt: patch.trialEndsAt.toISOString() },
          });
        }
        if (patch.subscriptionStatus && patch.subscriptionStatus !== target.subscriptionStatus) {
          events.push({
            type: 'status_changed',
            data: { from: target.subscriptionStatus, to: patch.subscriptionStatus },
          });
        }
        if (input.trialEndsAt !== undefined) {
          events.push({
            type: 'period_changed',
            data: {
              field: 'trialEndsAt',
              from: iso(target.trialEndsAt),
              to: iso(patch.trialEndsAt ?? null),
            },
          });
        }
        if (input.currentPeriodEndsAt !== undefined) {
          events.push({
            type: 'period_changed',
            data: {
              field: 'currentPeriodEndsAt',
              from: iso(target.currentPeriodEndsAt),
              to: iso(patch.currentPeriodEndsAt ?? null),
            },
          });
        }
        if (input.role !== undefined && input.role !== target.role) {
          patch.role = input.role;
          events.push({ type: 'role_changed', data: { from: target.role, to: input.role } });
        }
        if (input.extraTours !== undefined && input.extraTours !== target.extraTours) {
          patch.extraTours = input.extraTours;
          events.push({
            type: 'limits_changed',
            data: { field: 'extraTours', from: target.extraTours, to: input.extraTours },
          });
        }
        if (input.extraScenes !== undefined && input.extraScenes !== target.extraScenes) {
          patch.extraScenes = input.extraScenes;
          events.push({
            type: 'limits_changed',
            data: { field: 'extraScenes', from: target.extraScenes, to: input.extraScenes },
          });
        }
        if (input.clearRequest && target.requestedPlan) {
          patch.requestedPlan = null;
          patch.requestedMonths = null;
          patch.planRequestedAt = null;
          events.push({ type: 'plan_request_dismissed', data: { plan: target.requestedPlan } });
        }

        // A "trialing" account without a future end date would silently count as expired.
        const finalStatus = patch.subscriptionStatus ?? target.subscriptionStatus;
        const finalTrialEnd = 'trialEndsAt' in patch ? patch.trialEndsAt : target.trialEndsAt;
        if (
          finalStatus === 'trialing' &&
          (input.status !== undefined || input.trialEndsAt !== undefined) &&
          !(finalTrialEnd && finalTrialEnd > now)
        ) {
          throw badRequest('A trial needs an end date in the future (or use “extend trial”).');
        }

        if (Object.keys(patch).length) {
          await tx
            .update(users)
            .set({ ...patch, updatedAt: now })
            .where(eq(users.id, id));
          for (const ev of events) {
            await recordEvent(tx, { userId: id, actorId: actor.id, ...ev });
          }
        }
      });
      // Every renewal or plan change recounts the user's projects and frames against the new terms.
      if (input.plan !== undefined || input.renewMonths !== undefined) {
        await checkCurrentCycle(db, id, now);
      }
      res.json({ user: await loadDetail(id) });
    }),
  );

  /** Runs the usage check for the current cycle now (it also runs on every renewal). */
  router.post(
    '/users/:id/check-usage',
    ah(async (req, res) => {
      const { id } = parse(uuidParamSchema, req.params);
      const user = await loadDetail(id);
      const filed = await checkCurrentCycle(db, id);
      res.json({ filed, user: filed ? await loadDetail(id) : user });
    }),
  );

  // ---- tours (freeze / unfreeze) ----

  router.patch(
    '/tours/:id',
    ah(async (req, res) => {
      const { id } = parse(uuidParamSchema, req.params);
      const input = parse(adminUpdateTourSchema, req.body);
      const [tour] = await db.select().from(tours).where(eq(tours.id, id)).limit(1);
      if (!tour) throw notFound('Tour');
      const now = new Date();
      const editableUntil = 'freeze' in input ? now : addMonths(now, input.unfreezeMonths);
      await db.transaction(async (tx) => {
        await tx.update(tours).set({ editableUntil }).where(eq(tours.id, id));
        await recordEvent(tx, {
          userId: tour.ownerId,
          actorId: currentUser(req).id,
          type: 'freeze' in input ? 'tour_frozen' : 'tour_unfrozen',
          data: {
            tourId: tour.id,
            title: tour.title,
            from: iso(tour.editableUntil),
            to: iso(editableUntil),
          },
        });
      });
      res.json({ user: await loadDetail(tour.ownerId) });
    }),
  );

  // ---- issues found by the monthly usage check ----

  router.get(
    '/issues',
    ah(async (req, res) => {
      const q = parse(adminIssueListQuerySchema, req.query);
      const conditions: SQL[] = [];
      if (q.status !== 'all') conditions.push(eq(adminIssues.status, q.status));
      if (q.userId) conditions.push(eq(adminIssues.userId, q.userId));
      const where = conditions.length ? and(...conditions) : undefined;
      const owner = alias(users, 'owner');
      const resolver = alias(users, 'resolver');
      const [[totalRow], rows] = await Promise.all([
        db.select({ n: count() }).from(adminIssues).where(where),
        db
          .select({
            issue: adminIssues,
            userEmail: owner.email,
            tourTitle: tours.title,
            resolvedByEmail: resolver.email,
          })
          .from(adminIssues)
          .innerJoin(owner, eq(owner.id, adminIssues.userId))
          .leftJoin(tours, eq(tours.id, adminIssues.tourId))
          .leftJoin(resolver, eq(resolver.id, adminIssues.resolvedBy))
          .where(where)
          .orderBy(desc(adminIssues.createdAt), asc(adminIssues.id))
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize),
      ]);
      const body: AdminIssueListDTO = {
        issues: rows.map((r) => ({
          id: r.issue.id,
          userId: r.issue.userId,
          userEmail: r.userEmail,
          tourId: r.issue.tourId,
          tourTitle: r.tourTitle,
          type: r.issue.type,
          message: r.issue.message,
          data: r.issue.data,
          status: r.issue.status,
          cycleStart: r.issue.cycleStart.toISOString(),
          createdAt: r.issue.createdAt.toISOString(),
          resolvedAt: iso(r.issue.resolvedAt),
          resolvedByEmail: r.resolvedByEmail,
        })),
        total: totalRow?.n ?? 0,
        page: q.page,
        pageSize: q.pageSize,
      };
      res.json(body);
    }),
  );

  router.patch(
    '/issues/:id',
    ah(async (req, res) => {
      const { id } = parse(uuidParamSchema, req.params);
      const { status } = parse(adminUpdateIssueSchema, req.body);
      const resolved = status === 'resolved';
      const [row] = await db
        .update(adminIssues)
        .set({
          status,
          resolvedAt: resolved ? new Date() : null,
          resolvedBy: resolved ? currentUser(req).id : null,
        })
        .where(eq(adminIssues.id, id))
        .returning({ id: adminIssues.id });
      if (!row) throw notFound('Issue');
      res.status(204).end();
    }),
  );

  // ---- plans ----

  async function loadAdminPlans(key?: string): Promise<AdminPlanDTO[]> {
    const rows = await db
      .select()
      .from(plans)
      .where(key ? eq(plans.key, key) : undefined)
      .orderBy(asc(plans.sortOrder), asc(plans.name));
    const counts = await db
      .select({ plan: users.plan, n: count() })
      .from(users)
      .groupBy(users.plan);
    const byKey = new Map(counts.map((c) => [c.plan, c.n]));
    return rows.map((p) => ({
      ...toPlanDTO(p),
      userCount: byKey.get(p.key) ?? 0,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  router.get(
    '/plans',
    ah(async (_req, res) => {
      res.json({ plans: await loadAdminPlans() });
    }),
  );

  router.post(
    '/plans',
    ah(async (req, res) => {
      const input = parse(createPlanSchema, req.body);
      const [row] = await db.insert(plans).values(input).onConflictDoNothing().returning();
      if (!row) throw conflict('plan_exists', `A plan with the key “${input.key}” already exists.`);
      const [plan] = await loadAdminPlans(row.key);
      res.status(201).json({ plan });
    }),
  );

  router.patch(
    '/plans/:key',
    ah(async (req, res) => {
      const { key } = parse(planKeyParamSchema, req.params);
      const input = parse(updatePlanSchema, req.body);
      const existing = await loadPlan(db, key);
      if (!existing) throw notFound('Plan');
      if (existing.isSystem && input.isPublic) {
        throw badRequest('The trial plan cannot be offered on the Plans page.');
      }
      if (Object.keys(input).length) {
        await db
          .update(plans)
          .set({ ...input, updatedAt: new Date() })
          .where(eq(plans.key, key));
      }
      const [plan] = await loadAdminPlans(key);
      res.json({ plan });
    }),
  );

  router.delete(
    '/plans/:key',
    ah(async (req, res) => {
      const { key } = parse(planKeyParamSchema, req.params);
      const existing = await loadPlan(db, key);
      if (!existing) throw notFound('Plan');
      if (existing.isSystem) throw badRequest('System plans cannot be deleted.');
      const [inUse] = await db.select({ n: count() }).from(users).where(eq(users.plan, key));
      if (inUse && inUse.n > 0) {
        throw conflict(
          'plan_in_use',
          `${inUse.n} user${inUse.n === 1 ? ' is' : 's are'} on this plan. Move them to another plan first, or hide the plan instead.`,
        );
      }
      try {
        await db.delete(plans).where(eq(plans.key, key));
      } catch (err) {
        // Someone was moved onto the plan between the check above and the delete.
        if ((err as { code?: string }).code === '23503') {
          throw conflict('plan_in_use', 'Users are on this plan. Move them to another plan first.');
        }
        throw err;
      }
      res.status(204).end();
    }),
  );

  return router;
}
