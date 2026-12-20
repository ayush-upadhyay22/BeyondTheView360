import { and, count, eq, gte, lt, lte } from 'drizzle-orm';
import { cycleAnchorDay, usageCycle, type AdminIssueType, type UsageDTO } from '@btv/shared';
import { adminIssues, scenes, tours, users, type Database, type UserRow } from '@btv/core';
import { loadPlan, resolveEntitlements, type Entitlements } from './subscription.js';

export interface Cycle {
  start: Date;
  end: Date;
}

/** Tours created and scenes uploaded by the user within the cycle (deleted ones no longer count). */
export async function countUsage(
  db: Database,
  userId: string,
  cycle: Cycle,
): Promise<{ toursCreated: number; scenesUploaded: number }> {
  const [t] = await db
    .select({ n: count() })
    .from(tours)
    .where(
      and(
        eq(tours.ownerId, userId),
        gte(tours.createdAt, cycle.start),
        lt(tours.createdAt, cycle.end),
      ),
    );
  const [s] = await db
    .select({ n: count() })
    .from(scenes)
    .innerJoin(tours, eq(scenes.tourId, tours.id))
    .where(
      and(
        eq(tours.ownerId, userId),
        gte(scenes.createdAt, cycle.start),
        lt(scenes.createdAt, cycle.end),
      ),
    );
  return { toursCreated: t?.n ?? 0, scenesUploaded: s?.n ?? 0 };
}

export async function usageFor(db: Database, userId: string, e: Entitlements): Promise<UsageDTO> {
  const used = await countUsage(db, userId, e.cycle);
  return {
    cycleStart: e.cycle.start.toISOString(),
    cycleEnd: e.cycle.end.toISOString(),
    ...used,
    maxTours: e.limits.maxTours,
    maxTotalScenes: e.limits.maxTotalScenes ?? null,
  };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Recounts a user's tours and frames for one usage cycle against their current plan (plus
 * extras) and files an admin issue for anything over a limit. Safe to re-run: an issue is
 * filed once per type, tour and cycle. Returns how many new issues were filed.
 */
export async function runUsageCheck(
  db: Database,
  user: UserRow,
  cycle: Cycle,
  now: Date = new Date(),
): Promise<number> {
  const { limits } = resolveEntitlements(user, await loadPlan(db, user.plan), now);
  const used = await countUsage(db, user.id, cycle);
  const found: {
    type: AdminIssueType;
    tourId: string | null;
    message: string;
    data: Record<string, unknown>;
  }[] = [];

  if (used.toursCreated > limits.maxTours) {
    found.push({
      type: 'projects_over_limit',
      tourId: null,
      message: `${used.toursCreated} projects were created in the cycle starting ${day(cycle.start)}; the plan allows ${limits.maxTours}.`,
      data: { used: used.toursCreated, limit: limits.maxTours, plan: user.plan },
    });
  }
  if (limits.maxTotalScenes !== undefined && used.scenesUploaded > limits.maxTotalScenes) {
    found.push({
      type: 'frames_over_limit',
      tourId: null,
      message: `${used.scenesUploaded} frames were uploaded in the cycle starting ${day(cycle.start)}; the plan allows ${limits.maxTotalScenes}.`,
      data: { used: used.scenesUploaded, limit: limits.maxTotalScenes, plan: user.plan },
    });
  }
  const perTour = await db
    .select({ id: tours.id, title: tours.title, n: count(scenes.id) })
    .from(tours)
    .leftJoin(scenes, eq(scenes.tourId, tours.id))
    .where(eq(tours.ownerId, user.id))
    .groupBy(tours.id, tours.title);
  for (const t of perTour) {
    if (t.n > limits.maxScenesPerTour) {
      found.push({
        type: 'project_over_frame_limit',
        tourId: t.id,
        message: `"${t.title}" has ${t.n} frames; the plan allows ${limits.maxScenesPerTour} per project.`,
        data: { used: t.n, limit: limits.maxScenesPerTour, plan: user.plan },
      });
    }
  }

  let filed = 0;
  for (const issue of found) {
    const inserted = await db
      .insert(adminIssues)
      .values({
        ...issue,
        userId: user.id,
        cycleStart: cycle.start,
        dedupeKey: `${issue.type}:${user.id}:${issue.tourId ?? '-'}:${cycle.start.toISOString()}`,
      })
      .onConflictDoNothing()
      .returning({ id: adminIssues.id });
    filed += inserted.length;
  }
  return filed;
}

/** Checks the cycle containing `now` for one user (used right after an admin renewal). */
export async function checkCurrentCycle(db: Database, userId: string, now: Date = new Date()) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return 0;
  const filed = await runUsageCheck(db, user, usageCycle(cycleAnchorDay(user), now), now);
  await db.update(users).set({ usageCheckedAt: now }).where(eq(users.id, userId));
  return filed;
}

/**
 * Renewal check for every user whose usage cycle rolled over since their last check: recounts
 * the cycle that just ended. Run periodically by the host; processes at most `batch` users.
 */
export async function runDueUsageChecks(
  db: Database,
  now: Date = new Date(),
  batch = 200,
): Promise<{ checked: number; filed: number }> {
  // Cycle starts depend on each user's billing day, so the due test runs here, on a narrow select.
  const rows = await db
    .select({
      id: users.id,
      billingAnchorDay: users.billingAnchorDay,
      currentPeriodEndsAt: users.currentPeriodEndsAt,
      createdAt: users.createdAt,
      usageCheckedAt: users.usageCheckedAt,
    })
    .from(users)
    .where(lte(users.usageCheckedAt, now))
    .orderBy(users.usageCheckedAt);
  const due = rows
    .map((u) => ({ u, current: usageCycle(cycleAnchorDay(u), now) }))
    .filter(({ u, current }) => u.usageCheckedAt.getTime() < current.start.getTime())
    .slice(0, batch);
  let filed = 0;
  for (const { u, current } of due) {
    const [user] = await db.select().from(users).where(eq(users.id, u.id)).limit(1);
    if (!user) continue;
    const ended = usageCycle(cycleAnchorDay(user), new Date(current.start.getTime() - 1));
    filed += await runUsageCheck(db, user, ended, now);
    await db.update(users).set({ usageCheckedAt: now }).where(eq(users.id, user.id));
  }
  return { checked: due.length, filed };
}
