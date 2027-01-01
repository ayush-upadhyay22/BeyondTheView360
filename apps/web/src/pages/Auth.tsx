import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { BRAND } from '../config';
import { Logo } from '../components/Layout';
import { FullPageSpinner, InlineError } from '../components/feedback';
import { errorMessage } from '../lib/api';
import { useLogin, useLogout, useMe, useSignup } from '../lib/auth';
import { readPendingBrief } from '../lib/tourBrief';

/** Only allow same-app relative redirects (prevents open redirects via ?next=). */
function safeNext(next: string | null, fallback = '/app'): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}

function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-4 py-12">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(232,196,122,0.16),transparent_55%),radial-gradient(ellipse_at_bottom,rgba(56,189,248,0.1),transparent_50%)]" />
      <Logo className="mb-8 text-xl" />
      <div className="card w-full max-w-sm p-6 sm:p-8">
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="mb-6 mt-1 text-sm text-slate-400">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

function useAuthForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return { email, setEmail, password, setPassword };
}

export function Login() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const f = useAuthForm();

  if (me.isPending) return <FullPageSpinner />;
  if (me.data) return <Navigate to={next} replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    login.mutate(
      { email: f.email, password: f.password },
      { onSuccess: () => navigate(next, { replace: true }) },
    );
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle={
        <>
          New to {BRAND.name}?{' '}
          <Link className="text-brand-300 hover:underline" to="/signup">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={f.email}
            onChange={(e) => f.setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={f.password}
            onChange={(e) => f.setPassword(e.target.value)}
          />
        </div>
        <InlineError>{login.isError && errorMessage(login.error)}</InlineError>
        <button type="submit" className="btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Log in'}
        </button>
      </form>
    </AuthCard>
  );
}

/**
 * Sign-in page for administrators at /admin/login. It uses the same accounts and session as the
 * normal login; accounts that are not admins are signed straight back out. (The API enforces the
 * role on every /admin call regardless of what this page does.)
 */
export function AdminLogin() {
  const me = useMe();
  const login = useLogin();
  const logout = useLogout();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), '/admin');
  const f = useAuthForm();
  const [notAdmin, setNotAdmin] = useState(false);

  if (me.isPending) return <FullPageSpinner />;
  if (me.data?.role === 'admin')
    return <Navigate to={next.startsWith('/admin') ? next : '/admin'} replace />;

  function submit(e: FormEvent) {
    e.preventDefault();
    setNotAdmin(false);
    login.mutate(
      { email: f.email, password: f.password },
      {
        onSuccess: ({ user }) => {
          if (user.role === 'admin') {
            navigate(next.startsWith('/admin') ? next : '/admin', { replace: true });
          } else {
            logout.mutate();
            setNotAdmin(true);
          }
        },
      },
    );
  }

  return (
    <AuthCard
      title="Administrator sign-in"
      subtitle={
        <>
          Staff only. Looking for your tours?{' '}
          <Link className="text-brand-300 hover:underline" to="/login">
            Go to the normal login
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="admin-email">
            Email
          </label>
          <input
            id="admin-email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={f.email}
            onChange={(e) => f.setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={f.password}
            onChange={(e) => f.setPassword(e.target.value)}
          />
        </div>
        <InlineError>
          {notAdmin
            ? 'This account is not an administrator.'
            : login.isError && errorMessage(login.error)}
        </InlineError>
        <button type="submit" className="btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in to admin'}
        </button>
      </form>
    </AuthCard>
  );
}

export function Signup() {
  const me = useMe();
  const signup = useSignup();
  const navigate = useNavigate();
  const f = useAuthForm();
  const [touched, setTouched] = useState(false);
  const pendingBrief = readPendingBrief();

  if (me.isPending) return <FullPageSpinner />;
  if (me.data) return <Navigate to="/app" replace />;

  const tooShort = f.password.length < 10;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (tooShort) return;
    signup.mutate(
      { email: f.email, password: f.password },
      { onSuccess: () => navigate('/app', { replace: true }) },
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle={
        <>
          {pendingBrief
            ? 'Your tour plan is saved. Create an account and the assistant will open it on your dashboard.'
            : 'Start with a free trial, no card needed.'}{' '}
          Already have an account?{' '}
          <Link className="text-brand-300 hover:underline" to="/login">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={f.email}
            onChange={(e) => f.setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            aria-describedby="password-hint"
            value={f.password}
            onChange={(e) => f.setPassword(e.target.value)}
          />
          <p
            id="password-hint"
            className={`mt-1 text-xs ${touched && tooShort ? 'text-red-300' : 'text-slate-500'}`}
          >
            At least 10 characters. A short sentence works well.
          </p>
        </div>
        <InlineError>{signup.isError && errorMessage(signup.error)}</InlineError>
        <button type="submit" className="btn-primary w-full" disabled={signup.isPending}>
          {signup.isPending ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthCard>
  );
}
