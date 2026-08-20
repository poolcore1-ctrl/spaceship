/**
 * Shared server-side helpers for the realtime protocol.
 * The Durable Object is the single source of truth; all peers flow through it.
 */

/** A single text mutation: replace text[start..start+del] with `ins`. */
export interface TextEdit {
  start: number;
  del: number;
  ins: string;
  changeId?: string;
}

/**
 * Apply a TextEdit to a source string by absolute indices.
 * Returns the new string. Coerces bound indices into the document range.
 */
export function applyEdit(src: string, edit: TextEdit): string {
  const len = src.length;
  let start = Math.max(0, Math.min(edit.start, len));
  let del = Math.max(0, Math.min(edit.del, len - start));
  const before = src.slice(0, start);
  const after = src.slice(start + del);
  return before + edit.ins + after;
}

/** Keep generated session/peer ids within safe URL/string character sets. */
export function makeId(prefix = 'p'): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return `${prefix}_${s}`;
}

/** Slug allows letters, digits, dashes, underscores; length 1..64. */
export function sanitizeSlug(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 64);
  return clean.length ? clean : 'welcome';
}

/** Fast hash for a stable, deterministic DO name (defense for large slugs). */
export function slugToId(slug: string): string {
  return sanitizeSlug(slug);
}

/** MIME lookup used when serving the static (embed) frontend. */
export function mimeFor(path: string): string {
  if (path.endsWith('.html')) return 'text/html; charset=utf-8';
  if (path.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (path.endsWith('.mjs')) return 'text/javascript; charset=utf-8';
  if (path.endsWith('.css')) return 'text/css; charset=utf-8';
  if (path.endsWith('.json')) return 'application/json; charset=utf-8';
  if (path.endsWith('.svg')) return 'image/svg+xml';
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.ico')) return 'image/x-icon';
  if (path.endsWith('.woff2')) return 'font/woff2';
  if (path.endsWith('.ttf')) return 'font/ttf';
  return 'text/plain; charset=utf-8';
}