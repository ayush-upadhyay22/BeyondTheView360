import type { UserRole } from '@btv/shared';

/**
 * Applies the `ADMIN_EMAILS` allowlist: an admin whose email is not on a non-empty list is treated
 * as a regular user everywhere (API access and the role the web app sees).
 */
export function withAdminAllowlist<T extends { email: string; role: UserRole }>(
  user: T,
  allowed: readonly string[],
): T {
  if (user.role !== 'admin' || allowed.length === 0) return user;
  return allowed.includes(user.email.toLowerCase()) ? user : { ...user, role: 'user' };
}
