import { BRAND } from '../lib/brand';

// No inbox reads the app's tokens, so a mail's colours are inline: the
// light theme's accent (tokens.css, as in manifest.ts) and neutral greys.
const ACCENT = '#006a44';

/**
 * The layout every mail shares, as sportbet's mails do: a coloured brand
 * header over a white body card on a grey page. The body arrives as HTML:
 * whoever passes something typed escapes it (escapeHtml).
 */
export function mailFrame(body: readonly string[]): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '</head>',
    '<body style="font-family:sans-serif;background:#f0f0f0;margin:0;padding:20px">',
    '<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">',
    `<div style="background:${ACCENT};padding:18px 24px;text-align:center">`,
    `<span style="color:#fff;font-size:1rem;font-weight:700;letter-spacing:.5px">${escapeHtml(BRAND)}</span>`,
    '</div>',
    '<div style="padding:28px 24px">',
    ...body,
    '</div>',
    '</div>',
    '</body>',
    '</html>',
  ].join('\n');
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text as HTML: it never opens a tag or leaves an attribute. */
export function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (character) => ESCAPES[character] ?? character,
  );
}

/** A heading, as the first thing in the card. */
export const heading = (text: string): string =>
  `<h2 style="margin:0 0 8px;font-size:1.05rem;color:#111">${escapeHtml(text)}</h2>`;

/** A paragraph of the card's own text. */
export const lead = (text: string): string =>
  `<p style="color:#555;font-size:.9rem;margin:0 0 20px">${escapeHtml(text)}</p>`;

/** A small closing line, for whoever did not ask. */
export const closing = (text: string): string =>
  `<p style="color:#888;font-size:.8rem;margin:0">${escapeHtml(text)}</p>`;

/** The one thing to press: a button-looking link. */
export const button = (label: string, url: string): string =>
  `<p style="text-align:center;margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;font-weight:700;font-size:.95rem;padding:12px 24px;border-radius:8px">${escapeHtml(label)}</a></p>`;

/** The link as plain text under the button, for clients that block buttons. */
export const fallbackLink = (url: string): string =>
  `<p style="color:#888;font-size:.75rem;margin:0 0 20px;word-break:break-all">${escapeHtml(url)}</p>`;
