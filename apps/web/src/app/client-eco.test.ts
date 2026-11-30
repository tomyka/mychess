// The browser never loads the ECO opening table (S3 decision 17, #280): the
// server names positions and sends the names. The E2E client-bundle spec
// checks the built chunks, but only after a production build, so a new
// client import that reaches the table (#419: pathOpening in
// bar-position.tsx) was caught only by CI. This walks the source instead:
// every module a 'use client' module pulls in, each value it imports from
// @mychess/chess or @mychess/domain resolved through that package's index
// to its module, and that module's imports (into @mychess/chess too),
// failing if the walk reaches openings/data/. It works on modules, not
// names, so it may flag an import tree shaking would have dropped; the fix
// then is to split the module, as path-opening.ts was split from
// classify.ts.
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';

const WEB_SRC = resolve(import.meta.dirname, '..');
const REPO = resolve(WEB_SRC, '../../..');
const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const SOURCE = /\.tsx?$/;
const IMPORT = /(?:import|export)\s+(?!type\s)([^;]*?)\s+from\s+'([^']+)'/g;
const BARE_IMPORT = /import\s+'([^']+)'/g;

/** A workspace package client code may import values from. */
interface Package {
  readonly name: string;
  readonly src: string;
  readonly index: string;
}

const workspacePackage = (name: string, dir: string): Package => {
  const src = join(REPO, dir, 'src');
  return { name, src, index: join(src, 'index.ts') };
};

const CHESS = workspacePackage('@mychess/chess', 'packages/chess');
const DOMAIN = workspacePackage('@mychess/domain', 'packages/domain');
const PACKAGES = [CHESS, DOMAIN];
const ECO_DATA = join(CHESS.src, 'openings/data') + sep;

const read = (file: string): string => readFileSync(file, 'utf8');

const isClient = (source: string): boolean =>
  /^['"]use client['"]/.test(source.trimStart());

/**
 * A 'use server' module never reaches the browser: a client module that
 * imports it gets a reference that calls the action on the server.
 */
const isServerActions = (source: string): boolean =>
  /^['"]use server['"]/.test(source.trimStart());

const isTest = (file: string): boolean => /\.test\.tsx?$/.test(file);

/** Every non-test source file under a directory. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return SOURCE.test(entry.name) && !isTest(path) ? [path] : [];
  });
}

/** The names inside a clause's braces, type-only ones left out. */
function listed(clause: string): string[][] {
  const braces = /\{([^}]*)\}/.exec(clause);
  return (braces?.[1] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !part.startsWith('type '))
    .map((part) => part.split(/\s+as\s+/));
}

/**
 * The names an import or export clause takes from its module, as that
 * module exports them. `*` stands for a namespace import or `export *`; a
 * default import is `default`.
 */
function importedNames(clause: string): string[] {
  const named = listed(clause).map((parts) => parts[0] ?? '');
  const head = clause.replace(/\{[^}]*\}/, '').trim();
  if (head.includes('*')) return ['*', ...named];
  return /^[A-Za-z_$]/.test(head) ? ['default', ...named] : named;
}

/** The names an export clause makes public, as the importer sees them. */
const exportedNames = (clause: string): string[] =>
  listed(clause).map((parts) => parts.at(-1) ?? '');

interface Import {
  readonly specifier: string;
  readonly names: readonly string[];
}

/** A module's value imports and re-exports, and its bare imports. */
function importsOf(source: string): Import[] {
  const clauses = [...source.matchAll(IMPORT)]
    .map(([, clause = '', specifier = '']) => ({
      specifier,
      names: importedNames(clause),
    }))
    .filter(({ names }) => names.length > 0);
  const bare = [...source.matchAll(BARE_IMPORT)].map(([, specifier = '']) => ({
    specifier,
    names: [],
  }));
  return [...clauses, ...bare];
}

function resolveRelative(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const base = resolve(dirname(from), specifier);
  return EXTENSIONS.map((ext) => base + ext).find(
    (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true,
  );
}

/** Whether a module declares the name, or lists it in an export clause. */
function declares(source: string, name: string): boolean {
  const escaped = name.replace(/\$/g, '\\$');
  const declared = new RegExp(
    `export\\s+(?:async\\s+)?(?:const|let|function\\*?|class)\\s+${escaped}(?![\\w$])`,
  );
  const inList = [...source.matchAll(/export\s+\{([^}]*)\}/g)].some(
    ([clause = '']) => exportedNames(clause).includes(name),
  );
  return declared.test(source) || inList;
}

/** A module's `export ... from` lines: what it re-exports, and from where. */
function reExports(source: string): { clause: string; specifier: string }[] {
  return [...source.matchAll(IMPORT)].flatMap(
    ([whole = '', clause = '', specifier = '']) =>
      whole.startsWith('export') ? [{ clause, specifier }] : [],
  );
}

/**
 * The module a package's index takes a value name from: a named re-export,
 * or the `export *` module that declares it.
 */
function moduleOf(pkg: Package, name: string): string | undefined {
  const exports = reExports(read(pkg.index));
  const named = exports.find(({ clause }) =>
    exportedNames(clause).includes(name),
  );
  if (named !== undefined) return resolveRelative(pkg.index, named.specifier);
  return exports
    .filter(({ clause }) => clause.trim() === '*')
    .map(({ specifier }) => resolveRelative(pkg.index, specifier))
    .find((file) => file !== undefined && declares(read(file), name));
}

/** Why an import of a package cannot be traced to a module. */
interface Untraced {
  readonly problem: string;
}

/** The module a package import comes from, or why it cannot be told. */
function originOf(pkg: Package, name: string): string | Untraced {
  if (name === '*')
    return {
      problem: `a namespace import of ${pkg.name} cannot be traced; import its values by name`,
    };
  if (name === 'default')
    return {
      problem: `${pkg.name} has no default export to trace; import its values by name`,
    };
  return (
    moduleOf(pkg, name) ?? {
      problem: `${pkg.name} exports no value named ${name}`,
    }
  );
}

/**
 * The modules a module pulls in: its relative imports, and with `packages`
 * the modules its value imports of those packages come from. An import
 * whose origin cannot be told is a programmer error inside a package.
 */
function targetsOf(file: string, packages: readonly Package[]): string[] {
  return importsOf(read(file)).flatMap(({ specifier, names }) => {
    const pkg = packages.find(({ name }) => name === specifier);
    if (pkg === undefined) {
      const target = resolveRelative(file, specifier);
      return target === undefined ? [] : [target];
    }
    return names.map((name) => {
      const origin = originOf(pkg, name);
      if (typeof origin === 'string') return origin;
      throw new Error(`${shown(file)}: ${origin.problem}`);
    });
  });
}

/**
 * Breadth-first walk from the given roots, not into a 'use server' module.
 * Each reached module maps to the module that first pulled it in (roots to
 * undefined), so a chain can be read back.
 */
function walk(
  roots: readonly string[],
  packages: readonly Package[] = [],
): Map<string, string | undefined> {
  const via = new Map<string, string | undefined>(
    roots.map((root) => [root, undefined]),
  );
  for (const file of via.keys())
    for (const target of targetsOf(file, packages))
      if (!via.has(target) && !isServerActions(read(target)))
        via.set(target, file);
  return via;
}

/** The chain of modules from a walk's root to the given module. */
function chainTo(
  via: ReadonlyMap<string, string | undefined>,
  file: string,
): string[] {
  const parent = via.get(file);
  return parent === undefined ? [file] : [...chainTo(via, parent), file];
}

/** Every 'use client' module under src, and every module it pulls in. */
function clientCode(): Map<string, string | undefined> {
  return walk(sources(WEB_SRC).filter((file) => isClient(read(file))));
}

/**
 * How a value a package exports reaches the ECO table: the chain of
 * modules from the one its index takes it from to the table, undefined
 * when it does not, or why the import cannot be traced.
 */
function chainToEco(
  pkg: Package,
  name: string,
): readonly string[] | Untraced | undefined {
  const origin = originOf(pkg, name);
  if (typeof origin !== 'string') return origin;
  const via = walk([origin], [CHESS]);
  const eco = [...via.keys()].find((file) => file.startsWith(ECO_DATA));
  return eco === undefined ? undefined : chainTo(via, eco);
}

const shown = (file: string): string =>
  relative(REPO, file).replaceAll(sep, '/');

/** A chain as the message shows it: each package's index where it enters. */
function shownChain(chain: readonly string[]): string {
  const inside = (pkg: Package, file: string | undefined): boolean =>
    file?.startsWith(pkg.src + sep) === true;
  return chain
    .flatMap((file, at) => {
      const pkg = PACKAGES.find(
        (each) => inside(each, file) && !inside(each, chain[at - 1]),
      );
      return pkg === undefined || pkg.index === file
        ? [file]
        : [pkg.index, file];
    })
    .map(shown)
    .join(' -> ');
}

/** The value names a module imports from each workspace package. */
function packageImports(source: string): { pkg: Package; name: string }[] {
  return importsOf(source).flatMap(({ specifier, names }) => {
    const pkg = PACKAGES.find(({ name }) => name === specifier);
    return pkg === undefined ? [] : names.map((name) => ({ pkg, name }));
  });
}

/**
 * Each client import of a workspace package that reaches the ECO table, or
 * that cannot be traced.
 */
function ecoLeaks(): string[] {
  const client = clientCode();
  return [...client.keys()].flatMap((file) =>
    packageImports(read(file)).flatMap(({ pkg, name }) => {
      const found = chainToEco(pkg, name);
      const what = `${shown(file)} imports ${name} from ${pkg.name}`;
      if (found === undefined) return [];
      if ('problem' in found) return [`${what}: ${found.problem}`];
      return [`${what}: ${shownChain([...chainTo(client, file), ...found])}`];
    }),
  );
}

/** A throwaway package whose one module takes the given chess value, removed when the test ends. */
function fixturePackage(chessValue: string): Package {
  const src = mkdtempSync(join(tmpdir(), 'client-eco-'));
  onTestFinished(() => {
    rmSync(src, { recursive: true, force: true });
  });
  const index = join(src, 'index.ts');
  writeFileSync(index, "export { named } from './named';\n");
  writeFileSync(
    join(src, 'named.ts'),
    `import { ${chessValue} } from '@mychess/chess';\nexport const named = ${chessValue};\n`,
  );
  return { name: '@fixture/domain', src, index };
}

describe('the ECO table stays out of the browser', () => {
  it('no client module, nor any module it pulls in, imports a @mychess/chess or @mychess/domain value whose module reaches openings/data/', () => {
    expect(ecoLeaks()).toEqual([]);
  });

  it('follows a name through the index and its module imports to the table', () => {
    const classify = join(CHESS.src, 'openings/classify.ts');
    const eco = join(CHESS.src, 'openings/data/eco.ts');
    expect(chainToEco(CHESS, 'ecoName')).toEqual([classify, eco]);
    expect(chainToEco(CHESS, 'repertoireOpening')).toEqual([
      join(CHESS.src, 'repertoire/split-position.ts'),
      classify,
      eco,
    ]);
    expect(shownChain([join(WEB_SRC, 'app/x.tsx'), classify, eco])).toBe(
      'apps/web/src/app/x.tsx -> packages/chess/src/index.ts -> packages/chess/src/openings/classify.ts -> packages/chess/src/openings/data/eco.ts',
    );
  });

  it('follows a domain module into @mychess/chess', () => {
    const fixture = fixturePackage('ecoName');
    expect(chainToEco(fixture, 'named')).toEqual([
      join(fixture.src, 'named.ts'),
      join(CHESS.src, 'openings/classify.ts'),
      join(CHESS.src, 'openings/data/eco.ts'),
    ]);
    expect(chainToEco(fixturePackage('openingFamily'), 'named')).toBe(
      undefined,
    );
  });

  it('passes a name whose module does not reach the table', () => {
    expect(chainToEco(CHESS, 'openingOnPath')).toBeUndefined();
    expect(chainToEco(CHESS, 'moveKey')).toBeUndefined();
    expect(chainToEco(DOMAIN, 'canDelete')).toBeUndefined();
  });

  it('fails a namespace, default or unknown import with the reason', () => {
    expect(chainToEco(DOMAIN, '*')).toEqual({
      problem:
        'a namespace import of @mychess/domain cannot be traced; import its values by name',
    });
    expect(chainToEco(CHESS, 'default')).toEqual({
      problem:
        '@mychess/chess has no default export to trace; import its values by name',
    });
    expect(chainToEco(CHESS, 'noSuchName')).toEqual({
      problem: '@mychess/chess exports no value named noSuchName',
    });
  });

  it('counts a module a client module imports as client code', () => {
    const client = clientCode();
    const pulledIn = [...client.keys()].filter((file) => !isClient(read(file)));
    expect(pulledIn).not.toEqual([]);
    for (const file of pulledIn) {
      const [root] = chainTo(client, file);
      expect(isClient(read(root ?? file))).toBe(true);
    }
    expect([...client.keys()].some(isTest)).toBe(false);
  });

  it('stops at a server actions module a client module imports', () => {
    const client = clientCode();
    const form = join(WEB_SRC, 'app/repertoires/[id]/delete-confirm.tsx');
    const actions = join(WEB_SRC, 'app/repertoires/[id]/actions.ts');
    expect(targetsOf(form, [])).toContain(actions);
    expect(client.has(form)).toBe(true);
    expect(client.has(actions)).toBe(false);
  });

  it('reads a module declaring a name, directly or in an export list', () => {
    expect(declares('export function ecoName() {}', 'ecoName')).toBe(true);
    expect(declares('const a = 1;\nexport { a as b };', 'b')).toBe(true);
    expect(declares('export const ecoNames = 1;', 'ecoName')).toBe(false);
  });

  it('reads the names an import takes, type-only ones left out', () => {
    const names = (source: string): string[] =>
      packageImports(source).map(({ name }) => name);
    expect(
      names("import { a, b as c, type D } from '@mychess/chess';"),
    ).toEqual(['a', 'b']);
    expect(names("import type { A } from '@mychess/domain';")).toEqual([]);
    expect(names("import { type A } from '@mychess/chess';")).toEqual([]);
    expect(names("import * as chess from '@mychess/chess';")).toEqual(['*']);
    expect(names("import chess from '@mychess/domain';")).toEqual(['default']);
  });
});
