import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PlanDTO, PlanFeature, UsageDTO, UserDTO } from '@btv/shared';
import { del, get, post } from './api';
import { meKey, useMe } from './auth';

export const plansKey = ['plans'] as const;
export const usageKey = ['usage'] as const;

/** Tours and scenes used in the current monthly cycle (resets on the billing day). */
export function useUsage() {
  return useQuery({
    queryKey: usageKey,
    queryFn: async () => (await get<{ usage: UsageDTO }>('/subscription/usage')).usage,
  });
}

/** Plans a user can pick from (public plans only). */
export function usePlans() {
  return useQuery({
    queryKey: plansKey,
    queryFn: async () => (await get<{ plans: PlanDTO[] }>('/plans')).plans,
    staleTime: 60_000,
  });
}

/** Choosing a plan files a request that an admin approves (no payment provider yet). */
export function useRequestPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ plan, months }: { plan: string; months: number }) =>
      post<{ user: UserDTO }>('/subscription/request', { plan, months }),
    onSuccess: ({ user }) => qc.setQueryData(meKey, user),
  });
}

export function useCancelPlanRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => del<{ user: UserDTO }>('/subscription/request'),
    onSuccess: ({ user }) => qc.setQueryData(meKey, user),
  });
}

/** What the signed-in user's plan allows. Safe to call while `me` is still loading. */
export function useEntitlements() {
  const me = useMe().data;
  const features = new Set<PlanFeature>(me?.features ?? []);
  return {
    me: me ?? null,
    isAdmin: me?.role === 'admin',
    subscription: me?.subscription ?? null,
    /** False once the trial/plan has ended or the account is suspended: content is read-only. */
    canEdit: me?.subscription.canEdit ?? true,
    can: (feature: PlanFeature) => features.has(feature),
  };
}
