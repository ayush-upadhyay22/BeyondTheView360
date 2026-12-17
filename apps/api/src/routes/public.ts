import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import { plans, tours, tourViewsDaily, users } from '@btv/core';
import { shareIdParamSchema } from '@btv/shared';
import { z } from 'zod';
import type { AppDeps } from '../deps.js';
import { forbidden, notFound } from '../errors.js';
import { ah } from '../middleware.js';
import { canViewTour } from '../services/access.js';
import { publicTourToDTO } from '../services/dto.js';
import { resolveEntitlements } from '../services/subscription.js';
import { parse } from '../validate.js';

/**
 * Unauthenticated endpoints behind the public page (/t/:shareId) and embed (/embed/:shareId).
 * Private tours are visible only to their owner and otherwise look exactly like missing ones.
 */
export function publicRouter({ db, storage, limiters }: AppDeps) {
  const router = Router();

  // EXTENSION POINT (custom domains): resolve the tour from the request Host header via a
  // `custom_domains` table before falling back to the share id.
  async function loadVisibleTour(shareId: string, viewerId: string | undefined) {
    const [tour] = await db.select().from(tours).where(eq(tours.shareId, shareId)).limit(1);
    if (!tour || !canViewTour(tour, viewerId)) throw notFound('Tour');
    const [ownerRow] = await db
      .select({ user: users, plan: plans })
      .from(users)
      .leftJoin(plans, eq(plans.key, users.plan))
      .where(eq(users.id, tour.ownerId))
      .limit(1);
    const owner = ownerRow ? resolveEntitlements(ownerRow.user, ownerRow.plan) : null;
    // A suspended account's tours go offline (the owner can still see them). Tours of expired
    // trials stay viewable so existing links do not break, but they cannot be embedded.
    if (owner?.status === 'suspended' && viewerId !== tour.ownerId) throw notFound('Tour');
    return { tour, owner };
  }

  router.get(
    '/tours/:shareId',
    ah(async (req, res) => {
      const { shareId } = parse(shareIdParamSchema, req.params);
      const { embed } = parse(
        z.object({ embed: z.literal('1').optional() }).passthrough(),
        req.query,
      );
      const { tour, owner } = await loadVisibleTour(shareId, req.user?.id);
      // Embedding is a plan feature. The embed page asks with ?embed=1, so this is a soft gate:
      // it keeps the supported iframe flow honest rather than hiding data that is public anyway.
      if (embed && !(owner?.canEdit && owner.features.includes('embedding'))) {
        throw forbidden('This tour cannot be embedded.');
      }
      // Signed media URLs are embedded, so responses must not be shared by caches.
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ tour: await publicTourToDTO(db, storage, tour) });
    }),
  );

  /**
   * Privacy-friendly view counting: no cookies, IPs or user agents are stored. The client sends
   * one ping per browser session; we only keep an aggregate counter per tour and per day.
   * The owner's own views are not counted.
   */
  router.post(
    '/tours/:shareId/views',
    limiters.publicView,
    ah(async (req, res) => {
      const { shareId } = parse(shareIdParamSchema, req.params);
      const { tour } = await loadVisibleTour(shareId, req.user?.id);
      if (req.user?.id !== tour.ownerId) {
        const day = new Date().toISOString().slice(0, 10);
        await db.transaction(async (tx) => {
          await tx
            .update(tours)
            .set({ viewCount: sql`${tours.viewCount} + 1` })
            .where(eq(tours.id, tour.id));
          await tx
            .insert(tourViewsDaily)
            .values({ tourId: tour.id, day, count: 1 })
            .onConflictDoUpdate({
              target: [tourViewsDaily.tourId, tourViewsDaily.day],
              set: { count: sql`${tourViewsDaily.count} + 1` },
            });
        });
      }
      res.status(204).end();
    }),
  );

  return router;
}
