/**
 * Splits PGN text into the pieces a game may start at: a line beginning with
 * `[` that follows movetext, outside a comment or quote. A single pass, so
 * hostile text (an unclosed comment or quote) cannot make it slow.
 */

/**
 * The index just past a quoted tag value opened at `start`, or the end of
 * its line when nothing closes it there. A backslash escapes a character.
 */
function quoteEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text.charAt(i) !== '\n') {
    const ch = text.charAt(i);
    if (ch === '"') return i + 1;
    i += ch === '\\' && text.charAt(i + 1) !== '\n' ? 2 : 1;
  }
  return i;
}

function endOf(text: string, found: number): number {
  return found < 0 ? text.length : found;
}

/** The index after the character at `i`, or after the comment or quote it opens. */
function skip(text: string, i: number): number {
  switch (text.charAt(i)) {
    case '{':
      return endOf(text, text.indexOf('}', i + 1)) + 1;
    case ';':
      return endOf(text, text.indexOf('\n', i));
    case '"':
      return quoteEnd(text, i);
    default:
      return i + 1;
  }
}

/** The index of the newline that ends the line at `start`, comments spanning lines included. */
function lineEnd(text: string, start: number): number {
  let i = start;
  while (i < text.length && text.charAt(i) !== '\n') i = skip(text, i);
  return Math.min(i, text.length);
}

function firstContent(text: string, start: number, end: number): number {
  let i = start;
  while (i < end && ' \t\r'.includes(text.charAt(i))) i += 1;
  return i;
}

/**
 * The file's text split where a game may start: at a line beginning with
 * `[` that follows movetext, outside a comment. A single pass, so hostile
 * text (an unclosed comment or quote) cannot make it slow.
 */
export function chunks(text: string): string[] {
  const out: string[] = [];
  let chunkStart = 0;
  let movetext = false;
  for (let start = 0; start < text.length;) {
    const end = lineEnd(text, start);
    const content = firstContent(text, start, end);
    const tagLine = content < end && text.charAt(content) === '[';
    if (tagLine && movetext) {
      out.push(text.slice(chunkStart, start));
      chunkStart = start;
    }
    movetext = tagLine ? false : movetext || content < end;
    start = end + 1;
  }
  out.push(text.slice(chunkStart));
  return out;
}
