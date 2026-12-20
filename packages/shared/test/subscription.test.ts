import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  adminUpdateTourSchema,
  cycleAnchorDay,
  isTourFrozen,
  planLimitsSchema,
  requestPlanSchema,
  usageCycle,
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
    expect(adminUpdateUserSchema.safeParse({ extraTours: 2, extraScenes: 15 }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({ extraTours: 0, extraScenes: 0 }).success).toBe(true);
    expect(adminUpdateUserSchema.safeParse({ extraTours: -1 }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ extraScenes: -5 }).success).toBe(false);
  });
});

describe('addMonths', () => {
  it('adds calendar months and clamps to the end of shorter months', () => {
    expect(addMonths(new Date('2026-12-15T12:00:00Z'), 1).toISOString()).toBe(
      '2027-01-15T12:00:00.000Z',
    );
    expect(addMonths(new Date('2026-12-17T12:00:00Z'), 3).toISOString()).toBe(
      '2027-03-17T12:00:00.000Z',
    );
    expect(addMonths(new Date('2026-12-17T12:00:00Z'), 12).toISOString()).toBe(
      '2027-12-17T12:00:00.000Z',
    );
    // Short-month clamping (Feb non-leap and leap year)
    const feb2027 = addMonths(new Date('2027-01-31T08:00:00Z'), 1, 31);
    expect(feb2027.toISOString()).toBe('2027-02-28T08:00:00.000Z');
    // Renewing after Feb returns to the original 31st anchor day instead of drifting to the 28th
    const mar2027 = addMonths(feb2027, 1, 31);
    expect(mar2027.toISOString()).toBe('2027-03-31T08:00:00.000Z');
    const apr2027 = addMonths(mar2027, 1, 31);
    expect(apr2027.toISOString()).toBe('2027-04-30T08:00:00.000Z');
    const may2027 = addMonths(apr2027, 1, 31);
    expect(may2027.toISOString()).toBe('2027-05-31T08:00:00.000Z');
    // Leap year Feb
    const feb2028 = addMonths(new Date('2028-01-31T08:00:00Z'), 1, 31);
    expect(feb2028.toISOString()).toBe('2028-02-29T08:00:00.000Z');
    expect(addMonths(feb2028, 1, 31).toISOString()).toBe('2028-03-31T08:00:00.000Z');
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

describe('usageCycle', () => {
  const d = (s: string) => new Date(s);
  it('runs from the billing day to the same day next month', () => {
    expect(usageCycle(15, d('2026-12-20T10:00:00Z'))).toEqual({
      start: d('2026-12-15T00:00:00Z'),
      end: d('2027-01-15T00:00:00Z'),
    });
    // Before the billing day the cycle started last month.
    expect(usageCycle(15, d('2027-01-10T10:00:00Z')).start).toEqual(d('2026-12-15T00:00:00Z'));
  });

  it('clamps to short months and returns to the billing day afterwards', () => {
    expect(usageCycle(31, d('2027-02-10T00:00:00Z'))).toEqual({
      start: d('2027-01-31T00:00:00Z'),
      end: d('2027-02-28T00:00:00Z'),
    });
    expect(usageCycle(31, d('2027-03-01T00:00:00Z'))).toEqual({
      start: d('2027-02-28T00:00:00Z'),
      end: d('2027-03-31T00:00:00Z'),
    });
    expect(usageCycle(30, d('2028-02-29T12:00:00Z')).start).toEqual(d('2028-02-29T00:00:00Z'));
  });

  it('starts a new cycle exactly on the billing day', () => {
    expect(usageCycle(1, d('2027-01-01T00:00:00Z')).start).toEqual(d('2027-01-01T00:00:00Z'));
  });
});

describe('cycleAnchorDay and isTourFrozen', () => {
  it('prefers the billing day, then the period end, then the signup day', () => {
    const createdAt = new Date('2026-12-05T00:00:00Z');
    const periodEnd = new Date('2027-01-20T00:00:00Z');
    expect(cycleAnchorDay({ billingAnchorDay: 9, currentPeriodEndsAt: periodEnd, createdAt })).toBe(
      9,
    );
    expect(
      cycleAnchorDay({ billingAnchorDay: null, currentPeriodEndsAt: periodEnd, createdAt }),
    ).toBe(20);
    expect(cycleAnchorDay({ billingAnchorDay: null, currentPeriodEndsAt: null, createdAt })).toBe(
      5,
    );
  });

  it('freezes a tour once its editing window has passed', () => {
    expect(isTourFrozen(new Date('2026-12-17T12:00:01Z'), now)).toBe(false);
    expect(isTourFrozen(new Date('2026-12-17T12:00:00Z'), now)).toBe(true);
  });
});

describe('freeze settings', () => {
  it('validates the editable months on plans and the admin freeze actions', () => {
    const base = { maxTours: 3, maxScenesPerTour: 30, maxUploadBytes: 2 * 1024 * 1024 };
    expect(planLimitsSchema.safeParse({ ...base, projectEditableMonths: 2 }).success).toBe(true);
    expect(planLimitsSchema.safeParse({ ...base, projectEditableMonths: 0 }).success).toBe(false);
    expect(adminUpdateTourSchema.safeParse({ freeze: true }).success).toBe(true);
    expect(adminUpdateTourSchema.safeParse({ unfreezeMonths: 3 }).success).toBe(true);
    expect(adminUpdateTourSchema.safeParse({}).success).toBe(false);
    expect(adminUpdateTourSchema.safeParse({ freeze: true, unfreezeMonths: 1 }).success).toBe(
      false,
    );
    expect(adminUpdateTourSchema.safeParse({ unfreezeMonths: 0 }).success).toBe(false);
  });
});
