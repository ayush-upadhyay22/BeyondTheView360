import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BRAND } from '../config';
import { useLogout, useMe } from '../lib/auth';
import { CloseIcon, MenuIcon } from './icons';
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
      aria-label={BRAND.name}
    >
      <img src="/favicon.svg" alt="" width={28} height={28} />
      {!compact && <span className="max-sm:hidden">{BRAND.name}</span>}
    </Link>
  );
}

export function AppHeader({
  children,
  overlay = false,
}: {
  children?: ReactNode;
  overlay?: boolean;
}) {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [overlay]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const solid = !overlay || scrolled || menuOpen;

  const links = (
    <>
      <a href="/#pricing" className="btn-ghost">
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
            <Link to="/admin" className="btn-ghost text-ember-300">
              Admin
            </Link>
          )}
          <span className="hidden text-slate-500 lg:inline">{me.data.email}</span>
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
    </>
  );

  return (
    <header
      className={`${overlay ? 'fixed inset-x-0 top-0' : 'sticky top-0'} z-30 transition duration-300 ${
        solid
          ? 'border-b border-white/10 bg-ink-950/85 backdrop-blur-xl'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Logo />
        <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
        <nav className="hidden items-center gap-1 text-sm md:flex md:gap-2">{links}</nav>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-full text-stone-100 transition hover:bg-white/10 md:hidden"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <CloseIcon /> : <MenuIcon />}
        </button>
      </div>
      {menuOpen && (
        <nav id="mobile-nav" className="border-t border-white/10 bg-ink-950/95 px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1 [&>*]:justify-start">{links}</div>
        </nav>
      )}
    </header>
  );
}

export function PageShell({
  children,
  header,
  overlayHeader = false,
}: {
  children: ReactNode;
  header?: ReactNode;
  overlayHeader?: boolean;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader overlay={overlayHeader}>{header}</AppHeader>
      <div className={overlayHeader ? 'relative z-20 [&>*]:mt-16' : undefined}>
        <SubscriptionBanner />
      </div>
      <main className="flex-1">{children}</main>
    </div>
  );
}
