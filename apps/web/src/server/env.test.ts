// @vitest-environment node
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { googleConfigured, readWebEnv, webEnvSchema, type WebEnv } from './env';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/mychess',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  BETTER_AUTH_URL: 'http://localhost:3000',
  MAIL_TRANSPORT: 'mailpit',
  MAIL_FROM: 'mychess <noreply@mychess.test>',
  MAILPIT_URL: 'http://localhost:8025',
  LICHESS_CLIENT_ID: 'mychess-local',
};

// What production needs on top of the base (security A7).
const productionReady = {
  ...base,
  BETTER_AUTH_URL: 'https://mychess.lt',
  GOOGLE_CLIENT_ID: 'google-client',
  GOOGLE_CLIENT_SECRET: 'google-secret',
};

// The base environment with one variable left out.
function without(key: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(base).filter(([name]) => name !== key),
  );
}

const issuePaths = (env: Record<string, string>) =>
  webEnvSchema.safeParse(env).error?.issues.map((issue) => issue.path) ?? [];

describe('webEnvSchema', () => {
  it('takes the test sign-in switched on with its secret locally', () => {
    expect(
      issuePaths({
        ...productionReady,
        MYCHESS_ENV: 'local',
        MYCHESS_TEST_SIGNIN: '1',
        TEST_SIGNIN_SECRET: 's'.repeat(32),
      }),
    ).toEqual([]);
  });

  it('takes a local Mailpit environment and defaults to local, test sign-in off', () => {
    expect(webEnvSchema.parse(base)).toEqual({
      ...base,
      MYCHESS_ENV: 'local',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      MYCHESS_TEST_SIGNIN: false,
    });
  });

  it('takes the local and production environments', () => {
    expect(
      webEnvSchema.parse({ ...base, MYCHESS_ENV: 'local' }).MYCHESS_ENV,
    ).toBe('local');
    expect(
      webEnvSchema.parse({ ...productionReady, MYCHESS_ENV: 'production' })
        .MYCHESS_ENV,
    ).toBe('production');
  });

  // There is no staging any more (R-166): its name is refused, not mapped.
  it.each(['staging', 'dev', 'Production', ''])(
    'refuses the environment %j',
    (name) => {
      expect(issuePaths({ ...productionReady, MYCHESS_ENV: name })).toEqual([
        ['MYCHESS_ENV'],
      ]);
    },
  );

  it('refuses a secret shorter than 32 characters', () => {
    expect(
      webEnvSchema.safeParse({ ...base, BETTER_AUTH_SECRET: 'x'.repeat(31) })
        .success,
    ).toBe(false);
  });

  it('refuses an app URL that is not a URL', () => {
    expect(
      webEnvSchema.safeParse({ ...base, BETTER_AUTH_URL: 'localhost' }).success,
    ).toBe(false);
  });

  it.each(['DATABASE_URL', 'MAIL_TRANSPORT', 'MAIL_FROM', 'LICHESS_CLIENT_ID'])(
    'refuses an environment without %s',
    (key) => {
      expect(webEnvSchema.safeParse(without(key)).success).toBe(false);
    },
  );

  it('refuses an empty sender or Lichess client', () => {
    expect(webEnvSchema.safeParse({ ...base, MAIL_FROM: 'ab' }).success).toBe(
      false,
    );
    expect(webEnvSchema.safeParse({ ...base, MAIL_FROM: 'a@b' }).success).toBe(
      true,
    );
    expect(
      webEnvSchema.safeParse({ ...base, LICHESS_CLIENT_ID: '' }).success,
    ).toBe(false);
  });

  it('needs a Resend key when sending with Resend', () => {
    expect(
      webEnvSchema.safeParse({ ...base, MAIL_TRANSPORT: 'resend' }).success,
    ).toBe(false);
    expect(
      webEnvSchema.safeParse({
        ...base,
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: '',
      }).success,
    ).toBe(false);
    expect(
      webEnvSchema.safeParse({
        ...base,
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 're_x',
      }).success,
    ).toBe(true);
  });

  it('needs a Mailpit URL when sending with Mailpit', () => {
    const withoutMailpit = without('MAILPIT_URL');
    const result = webEnvSchema.safeParse(withoutMailpit);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['MAILPIT_URL'],
    ]);
    expect(
      webEnvSchema.safeParse({
        ...withoutMailpit,
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 'k',
      }).success,
    ).toBe(true);
  });

  it('names the missing Resend key', () => {
    const result = webEnvSchema.safeParse({
      ...base,
      MAIL_TRANSPORT: 'resend',
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['RESEND_API_KEY'],
    ]);
  });

  it('needs a test secret of at least 32 characters when the test sign-in is on', () => {
    const result = webEnvSchema.safeParse({
      ...base,
      MYCHESS_TEST_SIGNIN: '1',
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['TEST_SIGNIN_SECRET'],
    ]);
    expect(
      webEnvSchema.safeParse({
        ...base,
        MYCHESS_TEST_SIGNIN: '1',
        TEST_SIGNIN_SECRET: 's'.repeat(31),
      }).success,
    ).toBe(false);
    expect(
      webEnvSchema.parse({
        ...base,
        MYCHESS_TEST_SIGNIN: '1',
        TEST_SIGNIN_SECRET: 's'.repeat(32),
      }),
    ).toMatchObject({ MYCHESS_TEST_SIGNIN: true });
  });

  it('reads the test sign-in switch as off when it says so', () => {
    expect(
      webEnvSchema.parse({ ...base, MYCHESS_TEST_SIGNIN: '0' })
        .MYCHESS_TEST_SIGNIN,
    ).toBe(false);
  });
});

describe('webEnvSchema on production (security A7)', () => {
  it('takes an https app URL and both Google credentials', () => {
    expect(
      issuePaths({ ...productionReady, MYCHESS_ENV: 'production' }),
    ).toEqual([]);
  });

  it('refuses an http app URL', () => {
    expect(
      issuePaths({
        ...productionReady,
        MYCHESS_ENV: 'production',
        BETTER_AUTH_URL: 'http://mychess.lt',
      }),
    ).toEqual([['BETTER_AUTH_URL']]);
  });

  it('takes an http app URL locally', () => {
    expect(
      issuePaths({ ...productionReady, BETTER_AUTH_URL: base.BETTER_AUTH_URL }),
    ).toEqual([]);
  });

  it.each(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'])(
    'needs %s set',
    (key) => {
      expect(
        issuePaths({
          ...productionReady,
          MYCHESS_ENV: 'production',
          [key]: '',
        }),
      ).toEqual([[key]]);
    },
  );

  // R-73, R-93: production refuses the persona sign-in at start-up, not
  // only at request time.
  it.each(['1', 'true'])(
    'refuses the test sign-in switched on (%s) in production',
    (on) => {
      expect(
        issuePaths({
          ...productionReady,
          MYCHESS_ENV: 'production',
          MYCHESS_TEST_SIGNIN: on,
          TEST_SIGNIN_SECRET: 's'.repeat(32),
        }),
      ).toEqual([['MYCHESS_TEST_SIGNIN']]);
    },
  );

  // #316, arch F4: the broadcast dump fixtures are for local E2E only.
  it('refuses a broadcast dump fixture directory in production', () => {
    expect(
      issuePaths({
        ...productionReady,
        MYCHESS_ENV: 'production',
        FIDE_DUMP_FIXTURE_DIR: '/tmp/fixtures',
      }),
    ).toEqual([['FIDE_DUMP_FIXTURE_DIR']]);
  });

  it('takes a broadcast dump fixture directory locally', () => {
    expect(
      webEnvSchema.parse({ ...base, FIDE_DUMP_FIXTURE_DIR: '/tmp/fixtures' })
        .FIDE_DUMP_FIXTURE_DIR,
    ).toBe('/tmp/fixtures');
  });

  // #349, R-199: the owner's study:read token; unset turns the community
  // broadcasts off, nothing else.
  it('takes a Lichess token, in production too', () => {
    const token = 'lip_SyntheticToken123';
    expect(
      webEnvSchema.parse({ ...base, LICHESS_TOKEN: token }).LICHESS_TOKEN,
    ).toBe(token);
    expect(
      issuePaths({
        ...productionReady,
        MYCHESS_ENV: 'production',
        LICHESS_TOKEN: token,
      }),
    ).toEqual([]);
  });

  it.each([undefined, ''])('leaves the Lichess token unset for %j', (value) => {
    const env = value === undefined ? base : { ...base, LICHESS_TOKEN: value };
    expect(webEnvSchema.parse(env).LICHESS_TOKEN).toBeUndefined();
  });

  it.each(['lip_with space', 'lip_x\nAuthorization: y', 'x'.repeat(257)])(
    'refuses a malformed Lichess token %j at start-up',
    (token) => {
      expect(issuePaths({ ...base, LICHESS_TOKEN: token })).toEqual([
        ['LICHESS_TOKEN'],
      ]);
    },
  );

  // #435: where the Lichess games client points; local E2E uses a fake.
  it.each([undefined, ''])(
    'leaves the Lichess API URL unset for %j',
    (value) => {
      const env =
        value === undefined ? base : { ...base, LICHESS_API_URL: value };
      expect(webEnvSchema.parse(env).LICHESS_API_URL).toBeUndefined();
    },
  );

  it.each(['https://lichess.org', 'http://127.0.0.1:4010'])(
    'takes the Lichess API URL %s locally',
    (url) => {
      expect(
        webEnvSchema.parse({ ...base, LICHESS_API_URL: url }).LICHESS_API_URL,
      ).toBe(url);
    },
  );

  it.each([
    'https://lichess.org/',
    'https://lichess.org/api',
    'ftp://lichess.org',
    'not a url',
  ])('refuses the malformed Lichess API URL %j at start-up', (url) => {
    expect(issuePaths({ ...base, LICHESS_API_URL: url })).toEqual([
      ['LICHESS_API_URL'],
    ]);
  });

  it('takes an https Lichess API URL in production and refuses http', () => {
    const production = { ...productionReady, MYCHESS_ENV: 'production' };
    expect(
      issuePaths({ ...production, LICHESS_API_URL: 'https://lichess.org' }),
    ).toEqual([]);
    expect(
      issuePaths({ ...production, LICHESS_API_URL: 'http://127.0.0.1:4010' }),
    ).toEqual([['LICHESS_API_URL']]);
  });

  it.each(['https://api.chess.com', 'http://127.0.0.1:3191'])(
    'takes the Chess.com API URL %s locally',
    (url) => {
      expect(
        webEnvSchema.parse({ ...base, CHESSCOM_API_URL: url }).CHESSCOM_API_URL,
      ).toBe(url);
    },
  );

  it('reads an empty Chess.com API URL as unset', () => {
    expect(
      webEnvSchema.parse({ ...base, CHESSCOM_API_URL: '' }).CHESSCOM_API_URL,
    ).toBeUndefined();
  });

  it.each(['https://api.chess.com/', 'https://api.chess.com/pub', 'nope'])(
    'refuses the malformed Chess.com API URL %j at start-up',
    (url) => {
      expect(issuePaths({ ...base, CHESSCOM_API_URL: url })).toEqual([
        ['CHESSCOM_API_URL'],
      ]);
    },
  );

  it('takes an https Chess.com API URL in production and refuses http', () => {
    const production = { ...productionReady, MYCHESS_ENV: 'production' };
    expect(
      issuePaths({ ...production, CHESSCOM_API_URL: 'https://api.chess.com' }),
    ).toEqual([]);
    expect(
      issuePaths({ ...production, CHESSCOM_API_URL: 'http://127.0.0.1:3191' }),
    ).toEqual([['CHESSCOM_API_URL']]);
  });

  it('takes production with the test sign-in switched off', () => {
    expect(
      issuePaths({
        ...productionReady,
        MYCHESS_ENV: 'production',
        MYCHESS_TEST_SIGNIN: '0',
      }),
    ).toEqual([]);
  });

  it('lets a local environment leave Google out', () => {
    expect(
      issuePaths({
        ...productionReady,
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
      }),
    ).toEqual([]);
  });
});

// Security N1: a production build (`next start`, the image) that forgot
// MYCHESS_ENV refuses to start rather than running as local.
describe('webEnvSchema under a production build (fails closed)', () => {
  it('refuses NODE_ENV production without MYCHESS_ENV', () => {
    expect(issuePaths({ ...productionReady, NODE_ENV: 'production' })).toEqual([
      ['MYCHESS_ENV'],
    ]);
  });

  it.each(['local', 'production'])(
    'takes NODE_ENV production with MYCHESS_ENV %s',
    (name) => {
      expect(
        webEnvSchema.parse({
          ...productionReady,
          NODE_ENV: 'production',
          MYCHESS_ENV: name,
        }).MYCHESS_ENV,
      ).toBe(name);
    },
  );

  it.each(['development', 'test'])(
    'defaults to local under NODE_ENV %s',
    (nodeEnv) => {
      expect(
        webEnvSchema.parse({ ...base, NODE_ENV: nodeEnv }).MYCHESS_ENV,
      ).toBe('local');
    },
  );

  // Only the lock above reads NODE_ENV; the app's environment type does
  // not offer it (tsc checks this assertion).
  it('reads NODE_ENV for the lock but does not offer it on WebEnv', () => {
    const env: WebEnv = webEnvSchema.parse({
      ...productionReady,
      NODE_ENV: 'production',
      MYCHESS_ENV: 'production',
    });
    expect(env.MYCHESS_ENV).toBe('production');
    expectTypeOf<WebEnv>().not.toHaveProperty('NODE_ENV');
  });
});

describe('webEnvSchema secret', () => {
  it.each(['local', 'production'])(
    'refuses the .env.example placeholder secret on %s',
    (name) => {
      expect(
        issuePaths({
          ...productionReady,
          MYCHESS_ENV: name,
          BETTER_AUTH_SECRET: 'change-me-to-32-or-more-random-characters',
        }),
      ).toEqual([['BETTER_AUTH_SECRET']]);
    },
  );
});

describe('readWebEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('parses the process environment', () => {
    for (const [key, value] of Object.entries(productionReady))
      vi.stubEnv(key, value);
    vi.stubEnv('MYCHESS_ENV', 'production');
    expect(readWebEnv()).toMatchObject({
      MYCHESS_ENV: 'production',
      MAIL_TRANSPORT: 'mailpit',
    });
  });

  it('throws when the process environment is incomplete', () => {
    for (const [key, value] of Object.entries(base)) vi.stubEnv(key, value);
    vi.stubEnv('BETTER_AUTH_SECRET', 'short');
    expect(() => readWebEnv()).toThrow();
  });
});

describe('googleConfigured', () => {
  it.each([
    ['google-client', 'google-secret', true],
    ['google-client', '', false],
    ['', 'google-secret', false],
    ['', '', false],
  ])('with id %j and secret %j is %s', (id, secret, configured) => {
    expect(
      googleConfigured({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }),
    ).toBe(configured);
  });
});
