import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  requestPlanSchema,
  adminUpdateUserSchema,
  canEditWith,
  createPlanSchema,
  daysLeft,
  effectiveStatus,
  updatePlanSchema,
} from '../src/index.js';

const now = new Date('2026-12-17T12:00:00Z');
const sub = (over: Partial<Parameters<typeof effectiveStatus>[0]>) => ({
  status: 'trialing' as const,
  trialEndsAt: null,
  currentPeriodEndsAt: null,
  ...over,
});

describe('effectiveStatus', () => {
  it('keeps a running trial trialing and an ended one expired, whatever is stored', () => {
    expect(effectiveStatus(sub({ trialEndsAt: addDays(now, 3) }), now)).toBe('trialing');
    expect(effectiveStatus(sub({ trialEndsAt: addDays(now, -1) }), now)).toBe('expired');
    expect(effectiveStatus(sub({ trialEndsAt: now }), now)).toBe('expired');
    // A trial without an end date can never be granted by accident.
    expect(effectiveStatus(sub({ trialEndsAt: null }), now)).toBe('expired');
  });

  it('treats active as open-ended unless a period end has passed', () => {
    expect(effectiveStatus(sub({ status: 'active' }), now)).toBe('active');
    expect(
      effectiveStatus(sub({ status: 'active', currentPeriodEndsAt: addDays(now, 1) }), now),
    ).toBe('active');
    expect(
      effectiveStatus(sub({ status: 'active', currentPeriodEndsAt: addDays(now, -1) }), now),
    ).toBe('expired');
  });

  it('never lets dates override expired or suspended', () => {
    const future = addDays(now, 30);
    expect(effectiveStatus(sub({ status: 'expired', trialEndsAt: future }), now)).toBe('expired');
    expect(effectiveStatus(sub({ status: 'suspended', trialEndsAt: future }), now)).toBe(
      'suspended',
    );
  });

  it('only trialing and active accounts can edit', () => {
    expect(
      ['trialing', 'active', 'expired', 'suspended'].map((s) => canEditWith(s as never)),
    ).toEqual([true, true, false, false]);
  });
});

describe('daysLeft', () => {
  it('rounds partial days up and is null when nothing ends', () => {
    expect(daysLeft(sub({ trialEndsAt: addDays(now, 7) }), now)).toBe(7);
    expect(daysLeft(sub({ trialEndsAt: new Date(now.getTime() + 3_600_000) }), now)).toBe(1);
    expect(daysLeft(sub({ status: 'active' }), now)).toBeNull();
    expect(daysLeft(sub({ trialEndsAt: addDays(now, -2) }), now)).toBeNull();
  });
});

describe('plan schemas', () => {
  const valid = {
    key: 'Pro-2',
    name: ' Pro ',
    limits: { maxTours: 10, maxScenesPerTour: 30, maxUploadBytes: 10 * 1024 * 1024 },
    features: ['embedding', 'embedding', 'analytics'],
  };

  it('normalises and applies defaults', () => {
    const plan = createPlanSchema.parse(valid);
    expect(plan).toMatchObject({
      key: 'pro-2',
      name: 'Pro',
      currency: 'USD',
      priceMonthlyCents: 0,
      isPublic: false,
      features: ['embedding', 'analytics'],
    });
  });

  it('rejects out-of-range limits and unknown features or fields', () => {
    const bad = (patch: object) => createPlanSchema.safeParse({ ...valid, ...patch }).success;
    expect(bad({ limits: { ...valid.limits, maxTours: 0 } })).toBe(false);
    expect(bad({ limits: { ...valid.limits, maxUploadBytes: 26 * 1024 * 1024 } })).toBe(false);
    expect(bad({ features: ['teleport'] })).toBe(false);
    expect(bad({ key: '9lives' })).toBe(false);
    expect(bad({ surprise: 1 })).toBe(false);
  });

  it('allows partial updates without resurrecting defaults', () => {
    expect(updatePlanSchema.parse({ name: 'New' })).toEqual({ name: 'New' });
  });
});

describe('adminUpdateUserSchema', () => {
  it('needs at least one known field', () => {
    expect(adminUpdateUserSchema.safeParse({}).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ bogus: 1 }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ status: 'active' }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({ trialEndsAt: null }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({ trialEndsAt: 'tomorrow' }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ extendTrialDays: 0 }).success).toBe(false);
  });
});

describe('addMonths', () => {
  it('adds calendar months and clamps to the end of shorter months', () => {
    expect(addMonths(new Date('2026-12-17T12:00:00Z'), 1).toISOString()).toBe(
      '2027-01-17T12:00:00.000Z',
    );
    expect(addMonths(new Date('2026-12-17T12:00:00Z'), 3).toISOString()).toBe(
      '2027-03-17T12:00:00.000Z',
    );
    expect(addMonths(new Date('2026-12-17T12:00:00Z'), 12).toISOString()).toBe(
      '2027-12-17T12:00:00.000Z',
    );
    expect(addMonths(new Date('2027-01-31T08:00:00Z'), 1).toISOString()).toBe(
      '2027-02-28T08:00:00.000Z',
    );
    expect(addMonths(new Date('2028-01-31T08:00:00Z'), 1).toISOString()).toBe(
      '2028-02-29T08:00:00.000Z',
    );
  });
});

describe('requestPlanSchema', () => {
  it('defaults to one month and only accepts the sold terms', () => {
    expect(requestPlanSchema.parse({ plan: 'design-studio' })).toEqual({
      plan: 'design-studio',
      months: 1,
    });
    expect(requestPlanSchema.parse({ plan: 'design-studio', months: 12 }).months).toBe(12);
    expect(requestPlanSchema.safeParse({ plan: 'design-studio', months: 6 }).success).toBe(false);
    expect(requestPlanSchema.safeParse({ plan: 'design-studio', months: 1.5 }).success).toBe(false);
  });
});

describe('plan term prices and pooled scene limit', () => {
  const base = {
    key: 'x1',
    name: 'X',
    limits: {
      maxTours: 1,
      maxScenesPerTour: 5,
      maxTotalScenes: 5,
      maxUploadBytes: 2 * 1024 * 1024,
    },
    features: [],
  };
  it('accepts 3 and 12 month prices and rejects other terms', () => {
    expect(
      createPlanSchema.safeParse({ ...base, termPrices: { '3': 1000, '12': 3000 } }).success,
    ).toBe(true);
    expect(createPlanSchema.safeParse({ ...base, termPrices: { '6': 1000 } }).success).toBe(false);
    expect(createPlanSchema.safeParse({ ...base, termPrices: { '3': 0 } }).success).toBe(false);
    expect(createPlanSchema.parse(base).termPrices).toEqual({});
  });
});
