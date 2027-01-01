import { useEffect, useId, useState } from 'react';
import type { TourVisibility } from '@btv/shared';
import { copyText } from '../lib/clipboard';
import { cachedQrPng, downloadBlob, forgetQr, qrFileName, qrJpegBlob, qrPngDataUrl } from '../lib/qr';
import { embedSnippet, shareUrl } from '../lib/share';
import { useEntitlements } from '../lib/subscription';
import { CopyIcon, DownloadIcon } from './icons';
import { Spinner } from './feedback';
import { UpgradeNote } from './subscription';

export function CopyField({
  label,
  value,
  multiline = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  const id = useId();
  const [copied, setCopied] = useState(false);

  async function copy() {
    const ok = await copyText(value);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const common = {
    id,
    readOnly: true,
    value,
    className: 'input font-mono text-xs',
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => e.target.select(),
  };

  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-start gap-2">
        {multiline ? <textarea rows={4} {...common} /> : <input {...common} />}
        <button type="button" className="btn-secondary shrink-0" onClick={() => void copy()}>
          <CopyIcon size={16} />
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * QR code of the share link. Shown blurred until the user asks to see it, so it is not
 * accidentally scanned off a shared screen; afterwards it can be downloaded as a JPEG.
 */
export function QrShare({ url, title }: { url: string; title: string }) {
  const [revealed, setRevealed] = useState(false);
  const [preview, setPreview] = useState<string | null>(() => cachedQrPng(url));
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const cached = cachedQrPng(url);
    if (cached) {
      setPreview(cached);
      setError(null);
      return;
    }
    setPreview(null);
    setError(null);
    qrPngDataUrl(url).then(
      (data) => !cancelled && setPreview(data),
      () => !cancelled && setError('Could not create the QR code.'),
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  function regenerate() {
    setError(null);
    setPreview(null);
    qrPngDataUrl(url, undefined, true).then(setPreview, () =>
      setError('Could not create the QR code.'),
    );
  }

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      downloadBlob(await qrJpegBlob(url), qrFileName(title));
    } catch {
      setDownloadError('Could not download the QR code. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div>
      <span className="label">QR code</span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative h-40 w-40 shrink-0 overflow-hidden rounded-xl bg-white">
          {preview ? (
            <img
              src={preview}
              alt={revealed ? `QR code for ${title}` : ''}
              aria-hidden={!revealed}
              draggable={false}
              onError={() => {
                forgetQr(url);
                setPreview(null);
                setError('Could not create the QR code.');
              }}
              className={`h-full w-full transition duration-300 ${revealed ? '' : 'scale-110 blur-md'}`}
            />
          ) : error ? (
            <div className="grid h-full place-items-center px-3 text-center text-xs text-ink-900">
              QR code unavailable
            </div>
          ) : (
            <div className="grid h-full place-items-center text-ink-900">
              <Spinner size={20} />
            </div>
          )}
          {!revealed && (
            <div className="absolute inset-0 grid place-items-center bg-white/40">
              <button
                type="button"
                className="btn-primary px-3 py-1.5 text-xs"
                disabled={!preview}
                onClick={() => setRevealed(true)}
              >
                Show QR code
              </button>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2 text-sm text-slate-300">
          <p>
            Scanning it opens this tour on a phone. It uses the same options as the share link
            above.
          </p>
          {revealed && (
            <button
              type="button"
              className="btn-secondary"
              disabled={downloading}
              onClick={() => void download()}
            >
              <DownloadIcon size={16} />
              {downloading ? 'Preparing…' : 'Download JPEG'}
            </button>
          )}
          {downloadError && (
            <p role="alert" className="text-red-300">
              {downloadError}
            </p>
          )}
          {error && (
            <div className="space-y-2">
              <p role="alert" className="text-red-300">
                {error}
              </p>
              <button type="button" className="btn-secondary" onClick={regenerate}>
                Generate QR code again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const VISIBILITY_NOTE: Record<TourVisibility, string> = {
  private: 'This tour is private: only you can open these links. Change visibility to share it.',
  unlisted: 'Anyone with the link can view this tour. It is not listed anywhere.',
  public: 'This tour is public. Anyone with the link can view it.',
};

export function SharePanel({
  shareId,
  title,
  visibility,
}: {
  shareId: string;
  title: string;
  visibility: TourVisibility;
}) {
  const [autoplay, setAutoplay] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const { can, canEdit } = useEntitlements();
  const canEmbed = can('embedding') && canEdit;
  const options = { autoplay, ui: !hideUi };
  return (
    <div className="space-y-4">
      <p
        className={`rounded-lg px-3 py-2 text-sm ${
          visibility === 'private'
            ? 'border border-amber-500/30 bg-amber-500/10 text-amber-200'
            : 'bg-ink-800 text-slate-300'
        }`}
      >
        {VISIBILITY_NOTE[visibility]}
      </p>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="label">Options</legend>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-brand-500"
            checked={autoplay}
            onChange={(e) => setAutoplay(e.target.checked)}
          />
          Start the walk-through automatically
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-brand-500"
            checked={hideUi}
            onChange={(e) => setHideUi(e.target.checked)}
          />
          Hide all controls
        </label>
      </fieldset>
      <CopyField label="Share link" value={shareUrl(shareId, undefined, options)} />
      <QrShare url={shareUrl(shareId, undefined, options)} title={title} />
      {canEmbed ? (
        <CopyField
          label="Embed code"
          value={embedSnippet(shareId, title, undefined, options)}
          multiline
        />
      ) : (
        <UpgradeNote>
          {can('embedding')
            ? 'Embedding is paused while your account is read-only.'
            : 'Embedding on other websites is not included in your plan.'}
        </UpgradeNote>
      )}
      <a
        className="btn-ghost -ml-2"
        href={shareUrl(shareId)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open public page ↗
      </a>
    </div>
  );
}
