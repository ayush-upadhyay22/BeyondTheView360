import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { CSRF_HEADER, CSRF_HEADER_VALUE, addMonths } from '@btv/shared';
import type {
  AdminIssueListDTO,
  AdminOverviewDTO,
  AdminUserDetailDTO,
  AdminUserListDTO,
  TourDTO,
  UsageDTO,
} from '@btv/shared';
import { scenes, tours, users } from '@btv/core';
import { ensureAdminAccount } from '../../src/auth/ensure-admin.js';
import { runDueUsageChecks } from '../../src/services/usage.js';
import { bootLight, integrationEnabled, signup, type LightStack } from './helpers.js';

type Account = Awaited<ReturnType<typeof signup>>;

describe.skipIf(!integrationEnabled)('subscriptions, plan limits and the admin dashboard', () => {
  let stack: LightStack;
  let admin: Account;
  const key = `t${Date.now().toString(36)}`; // plan keys created by this run

  const userId = async (a: Account) => {
    const [row] = await stack.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, a.email));
    return row!.id;
  };
  const patchUser = async (a: Account, body: object) =>
    admin.send('patch', `/api/admin/users/${await userId(a)}`, body);

  beforeAll(async () => {
    stack = await bootLight();
    admin = await signup(stack.app, 'admin');
    await stack.db.update(users).set({ role: 'admin' }).where(eq(users.email, admin.email));
  });
  afterAll(async () => {
    await stack.close();
  });

  it('puts every new account on a 7-day trial of the trial plan', async () => {
    const a = await signup(stack.app);
    expect(a.user.role).toBe('user');
    expect(a.user.plan).toBe('trial');
    expect(a.user.subscription).toMatchObject({ status: 'trialing', canEdit: true, daysLeft: 7 });
    expect(a.user.features).toContain('floorPlan');
    const me = await a.agent.get('/api/auth/me');
    expect(me.body.user.subscription.status).toBe('trialing');
  });

  it('keeps the admin API away from everyone else', async () => {
    const a = await signup(stack.app);
    expect((await a.agent.get('/api/admin/overview')).status).toBe(403);
    expect(
      (await a.send('patch', `/api/admin/users/${await userId(a)}`, { role: 'admin' })).status,
    ).toBe(403);
    expect(
      (await (await import('supertest')).default(stack.app).get('/api/admin/users')).status,
    ).toBe(401);
  });

  it('lets an admin list, filter and inspect users', async () => {
    const a = await signup(stack.app, 'findme');
    const list = await admin.agent
      .get('/api/admin/users')
      .query({ query: a.email.split('-')[0], status: 'trialing', plan: 'trial' });
    expect(list.status).toBe(200);
    const body = list.body as AdminUserListDTO;
    expect(body.users.some((u) => u.email === a.email && u.status === 'trialing')).toBe(true);
    expect(body.total).toBeGreaterThanOrEqual(1);

    const detail = await admin.agent.get(`/api/admin/users/${await userId(a)}`);
    expect((detail.body.user as AdminUserDetailDTO).events.map((e) => e.type)).toContain(
      'trial_started',
    );

    const overview = (await admin.agent.get('/api/admin/overview')).body as AdminOverviewDTO;
    expect(overview.totalUsers).toBeGreaterThan(0);
    expect(overview.byStatus.trialing).toBeGreaterThan(0);

    // Usage numbers: tours, images and bytes per user, and totals on the overview.
    const tour = (await a.send('post', '/api/tours', { title: 'Usage' })).body.tour;
    await stack.db.insert(scenes).values([
      {
        tourId: tour.id,
        name: 'A',
        originalKey: 'k/a',
        contentType: 'image/jpeg',
        sizeBytes: 1000,
      },
      {
        tourId: tour.id,
        name: 'B',
        originalKey: 'k/b',
        contentType: 'image/jpeg',
        sizeBytes: 2500,
      },
    ]);
    const usage = (
      (await admin.agent.get('/api/admin/users').query({ query: a.email })).body as AdminUserListDTO
    ).users[0]!;
    expect(usage).toMatchObject({ tourCount: 1, sceneCount: 2, storageBytes: 3500 });
    const biggest = (
      (await admin.agent.get('/api/admin/users').query({ sort: 'storage' }))
        .body as AdminUserListDTO
    ).users[0]!;
    expect(biggest.storageBytes).toBeGreaterThanOrEqual(3500);
    const after = (await admin.agent.get('/api/admin/overview')).body as AdminOverviewDTO;
    expect(after.totalTours).toBeGreaterThanOrEqual(1);
    expect(after.totalScenes).toBeGreaterThanOrEqual(2);
    expect(after.totalStorageBytes).toBeGreaterThanOrEqual(3500);

    // LIKE wildcards in the search box are literal.
    const wild = await admin.agent.get('/api/admin/users').query({ query: '%' });
    expect((wild.body as AdminUserListDTO).total).toBe(0);
  });

  it('applies plan limits and features, and edits to a plan take effect immediately', async () => {
    const tiny = {
      key,
      name: 'Tiny',
      limits: { maxTours: 1, maxScenesPerTour: 2, maxUploadBytes: 2 * 1024 * 1024 },
      features: [],
      isPublic: true,
    };
    expect((await admin.send('post', '/api/admin/plans', tiny)).status).toBe(201);
    expect((await admin.send('post', '/api/admin/plans', tiny)).status).toBe(409);

    const a = await signup(stack.app);
    const assigned = await patchUser(a, { plan: key });
    expect(assigned.status).toBe(200);
    expect(assigned.body.user).toMatchObject({ plan: key, status: 'active' });

    const t1 = await a.send('post', '/api/tours', { title: 'One' });
    expect(t1.status).toBe(201);
    const t2 = await a.send('post', '/api/tours', { title: 'Two' });
    expect(t2.status).toBe(402);
    expect(t2.body.error.code).toBe('plan_limit');

    const tourId = t1.body.tour.id as string;
    for (const [method, url, body] of [
      ['post', `/api/tours/${tourId}/floor-plan/presign`, { contentType: 'image/webp', size: 10 }],
      ['post', `/api/tours/${tourId}/link-in-order`, {}],
      ['post', `/api/tours/${tourId}/auto-link-nearby`, {}],
    ] as const) {
      const res = await a.send(method, url, body);
      expect(res.status, url).toBe(403);
      expect(res.body.error.code).toBe('feature_unavailable');
    }
    expect((await a.agent.get(`/api/tours/${tourId}/stats`)).body.error.code).toBe(
      'feature_unavailable',
    );
    const big = await a.send('post', '/api/scenes/presign', {
      tourId,
      filename: 'a.jpg',
      contentType: 'image/jpeg',
      size: 3 * 1024 * 1024,
    });
    expect(big.status).toBe(413);

    // Public viewing works, embedding is a plan feature.
    await a.send('patch', `/api/tours/${tourId}`, { visibility: 'public' });
    const shareId = t1.body.tour.shareId as string;
    const viewer = (await import('supertest')).default(stack.app);
    expect((await viewer.get(`/api/public/tours/${shareId}`)).status).toBe(200);
    expect((await viewer.get(`/api/public/tours/${shareId}?embed=1`)).status).toBe(403);

    // Raise the plan: the very next request sees it.
    const edit = await admin.send('patch', `/api/admin/plans/${key}`, {
      limits: { maxTours: 5, maxScenesPerTour: 2, maxUploadBytes: 2 * 1024 * 1024 },
      features: ['embedding', 'analytics'],
    });
    expect(edit.status).toBe(200);
    expect((await a.send('post', '/api/tours', { title: 'Two' })).status).toBe(201);
    expect((await a.agent.get(`/api/tours/${tourId}/stats`)).status).toBe(200);
    expect((await viewer.get(`/api/public/tours/${shareId}?embed=1`)).status).toBe(200);

    // Everything customers see about a plan comes from the database: an admin edit through the
    // API changes the public catalogue straight away, with no code change.
    const priced = await admin.send('patch', `/api/admin/plans/${key}`, {
      name: 'Tiny Plus',
      priceMonthlyCents: 50000,
      termPrices: { '3': 140000 },
      listPrices: { '1': 100000 },
      limits: {
        maxTours: 7,
        maxScenesPerTour: 40,
        maxTotalScenes: 40,
        maxUploadBytes: 2 * 1024 * 1024,
      },
    });
    expect(priced.status).toBe(200);
    const catalogue = (await viewer.get('/api/plans')).body.plans as {
      key: string;
      name: string;
      priceMonthlyCents: number;
      termPrices: object;
      listPrices: object;
      limits: object;
    }[];
    expect(catalogue.find((p) => p.key === key)).toMatchObject({
      name: 'Tiny Plus',
      priceMonthlyCents: 50000,
      termPrices: { '3': 140000 },
      listPrices: { '1': 100000 },
      limits: { maxTours: 7, maxScenesPerTour: 40, maxTotalScenes: 40 },
    });
  });

  it('makes expired and suspended accounts read-only', async () => {
    const a = await signup(stack.app);
    const tour = (await a.send('post', '/api/tours', { title: 'Mine' })).body.tour;
    await a.send('patch', `/api/tours/${tour.id}`, { visibility: 'public' });

    // The trial runs out by date alone, nobody has to flip a column.
    await stack.db
      .update(users)
      .set({ trialEndsAt: new Date(Date.now() - 1000) })
      .where(eq(users.email, a.email));
    const me = (await a.agent.get('/api/auth/me')).body.user;
    expect(me.subscription).toMatchObject({
      status: 'expired',
      storedStatus: 'trialing',
      canEdit: false,
    });

    const blocked = await a.send('post', '/api/tours', { title: 'Nope' });
    expect(blocked.status).toBe(402);
    expect(blocked.body.error.code).toBe('subscription_inactive');
    expect((await a.send('patch', `/api/tours/${tour.id}`, { title: 'x' })).status).toBe(402);
    expect((await a.agent.get('/api/tours')).status).toBe(200);
    expect((await a.agent.get(`/api/tours/${tour.id}`)).status).toBe(200);

    const expired = (
      await admin.agent.get('/api/admin/users').query({ status: 'expired', query: a.email })
    ).body as AdminUserListDTO;
    expect(expired.users.map((u) => u.email)).toContain(a.email);

    // Expired tours stay viewable but cannot be embedded.
    const viewer = (await import('supertest')).default(stack.app);
    expect((await viewer.get(`/api/public/tours/${tour.shareId}`)).status).toBe(200);
    expect((await viewer.get(`/api/public/tours/${tour.shareId}?embed=1`)).status).toBe(403);

    // An admin extends the trial.
    const ext = await patchUser(a, { extendTrialDays: 14 });
    expect(ext.status).toBe(200);
    expect(ext.body.user).toMatchObject({ status: 'trialing', plan: 'trial' });
    expect(ext.body.user.daysLeft).toBe(14);
    expect((await a.send('post', '/api/tours', { title: 'Back' })).status).toBe(201);

    // Suspension also takes the public tours offline, but not for their owner.
    expect((await patchUser(a, { status: 'suspended' })).status).toBe(200);
    expect((await a.send('post', '/api/tours', { title: 'Nope' })).status).toBe(402);
    expect((await viewer.get(`/api/public/tours/${tour.shareId}`)).status).toBe(404);
    expect((await a.agent.get(`/api/public/tours/${tour.shareId}`)).status).toBe(200);
    // A suspended account is frozen completely, deletes included.
    expect((await a.send('delete', `/api/tours/${tour.id}`)).status).toBe(402);
    // Neither a plan change nor a trial extension lifts a suspension silently.
    const moved = await patchUser(a, { plan: 'pro' });
    expect(moved.body.user).toMatchObject({ plan: 'pro', status: 'suspended' });
    expect((await patchUser(a, { extendTrialDays: 3 })).status).toBe(400);
    expect((await patchUser(a, { status: 'active' })).body.user.status).toBe('active');
    expect((await a.send('delete', `/api/tours/${tour.id}`)).status).toBe(204);

    const events = (await admin.agent.get(`/api/admin/users/${await userId(a)}`)).body
      .user as AdminUserDetailDTO;
    expect(events.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['trial_extended', 'status_changed']),
    );
    expect(events.events.find((e) => e.type === 'trial_extended')?.actorEmail).toBe(admin.email);
  });

  it('handles the plan request → approve flow', async () => {
    const a = await signup(stack.app);
    const plans = await a.agent.get('/api/plans');
    const keys = (plans.body.plans as { key: string }[]).map((p) => p.key);
    expect(keys).toEqual(expect.arrayContaining(['design-studio', 'interior-studio']));
    expect(keys).not.toContain('trial');
    expect(keys).not.toContain('pro'); // retired placeholder, hidden by migration 0004

    expect((await a.send('post', '/api/subscription/request', { plan: 'trial' })).status).toBe(404);
    expect((await a.send('post', '/api/subscription/request', { plan: 'pro' })).status).toBe(404);
    const req = await a.send('post', '/api/subscription/request', { plan: 'design-studio' });
    expect(req.status).toBe(201);
    expect(req.body.user.subscription.requestedPlan).toBe('design-studio');

    const pending = (
      await admin.agent.get('/api/admin/users').query({ requested: '1', query: a.email })
    ).body as AdminUserListDTO;
    expect(pending.users[0]?.requestedPlan).toBe('design-studio');

    const approved = await patchUser(a, { plan: 'design-studio' });
    expect(approved.body.user).toMatchObject({
      plan: 'design-studio',
      status: 'active',
      requestedPlan: null,
    });
    const me = (await a.agent.get('/api/auth/me')).body.user;
    expect(me.limits).toMatchObject({ maxTours: 3, maxTotalScenes: 30 });

    const cancel = await a.send('delete', '/api/subscription/request');
    expect(cancel.status).toBe(200);
  });

  it('lets an expired account clean up, renew the same plan, and not spam its history', async () => {
    const a = await signup(stack.app);
    expect((await patchUser(a, { plan: 'design-studio' })).status).toBe(200);
    const tour = (await a.send('post', '/api/tours', { title: 'Old' })).body.tour;
    await stack.db
      .update(users)
      .set({ currentPeriodEndsAt: new Date(Date.now() - 1000) })
      .where(eq(users.email, a.email));
    expect((await a.agent.get('/api/auth/me')).body.user.subscription.status).toBe('expired');

    // Expired accounts may delete (to get under a limit) but not create.
    expect((await a.send('post', '/api/tours', { title: 'Nope' })).status).toBe(402);

    // Asking twice for the same plan records one event; renewing it re-activates the account.
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio' })).status,
    ).toBe(201);
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio' })).status,
    ).toBe(200);
    const before = (await admin.agent.get(`/api/admin/users/${await userId(a)}`)).body
      .user as AdminUserDetailDTO;
    expect(before.events.filter((e) => e.type === 'plan_requested')).toHaveLength(1);

    const renewed = await patchUser(a, { plan: 'design-studio' });
    expect(renewed.status).toBe(200);
    expect(renewed.body.user).toMatchObject({
      plan: 'design-studio',
      status: 'active',
      requestedPlan: null,
    });
    expect((await a.send('delete', `/api/tours/${tour.id}`)).status).toBe(204);
  });

  it('sells plans by term: pricing, request validation and the approved period', async () => {
    const plans = (await (await signup(stack.app)).agent.get('/api/plans')).body.plans as {
      key: string;
      currency: string;
      priceMonthlyCents: number;
      termPrices: Record<string, number>;
      listPrices: Record<string, number>;
      limits: { maxTours: number; maxTotalScenes?: number };
    }[];
    const design = plans.find((p) => p.key === 'design-studio')!;
    const interior = plans.find((p) => p.key === 'interior-studio')!;
    expect(design).toMatchObject({
      currency: 'INR',
      priceMonthlyCents: 74900,
      termPrices: { '3': 222900, '12': 872900 },
      listPrices: { '1': 149800, '3': 445800, '12': 1745800 },
      limits: { maxTours: 3, maxTotalScenes: 30 },
    });
    expect(interior).toMatchObject({
      priceMonthlyCents: 149900,
      termPrices: { '3': 445900, '12': 1745900 },
      listPrices: { '1': 299800, '3': 891800, '12': 3491800 },
      limits: { maxTours: 6, maxTotalScenes: 60 },
    });

    const a = await signup(stack.app);
    // Only 1, 3 and 12 month terms exist; a plan must be sold for the term asked.
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio', months: 6 }))
        .status,
    ).toBe(400);
    const only = `${key}m`;
    expect(
      (
        await admin.send('post', '/api/admin/plans', {
          key: only,
          name: 'Monthly only',
          priceMonthlyCents: 1000,
          limits: { maxTours: 1, maxScenesPerTour: 1, maxUploadBytes: 2 * 1024 * 1024 },
          features: [],
          isPublic: true,
        })
      ).status,
    ).toBe(201);
    expect(
      (await a.send('post', '/api/subscription/request', { plan: only, months: 3 })).status,
    ).toBe(400);

    const req = await a.send('post', '/api/subscription/request', {
      plan: 'design-studio',
      months: 3,
    });
    expect(req.status).toBe(201);
    expect(req.body.user.subscription).toMatchObject({
      requestedPlan: 'design-studio',
      requestedMonths: 3,
    });
    // Same plan, other term: replaces the request instead of being ignored.
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio', months: 12 }))
        .status,
    ).toBe(201);
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio', months: 3 }))
        .status,
    ).toBe(201);

    // Approving grants the requested term.
    const approved = await patchUser(a, { plan: 'design-studio' });
    expect(approved.status).toBe(200);
    const ends = new Date(approved.body.user.currentPeriodEndsAt as string).getTime();
    const expected = addMonths(new Date(), 3).getTime();
    expect(Math.abs(ends - expected)).toBeLessThan(60_000);
    expect(approved.body.user).toMatchObject({ requestedPlan: null, requestedMonths: null });

    // Renewing while the period is still running extends it rather than restarting it.
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio', months: 1 }))
        .status,
    ).toBe(201);
    const renewed = await patchUser(a, { plan: 'design-studio' });
    expect(new Date(renewed.body.user.currentPeriodEndsAt as string).getTime()).toBeCloseTo(
      addMonths(new Date(ends), 1).getTime(),
      -4,
    );

    // An explicit date from the admin wins over the requested term.
    expect(
      (await a.send('post', '/api/subscription/request', { plan: 'design-studio', months: 12 }))
        .status,
    ).toBe(201);
    const manual = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const fixed = await patchUser(a, { plan: 'design-studio', currentPeriodEndsAt: manual });
    expect(fixed.body.user.currentPeriodEndsAt).toBe(manual);
  });

  it("caps scenes across all of a plan's tours, not just per tour", async () => {
    const pooled = `${key}p`;
    expect(
      (
        await admin.send('post', '/api/admin/plans', {
          key: pooled,
          name: 'Pooled',
          limits: {
            maxTours: 3,
            maxScenesPerTour: 3,
            maxTotalScenes: 3,
            maxUploadBytes: 2 * 1024 * 1024,
          },
          features: [],
          isPublic: false,
        })
      ).status,
    ).toBe(201);
    const a = await signup(stack.app);
    expect((await patchUser(a, { plan: pooled })).status).toBe(200);
    const t1 = (await a.send('post', '/api/tours', { title: 'One' })).body.tour.id as string;
    const t2 = (await a.send('post', '/api/tours', { title: 'Two' })).body.tour.id as string;
    const upload = (tourId: string) =>
      a.send('post', '/api/scenes/presign', {
        tourId,
        filename: 'a.jpg',
        contentType: 'image/jpeg',
        size: 1024 * 1024,
      });
    expect((await upload(t1)).status).toBe(201);
    expect((await upload(t1)).status).toBe(201);
    expect((await upload(t2)).status).toBe(201);
    // Each tour is under its own limit of 3, but the account is at its 3 in total.
    const over = await upload(t2);
    expect(over.status).toBe(402);
    expect(over.body.error.code).toBe('plan_limit');
    expect(over.body.error.message).toMatch(/across all your tours/);

    // Admin grants extra projects and frames on top of the plan: the user can create more straight away.
    const boosted = await patchUser(a, { extraTours: 1, extraScenes: 2 });
    expect(boosted.status).toBe(200);
    expect(boosted.body.user).toMatchObject({ extraTours: 1, extraScenes: 2 });
    const me = (await a.agent.get('/api/auth/me')).body.user;
    expect(me.limits).toMatchObject({ maxTours: 4, maxScenesPerTour: 5, maxTotalScenes: 5 });
    expect((await upload(t2)).status).toBe(201);
    expect((await upload(t2)).status).toBe(201);
    expect((await upload(t2)).status).toBe(402);
    // 2 tours already exist; plan(3) + extra(1) = 4 allowed.
    expect((await a.send('post', '/api/tours', { title: 'Three' })).status).toBe(201);
    expect((await a.send('post', '/api/tours', { title: 'Four' })).status).toBe(201);
    expect((await a.send('post', '/api/tours', { title: 'Five' })).status).toBe(402);

    const detail = (await admin.agent.get(`/api/admin/users/${await userId(a)}`)).body
      .user as AdminUserDetailDTO;
    expect(detail.events.filter((e) => e.type === 'limits_changed')).toHaveLength(2);
  });

  it('resets usage monthly, freezes old projects and files renewal issues', async () => {
    const monthly = `${key}c`;
    expect(
      (
        await admin.send('post', '/api/admin/plans', {
          key: monthly,
          name: 'Monthly',
          priceMonthlyCents: 100,
          limits: {
            maxTours: 1,
            maxScenesPerTour: 2,
            maxTotalScenes: 2,
            maxUploadBytes: 2 * 1024 * 1024,
            projectEditableMonths: 2,
          },
          features: [],
          isPublic: false,
        })
      ).status,
    ).toBe(201);
    const a = await signup(stack.app);
    const id = await userId(a);
    expect((await patchUser(a, { plan: monthly })).status).toBe(200);

    const first = await a.send('post', '/api/tours', { title: 'Old' });
    expect(first.status).toBe(201);
    const t1 = first.body.tour as TourDTO;
    expect(t1.frozen).toBe(false);
    expect(new Date(t1.editableUntil).getTime()).toBeGreaterThan(Date.now() + 55 * 86_400_000);
    const over = await a.send('post', '/api/tours', { title: 'Too many' });
    expect(over.status).toBe(402);
    expect(over.body.error.message).toMatch(/per month/);

    // A tour from a previous cycle no longer counts: the monthly allowance is back.
    await stack.db
      .update(tours)
      .set({ createdAt: new Date(Date.now() - 40 * 86_400_000) })
      .where(eq(tours.id, t1.id));
    const usage = (await a.agent.get('/api/subscription/usage')).body.usage as UsageDTO;
    expect(usage).toMatchObject({ toursCreated: 0, maxTours: 1, maxTotalScenes: 2 });
    const second = await a.send('post', '/api/tours', { title: 'New' });
    expect(second.status).toBe(201);
    const t2 = second.body.tour as TourDTO;

    // Once the editing window has passed the tour is frozen for the owner.
    await stack.db
      .update(tours)
      .set({ editableUntil: new Date(Date.now() - 1000) })
      .where(eq(tours.id, t1.id));
    const frozen = await a.send('patch', `/api/tours/${t1.id}`, { title: 'Renamed' });
    expect(frozen.status).toBe(423);
    expect(frozen.body.error.code).toBe('tour_frozen');
    expect(frozen.body.error.message).toMatch(/Contact the admin/);
    expect(
      (
        await a.send('post', '/api/scenes/presign', {
          tourId: t1.id,
          filename: 'a.jpg',
          contentType: 'image/jpeg',
          size: 1024 * 1024,
        })
      ).status,
    ).toBe(423);
    expect((await a.agent.get(`/api/tours/${t1.id}`)).body.tour.frozen).toBe(true);

    // Only an admin can reopen it (and freeze it again).
    const reopened = await admin.send('patch', `/api/admin/tours/${t1.id}`, { unfreezeMonths: 1 });
    expect(reopened.status).toBe(200);
    const reopenedUser = reopened.body.user as AdminUserDetailDTO;
    expect(reopenedUser.tours.find((t) => t.id === t1.id)?.frozen).toBe(false);
    expect((await a.send('patch', `/api/tours/${t1.id}`, { title: 'Renamed' })).status).toBe(200);
    expect((await admin.send('patch', `/api/admin/tours/${t1.id}`, { freeze: true })).status).toBe(
      200,
    );
    expect((await a.send('patch', `/api/tours/${t1.id}`, { title: 'Again' })).status).toBe(423);
    expect((await admin.send('patch', `/api/admin/tours/${t1.id}`, {})).status).toBe(400);
    expect((await a.send('patch', `/api/admin/tours/${t1.id}`, { freeze: true })).status).toBe(403);

    // Usage over the plan (e.g. after a downgrade) is reported as admin issues, once per cycle.
    await stack.db.insert(scenes).values(
      ['A', 'B', 'C'].map((name) => ({
        tourId: t2.id,
        name,
        originalKey: `k/${name}`,
        contentType: 'image/jpeg',
      })),
    );
    const checked = await admin.send('post', `/api/admin/users/${id}/check-usage`);
    expect(checked.status).toBe(200);
    expect(checked.body.filed).toBe(2);
    expect((await admin.send('post', `/api/admin/users/${id}/check-usage`)).body.filed).toBe(0);
    const open = (await admin.agent.get('/api/admin/issues').query({ status: 'open' }))
      .body as AdminIssueListDTO;
    const mine = open.issues.filter((i) => i.userId === id);
    expect(mine.map((i) => i.type).sort()).toEqual([
      'frames_over_limit',
      'project_over_frame_limit',
    ]);
    expect(mine.find((i) => i.type === 'project_over_frame_limit')?.tourTitle).toBe('New');
    const overview = (await admin.agent.get('/api/admin/overview')).body as AdminOverviewDTO;
    expect(overview.openIssues).toBeGreaterThanOrEqual(2);
    expect(
      (await admin.send('patch', `/api/admin/issues/${mine[0]!.id}`, { status: 'resolved' }))
        .status,
    ).toBe(204);
    const resolved = (await admin.agent.get('/api/admin/issues').query({ status: 'resolved' }))
      .body as AdminIssueListDTO;
    expect(resolved.issues.find((i) => i.id === mine[0]!.id)?.resolvedByEmail).toBe(admin.email);
    expect((await a.agent.get('/api/admin/issues')).status).toBe(403);

    // The periodic renewal check picks the user up once their cycle has rolled over.
    const later = new Date(Date.now() + 35 * 86_400_000);
    await runDueUsageChecks(stack.db, later, 10_000);
    const [row] = await stack.db
      .select({ checkedAt: users.usageCheckedAt })
      .from(users)
      .where(eq(users.id, id));
    expect(row!.checkedAt.getTime()).toBe(later.getTime());

    // Frozen tours can still be deleted by their owner.
    expect((await a.send('delete', `/api/tours/${t1.id}`)).status).toBe(204);
    const detail = (await admin.agent.get(`/api/admin/users/${id}`)).body
      .user as AdminUserDetailDTO;
    expect(detail.events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['tour_frozen', 'tour_unfrozen']),
    );
  });

  it('lets only the emails in ADMIN_EMAILS into the admin area', async () => {
    const boss = await signup(stack.app, 'boss');
    const other = await signup(stack.app, 'other');
    await stack.db.update(users).set({ role: 'admin' }).where(eq(users.email, boss.email));
    await stack.db.update(users).set({ role: 'admin' }).where(eq(users.email, other.email));
    // Without an allowlist the role alone decides.
    expect((await other.agent.get('/api/admin/overview')).status).toBe(200);

    const locked = await bootLight({
      env: { ADMIN_EMAILS: ` ${boss.email.toUpperCase()} ` },
      reuseDb: stack.db,
    });
    try {
      const login = async (email: string) => {
        const agent = request.agent(locked.app);
        const res = await agent
          .post('/api/auth/login')
          .set(CSRF_HEADER, CSRF_HEADER_VALUE)
          .send({ email, password: 'integration-password' });
        return { agent, role: res.body.user.role as string };
      };
      const allowed = await login(boss.email);
      expect(allowed.role).toBe('admin');
      expect((await allowed.agent.get('/api/admin/overview')).status).toBe(200);
      expect((await allowed.agent.get('/api/auth/me')).body.user.role).toBe('admin');

      const denied = await login(other.email);
      expect(denied.role).toBe('user');
      expect((await denied.agent.get('/api/admin/overview')).status).toBe(403);
      expect((await denied.agent.get('/api/auth/me')).body.user.role).toBe('user');
    } finally {
      await locked.close();
    }
  });

  it('bootstraps an admin account idempotently without touching an existing password', async () => {
    const email = `boot-${Date.now()}@example.test`;
    await expect(ensureAdminAccount(stack.db, email, 'short')).rejects.toThrow(/at least/);
    expect(await ensureAdminAccount(stack.db, email, 'first-password-1')).toBe('created');
    expect(await ensureAdminAccount(stack.db, email, 'another-password-2')).toBe('unchanged');

    const login = async (password: string) =>
      request(stack.app)
        .post('/api/auth/login')
        .set(CSRF_HEADER, CSRF_HEADER_VALUE)
        .send({ email: email.toUpperCase(), password });
    const ok = await login('first-password-1');
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ role: 'admin' });
    expect(ok.body.user.subscription).toMatchObject({ status: 'active', canEdit: true });
    expect((await login('another-password-2')).status).toBe(401);

    // An existing regular account is promoted, and keeps its own password.
    const regular = await signup(stack.app, 'promote');
    expect(await ensureAdminAccount(stack.db, regular.email, 'ignored-password-3')).toBe(
      'promoted',
    );
    const [row] = await stack.db.select().from(users).where(eq(users.email, regular.email));
    expect(row?.role).toBe('admin');
  });

  it('validates admin input and protects the dashboard from its own admin', async () => {
    const a = await signup(stack.app);
    expect((await patchUser(a, {})).status).toBe(400);
    expect((await patchUser(a, { plan: 'does-not-exist' })).status).toBe(400);
    expect((await patchUser(a, { status: 'trialing', trialEndsAt: null })).status).toBe(400);
    expect((await patchUser(a, { extendTrialDays: 3, status: 'active' })).status).toBe(400);
    expect((await patchUser(a, { plan: 'pro' })).status).toBe(200);
    // Paid users cannot be "extended"; their dates are set directly.
    expect((await patchUser(a, { extendTrialDays: 3 })).status).toBe(400);
    const end = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const dated = await patchUser(a, { currentPeriodEndsAt: end });
    expect(dated.body.user.daysLeft).toBe(30);

    const self = admin.user.id;
    expect((await admin.send('patch', `/api/admin/users/${self}`, { role: 'user' })).status).toBe(
      400,
    );
    expect(
      (await admin.send('patch', `/api/admin/users/${self}`, { status: 'suspended' })).status,
    ).toBe(400);

    expect((await admin.send('delete', '/api/admin/plans/trial')).status).toBe(400);
    expect((await admin.send('delete', '/api/admin/plans/pro')).status).toBe(409);
    expect((await admin.send('patch', '/api/admin/plans/trial', { isPublic: true })).status).toBe(
      400,
    );
    expect(
      (await admin.send('patch', `/api/admin/plans/${key}`, { limits: { maxTours: 0 } })).status,
    ).toBe(400);
    expect((await admin.send('delete', `/api/admin/plans/${key}`)).status).toBe(409);
  });
});
