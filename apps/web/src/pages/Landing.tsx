import { lazy, Suspense } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND } from '../config';
import { PageShell } from '../components/Layout';
import { Pricing } from '../components/Pricing';
import { TourAssistant } from '../components/TourAssistant';
import { Spinner } from '../components/feedback';
import { CompassIcon, GogglesIcon, ImagesIcon, LinkIcon, UploadIcon } from '../components/icons';
import { useMe } from '../lib/auth';
import { savePendingBrief } from '../lib/tourBrief';

const SampleViewer = lazy(() =>
  import('../components/SampleViewer').then((m) => ({ default: m.SampleViewer })),
);

const FEATURES = [
  {
    icon: <UploadIcon />,
    title: 'Drop in your panoramas',
    text: 'Drag 360° photos from any camera. They upload straight to secure storage and are optimised for every screen automatically.',
  },
  {
    icon: <LinkIcon />,
    title: 'Connect rooms with a click',
    text: 'Place hotspots right inside the panorama to walk between scenes or reveal notes, photos and details.',
  },
  {
    icon: <CompassIcon />,
    title: 'Set the first impression',
    text: 'Choose where every scene starts and which way is north, so visitors always arrive facing the right way.',
  },
  {
    icon: <GogglesIcon />,
    title: 'Look around any way',
    text: 'Drag, pinch, scroll, use the keyboard, tilt your phone or slip it into a cardboard headset.',
  },
  {
    icon: <ImagesIcon />,
    title: 'Share or embed',
    text: 'Send a link or paste one line of HTML to put the tour on your own website.',
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Describe the space',
    text: 'Tell the assistant what the property is. It drafts the tour name and the room order.',
  },
  {
    n: '02',
    title: 'Upload and connect',
    text: 'Add 360° photos in that order. The tour links the rooms, then you place the doorways.',
  },
  {
    n: '03',
    title: 'Share the link',
    text: 'Publish an unlisted or public tour, copy the link, or download the QR code.',
  },
];

function SampleLink({ className }: { className: string }) {
  return (
    <a href="#sample" className={className}>
      View the live samples
    </a>
  );
}

export function Landing() {
  const me = useMe();
  const navigate = useNavigate();
  return (
    <PageShell>
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(232,196,122,0.14),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(56,189,248,0.12),transparent_50%)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:pt-20">
          <div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-ember-400/30 bg-ember-400/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-ember-400">
              AI-first 360° tours
            </p>
            <h1 className="font-display text-5xl font-semibold leading-[0.95] tracking-tight text-stone-50 sm:text-6xl lg:text-7xl">
              {BRAND.tagline}
              <span className="mt-2 block bg-gradient-to-r from-ember-400 via-amber-200 to-brand-300 bg-clip-text text-transparent">
                Describe it. Walk it.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">
              Tell the assistant about the property. It plans the rooms, then you upload the photos
              and share the tour.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={me.data ? '/app' : '/signup'} className="btn-primary px-6 py-3 text-base">
                {me.data ? 'Open my tours' : 'Create your first tour'}
              </Link>
              <SampleLink className="btn-secondary px-6 py-3 text-base" />
            </div>
            <p className="mt-5 text-sm text-slate-500">
              Walk the row house or the villa. Drag to look around, then tap a doorway.
            </p>
          </div>
          <div id="sample" className="scroll-mt-24">
            <Suspense
              fallback={
                <div className="grid h-[min(72vh,640px)] place-items-center rounded-[1.75rem] border border-white/10 bg-ink-900">
                  <Spinner size={28} />
                </div>
              }
            >
              <SampleViewer />
            </Suspense>
          </div>
        </div>
      </section>

      <section id="assistant" className="mx-auto max-w-3xl scroll-mt-24 px-4 pb-20">
        <TourAssistant
          actionLabel={me.data ? 'Create this tour' : 'Create an account to build it'}
          onPlan={(plan) => {
            savePendingBrief(plan.brief);
            navigate(me.data ? '/app' : '/signup');
          }}
        />
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-20">
        <div className="mb-8 max-w-2xl">
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ember-400">
            What you get
          </p>
          <h2 className="mt-2 font-display text-4xl font-semibold tracking-tight">
            A studio for immersive tours
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article
              key={f.title}
              className="card p-6 transition duration-300 hover:-translate-y-0.5 hover:border-ember-400/30"
            >
              <div className="mb-3 grid h-10 w-10 place-items-center rounded-lg bg-ember-400/10 text-ember-400">
                {f.icon}
              </div>
              <h3 className="mb-1 font-semibold">{f.title}</h3>
              <p className="text-sm leading-relaxed text-slate-400">{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-24">
        <div className="card grid gap-8 p-8 sm:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.n}>
              <p className="font-display text-3xl text-ember-400">{step.n}</p>
              <h3 className="mt-2 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      <Pricing />

      <footer className="border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row">
          <p>
            © {new Date().getFullYear()} {BRAND.name}
          </p>
          <div className="flex gap-4">
            <a href="#sample" className="hover:text-slate-200">
              Sample tour
            </a>
            <a href="#pricing" className="hover:text-slate-200">
              Pricing
            </a>
            <Link to="/demo" className="hover:text-slate-200">
              Full-screen samples
            </Link>
          </div>
        </div>
      </footer>
    </PageShell>
  );
}
