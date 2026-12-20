import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminIssueListDTO,
  AdminIssueStatus,
  AdminOverviewDTO,
  AdminPlanDTO,
  AdminUpdateTourInput,
  AdminUpdateUserInput,
  AdminUserDetailDTO,
  AdminUserListDTO,
  CreatePlanInput,
  SubscriptionStatus,
  UpdatePlanInput,
} from '@btv/shared';
import { del, get, patch, post } from './api';
import { plansKey } from './subscription';

export const adminKeys = {
  overview: ['admin', 'overview'] as const,
  users: (params: AdminUserFilters) => ['admin', 'users', params] as const,
  user: (id: string) => ['admin', 'user', id] as const,
  plans: ['admin', 'plans'] as const,
  issues: (params: AdminIssueFilters) => ['admin', 'issues', params] as const,
};

export interface AdminIssueFilters {
  status: AdminIssueStatus | 'all';
  page: number;
}

export interface AdminUserFilters {
  query: string;
  plan: string;
  status: SubscriptionStatus | '';
  requested: boolean;
  sort: 'created' | 'email' | 'trialEnds' | 'tours' | 'scenes' | 'storage';
  page: number;
}

export function useAdminOverview() {
  return useQuery({
    queryKey: adminKeys.overview,
    queryFn: () => get<AdminOverviewDTO>('/admin/overview'),
  });
}

export function useAdminUsers(filters: AdminUserFilters) {
  return useQuery({
    queryKey: adminKeys.users(filters),
    queryFn: () => {
      const q = new URLSearchParams();
      if (filters.query) q.set('query', filters.query);
      if (filters.plan) q.set('plan', filters.plan);
      if (filters.status) q.set('status', filters.status);
      if (filters.requested) q.set('requested', '1');
      q.set('sort', filters.sort);
      q.set('page', String(filters.page));
      return get<AdminUserListDTO>(`/admin/users?${q}`);
    },
    placeholderData: keepPreviousData,
  });
}

export function useAdminUser(id: string | null) {
  return useQuery({
    queryKey: adminKeys.user(id ?? ''),
    queryFn: async () => (await get<{ user: AdminUserDetailDTO }>(`/admin/users/${id}`)).user,
    enabled: !!id,
  });
}

export function useUpdateAdminUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdminUpdateUserInput) =>
      (await patch<{ user: AdminUserDetailDTO }>(`/admin/users/${id}`, input)).user,
    onSuccess: (user) => {
      qc.setQueryData(adminKeys.user(id), user);
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      void qc.invalidateQueries({ queryKey: adminKeys.overview });
      void qc.invalidateQueries({ queryKey: adminKeys.plans });
    },
  });
}

export function useAdminPlans() {
  return useQuery({
    queryKey: adminKeys.plans,
    queryFn: async () => (await get<{ plans: AdminPlanDTO[] }>('/admin/plans')).plans,
  });
}

function usePlanMutation<TVars>(fn: (vars: TVars) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.plans });
      void qc.invalidateQueries({ queryKey: plansKey });
      void qc.invalidateQueries({ queryKey: adminKeys.overview });
    },
  });
}

export const useCreatePlan = () =>
  usePlanMutation((input: CreatePlanInput) => post('/admin/plans', input));

export const useUpdatePlan = () =>
  usePlanMutation(({ key, ...input }: UpdatePlanInput & { key: string }) =>
    patch(`/admin/plans/${key}`, input),
  );

export const useDeletePlan = () => usePlanMutation((key: string) => del(`/admin/plans/${key}`));

/** Freeze a user's tour now, or reopen it for editing for N months. */
export function useAdminTourAction(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ tourId, ...input }: AdminUpdateTourInput & { tourId: string }) =>
      (await patch<{ user: AdminUserDetailDTO }>(`/admin/tours/${tourId}`, input)).user,
    onSuccess: (user) => qc.setQueryData(adminKeys.user(userId), user),
  });
}

export function useCheckUsage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      post<{ filed: number; user: AdminUserDetailDTO }>(`/admin/users/${userId}/check-usage`),
    onSuccess: ({ user }) => {
      qc.setQueryData(adminKeys.user(userId), user);
      void qc.invalidateQueries({ queryKey: ['admin', 'issues'] });
      void qc.invalidateQueries({ queryKey: adminKeys.overview });
    },
  });
}

export function useAdminIssues(filters: AdminIssueFilters) {
  return useQuery({
    queryKey: adminKeys.issues(filters),
    queryFn: () =>
      get<AdminIssueListDTO>(`/admin/issues?status=${filters.status}&page=${filters.page}`),
    placeholderData: keepPreviousData,
  });
}

export function useUpdateIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: AdminIssueStatus }) =>
      patch(`/admin/issues/${id}`, { status }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'issues'] });
      void qc.invalidateQueries({ queryKey: adminKeys.overview });
    },
  });
}
