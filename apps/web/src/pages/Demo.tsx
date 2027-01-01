import { Link } from 'react-router-dom';
import { BRAND, SAMPLE_TOURS } from '../config';
import { SampleViewer } from '../components/SampleViewer';

/** Full-screen sample tours hosted with the live project. */
export default function Demo() {
  return (
    <div className="flex h-full flex-col bg-ink-950">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-sm">
        <Link to="/" className="font-display text-lg font-semibold tracking-tight">
          {BRAND.name}
        </Link>
        <span className="hidden text-slate-400 sm:inline">
          Sample tours — {SAMPLE_TOURS.map((tour) => tour.label).join(' and ')}
        </span>
        <Link to="/signup" className="btn-primary px-3 py-1.5 text-xs">
          Create a tour
        </Link>
      </div>
      <div className="min-h-0 flex-1 p-3 sm:p-4">
        <SampleViewer compact />
      </div>
    </div>
  );
}
