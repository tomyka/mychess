import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ENGINE_FILES, ENGINE_ID } from './stockfish-engine';

// The vendored engine runs in every visitor's browser (ADR 0011): a file
// changed or added there without its SOURCE.md note changing with it is a
// supply-chain change nobody reviewed. The note is the record of what was
// fetched; these checks hold the served folder to it.

// Paths, not URLs: under jsdom, URL is jsdom's own, which node:fs refuses.
const PUBLIC_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../public',
);
const ENGINE_ROOT = path.join(PUBLIC_DIR, 'engine');
const VERSION_DIR = 'stockfish-19.0.1';
const JS = 'stockfish-19-lite-single.js';
const WASM = 'stockfish-19-lite-single.wasm';

const engineFile = (name: string): string =>
  path.join(ENGINE_ROOT, VERSION_DIR, name);

const sha256 = (name: string): string =>
  createHash('sha256')
    .update(readFileSync(engineFile(name)))
    .digest('hex');

/** The recorded sha256 of each file, from SOURCE.md's "`<hex>` <file>" pairs. */
function recordedHashes(): ReadonlyMap<string, string> {
  const note = readFileSync(engineFile('SOURCE.md'), 'utf8');
  const pairs = note.matchAll(/`([0-9a-f]{64})`\s+([\w.-]+\.(?:js|wasm))/g);
  return new Map(Array.from(pairs, ([, hex = '', file = '']) => [file, hex]));
}

describe('the vendored engine (ADR 0011)', () => {
  it('is one version folder holding the engine, its licence and its source note, nothing else', () => {
    const entries = readdirSync(ENGINE_ROOT, {
      recursive: true,
    }).map(String);
    expect(entries.sort()).toEqual([
      VERSION_DIR,
      `${VERSION_DIR}/Copying.txt`,
      `${VERSION_DIR}/SOURCE.md`,
      `${VERSION_DIR}/${JS}`,
      `${VERSION_DIR}/${WASM}`,
    ]);
  });

  it('matches the sha256 recorded in SOURCE.md, byte for byte', () => {
    const recorded = recordedHashes();
    expect([...recorded.keys()].sort()).toEqual([JS, WASM]);
    expect(sha256(JS)).toBe(recorded.get(JS));
    expect(sha256(WASM)).toBe(recorded.get(WASM));
  });

  it('is the files the worker loads', () => {
    expect(ENGINE_FILES.worker).toBe(`/engine/${VERSION_DIR}/${JS}`);
    expect(path.join(PUBLIC_DIR, ENGINE_FILES.worker)).toBe(engineFile(JS));
    expect(ENGINE_FILES.wasm).toBe(`/engine/${VERSION_DIR}/${WASM}`);
    expect(path.join(PUBLIC_DIR, ENGINE_FILES.wasm)).toBe(engineFile(WASM));
  });

  it('is the engine a saved analysis names: this version, lite (#473)', () => {
    expect(ENGINE_ID).toBe(`${VERSION_DIR}-lite`);
  });
});
