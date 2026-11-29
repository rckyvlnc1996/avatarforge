/**
 * Getting a generated file to the user on Android: a normal download (lands in Downloads) or the system share sheet
 * (Drive, Discord, Files…). Blob URLs are always revoked so exports don't stay in memory.
 */

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported';

/** True when this browser can share this file through the Android share sheet. */
export function canShareFile(file: File): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function toFile(blob: Blob, fileName: string): File {
  return new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
}

/** Opens the share sheet. Closing it is a normal "cancelled", not an error. */
export async function shareFile(blob: Blob, fileName: string, title: string): Promise<ShareOutcome> {
  const file = toFile(blob, fileName);
  if (!canShareFile(file)) return 'unsupported';
  try {
    await navigator.share({ files: [file], title });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

/** Starts a download. Falls back to opening the file in a new tab (long-press → Download) if downloads are blocked. */
export function downloadFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    window.open(url, '_blank', 'noopener');
  } finally {
    // Give the browser time to start reading the file before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
