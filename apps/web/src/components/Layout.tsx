import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND } from '../config';
import { useLogout, useMe } from '../lib/auth';
import { SubscriptionBanner } from './subscription';

export function Logo({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link
      to="/"
      className={`flex shrink-0 items-center gap-2 font-display text-lg font-semibold tracking-tight ${className}`}
      aria-label={compact ? BRAND.name : undefined}
    >
      <img src="/favicon.svg" alt="" width={28} height={28} />
      {!compact && <span>{BRAND.name}</span>}
    </Link>
  );
}

export function AppHeader({ children }: { children?: ReactNode }) {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 border-b border-white/10 bg-ink-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Logo />
        <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          <a href="/#sample" className="btn-ghost hidden sm:inline-flex">
            Sample
          </a>
          <a href="/#pricing" className="btn-ghost hidden md:inline-flex">
            Pricing
          </a>
          {me.data ? (
            <>
              <Link to="/app" className="btn-ghost">
                My tours
              </Link>
              <Link to="/app/plans" className="btn-ghost">
                Plans
              </Link>
              {me.data.role === 'admin' && (
                <Link to="/admin" className="btn-ghost text-brand-300">
                  Admin
                </Link>
              )}
              <span className="hidden text-slate-500 md:inline">{me.data.email}</span>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/') })}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">
                Log in
              </Link>
              <Link to="/signup" className="btn-primary">
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function PageShell({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader>{header}</AppHeader>
      <SubscriptionBanner />
      <main className="flex-1">{children}</main>
    </div>
  );
}
