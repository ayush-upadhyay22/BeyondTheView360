/**
 * Copy text to the clipboard.
 *
 * The Clipboard API needs a secure context, so HTTP hosts cannot use it. `document.execCommand`
 * still works there, but only while the click that started the copy is still active — so the
 * legacy path runs first, before any `await`.
 */
export async function copyText(value: string): Promise<boolean> {
  if (copyWithExecCommand(value)) return true;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function copyWithExecCommand(value: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;

  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('aria-hidden', 'true');
  field.tabIndex = -1;
  // Safari ignores copy from a field that is off-screen, display:none, or read-only.
  field.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;margin:0;border:0;opacity:0.01;z-index:-1;';
  document.body.appendChild(field);

  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  field.focus({ preventScroll: true });
  field.select();
  field.setSelectionRange(0, field.value.length);

  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }

  field.remove();
  if (selection) {
    selection.removeAllRanges();
    if (previous) selection.addRange(previous);
  }
  active?.focus({ preventScroll: true });
  return ok;
}
