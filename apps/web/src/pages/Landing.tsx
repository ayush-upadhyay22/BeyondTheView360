import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../config';
import { PageShell } from '../components/Layout';
import { Pricing } from '../components/Pricing';
import { Reveal } from '../components/Reveal';
import { useMe } from '../lib/auth';

const SampleViewer = lazy(() =>
  import('../components/SampleViewer').then((m) => ({ default: m.SampleViewer })),
);

const STORY = [
  {
    n: '01',
    image: '/samples/row-house-hall.webp',
    title: 'Upload the rooms',
    text: 'Add 360° photos in walk order, starting at the entrance.',
  },
  {
    n: '02',
    image: '/samples/villa-dining.webp',
    title: 'Connect the walk',
    text: 'Drag through each panorama, then tap a doorway to continue the tour.',
  },
  {
    n: '03',
    image: '/samples/row-house-garden.webp',
    title: 'Share a single link',
    text: 'Publish the walk, copy the URL, or embed it on your own site.',
  },
];

export function Landing() {
  const me = useMe();
  return (
    <PageShell overlayHeader>
      <section id="sample" className="relative h-[100dvh] min-h-[36rem] overflow-hidden">
        <Suspense
          fallback={
            <div className="absolute inset-0">
              <img src="/samples/row-house.webp" alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 grid place-items-center bg-ink-950/35">
                <p className="viewer-glass rounded-full px-4 py-2 text-xs tracking-wide text-stone-100">
                  Loading the walk-through…
                </p>
              </div>
            </div>
          }
        >
          <SampleViewer hero />
        </Suspense>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-ink-950" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink-950 via-ink-950/55 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] px-4 pb-10 pt-24 sm:px-8 sm:pb-14">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl animate-fade-up">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-ember-400/30 bg-black/30 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-ember-300 backdrop-blur-md">
                Immersive 360° tours
              </p>
              <h1 className="font-display text-5xl font-semibold leading-[0.95] tracking-tight text-stone-50 sm:text-6xl">
                {BRAND.tagline}
                <span className="mt-2 block bg-gradient-to-r from-ember-400 via-amber-200 to-stone-100 bg-clip-text text-transparent">
                  Upload. Walk. Share.
                </span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-stone-200/90 sm:text-lg">
                Walk a real space now. Then upload your own panoramas and share the tour.
              </p>
            </div>
            <div className="pointer-events-auto flex flex-wrap gap-3">
              <Link to={me.data ? '/app' : '/signup'} className="btn-primary px-6 py-3 text-base">
                {me.data ? 'Open my tours' : 'Create your first tour'}
              </Link>
              <Link
                to="/demo"
                className="btn-secondary bg-black/30 px-6 py-3 text-base backdrop-blur-md"
              >
                Open the studio demo
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20">
        <Reveal>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-ember-400">
            The walk-through
          </p>
          <h2 className="mt-2 max-w-2xl font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            From the first photo to a link anyone can open
          </h2>
        </Reveal>
        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {STORY.map((item) => (
            <Reveal key={item.title}>
              <article className="group overflow-hidden rounded-[1.6rem] border border-white/10 bg-ink-900/60">
                <div className="aspect-[2/1] overflow-hidden">
                  <img
                    src={item.image}
                    alt=""
                    className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="p-5">
                  <p className="font-display text-2xl text-ember-400">{item.n}</p>
                  <h3 className="mt-1 font-display text-2xl font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.text}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <Reveal>
        <Pricing />
      </Reveal>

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
              Studio demo
            </Link>
          </div>
        </div>
      </footer>
    </PageShell>
  );
}
