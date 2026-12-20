import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Logo } from '../../components/Layout';
import { useLogout, useMe } from '../../lib/auth';

const NAV = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users & subscriptions', end: false },
  { to: '/admin/plans', label: 'Plans', end: false },
  { to: '/admin/issues', label: 'Issues', end: false },
];

/** The admin area has its own shell: no tour or plan links of the regular app. */
export default function AdminLayout() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-ink-700 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Logo />
          <span className="rounded-full bg-brand-500/15 px-2.5 py-0.5 text-xs font-medium text-brand-200">
            Admin
          </span>
          <div className="flex-1" />
          <nav
            className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm"
            aria-label="Account"
          >
            <Link to="/app" className="btn-ghost">
              Back to the app
            </Link>
            <span className="hidden max-w-[16rem] truncate text-slate-500 md:inline">
              {me.data?.email}
            </span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() =>
                logout.mutate(undefined, { onSuccess: () => navigate('/admin/login') })
              }
            >
              Log out
            </button>
          </nav>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-8 lg:flex-row lg:gap-10">
        <nav
          aria-label="Admin sections"
          className="flex shrink-0 gap-1 overflow-x-auto lg:w-56 lg:flex-col"
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-500/15 text-brand-200'
                    : 'text-slate-400 hover:bg-ink-800 hover:text-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
