// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Server code never touches the DOM, and jsdom made these files slow enough
 * to time out under the full gate (#464). Each one opts into the node
 * environment with a first-line docblock; this test keeps a new one from
 * forgetting it.
 */
const DOCBLOCK = '// @vitest-environment node';
const SERVER_DIR = fileURLToPath(new URL('.', import.meta.url));

function serverTestFiles(): string[] {
  return readdirSync(SERVER_DIR, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.test.ts'))
    .sort();
}

function startsWithDocblock(path: string): boolean {
  const text = readFileSync(new URL(path, import.meta.url), 'utf8');
  return text.split('\n', 1)[0] === DOCBLOCK;
}

describe('server test environment', () => {
  it('finds the server tests, nested folders included', () => {
    const files = serverTestFiles();
    expect(files).toContain('environment.test.ts');
    expect(files).toContain('oauth/google.test.ts');
  });

  it('runs this file without a DOM', () => {
    expect(typeof document).toBe('undefined');
  });

  it('starts every server test with the node environment docblock', () => {
    const missing = serverTestFiles().filter(
      (path) => !startsWithDocblock(path),
    );
    expect(missing).toEqual([]);
  });
});
