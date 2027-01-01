/**
 * Copy text to the clipboard.
 *
 * `document.execCommand('copy')` can report success without writing anything, especially
 * from a helper field outside a modal `<dialog>`. On HTTPS and localhost, use the Clipboard
 * API. HTTP hosts are not a secure context, so they still copy with `execCommand`, and the
 * helper field is mounted inside the open dialog so the click can reach it.
 */
export async function copyText(value: string): Promise<boolean> {
  if (canUseClipboardApi()) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Permission can be denied; fall through to the legacy path.
    }
  }
  return copyWithExecCommand(value);
}

function canUseClipboardApi(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.writeText === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext)
  );
}

function copyHost(): HTMLElement {
  const active = document.activeElement;
  if (active instanceof Element) {
    const dialog = active.closest('dialog');
    if (dialog) return dialog;
  }
  return document.querySelector('dialog[open]') ?? document.body;
}

function copyWithExecCommand(value: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;

  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('aria-hidden', 'true');
  field.tabIndex = -1;
  // Safari ignores copy from a field that is off-screen, display:none, or read-only.
  field.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;margin:0;border:0;opacity:0.01;';
  copyHost().appendChild(field);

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
