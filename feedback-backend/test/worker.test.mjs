import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { handleRequest, cleanupExpiredRecords } from '../src/worker.mjs';
import { createGitHubAppJwt } from '../src/githubAuth.mjs';
import { MAX_PAYLOAD_BYTES, validateSubmitPayload, sanitizeText } from '../src/validation.mjs';
import { formatGitHubIssueBody } from '../src/issueTemplate.mjs';

function createMockD1() {
  const idempotency = new Map();
  const rateLimits = new Map();

  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('FROM rate_limits')) {
                return rateLimits.get(args[0]) || null;
              }
              if (sql.includes('FROM idempotency_records')) {
                return idempotency.get(args[0]) || null;
              }
              return null;
            },
            async run() {
              if (sql.includes('INSERT INTO rate_limits')) {
                rateLimits.set(args[0], { bucket_key: args[0], count: 1, window_start: args[1] });
              } else if (sql.includes('UPDATE rate_limits')) {
                const row = rateLimits.get(args[0]);
                if (row) row.count += 1;
              } else if (sql.includes('INSERT INTO idempotency_records')) {
                idempotency.set(args[0], {
                  idempotency_key: args[0],
                  status: args[1],
                  issue_number: null,
                  issue_url: null
                });
              } else if (sql.includes('UPDATE idempotency_records SET status = ?, issue_number')) {
                const row = idempotency.get(args[4]);
                if (row) {
                  row.status = args[0];
                  row.issue_number = args[1];
                  row.issue_url = args[2];
                }
              } else if (sql.includes('UPDATE idempotency_records SET status = ?, updated_at')) {
                const row = idempotency.get(args[2]);
                if (row) row.status = args[0];
              }
              return { success: true };
            }
          };
        }
      };
    }
  };
}

function makeEnv(overrides = {}) {
  return {
    REQUIRE_HTTPS: 'true',
    GITHUB_REPO_OWNER: 'JagaTheGhost',
    GITHUB_REPO_NAME: 'JBeam.editor',
    GITHUB_APP_ID: '123456',
    GITHUB_APP_PRIVATE_KEY: 'PLACEHOLDER_KEY',
    GITHUB_INSTALLATION_ID: '7890',
    RATE_LIMIT_MAX: '10',
    RATE_LIMIT_WINDOW_SEC: '900',
    DB: createMockD1(),
    ...overrides
  };
}

function makeValidPayload(overrides = {}) {
  return {
    idempotencyKey: 'jbeam_test_key_12345',
    category: 'bug',
    title: 'Viewport camera resets on save',
    description: 'Saving a JBeam file resets the 3D viewport camera orbit target.',
    stepsToReproduce: '1. Orbit camera\n2. Press Ctrl+S',
    expectedBehavior: 'Camera stays in place',
    actualBehavior: 'Camera resets to origin',
    includeDiagnostics: false,
    appVersion: '0.5.0',
    distributionChannel: 'microsoft-store',
    ...overrides
  };
}

test('creates a GitHub issue on valid submission and enforces allowlisted labels', async () => {
  let capturedIssue = null;
  const env = makeEnv();
  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
    body: JSON.stringify(makeValidPayload())
  });

  const res = await handleRequest(req, env, {
    getInstallationToken: async () => 'mock-install-token',
    createGitHubIssue: async (args) => {
      capturedIssue = args;
      return {
        issueNumber: 42,
        issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/42'
      };
    }
  });

  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.issueNumber, 42);
  assert.equal(json.newlyCreated, true);
  assert.deepEqual(capturedIssue.labels, ['bug', 'user-feedback', 'automated-report']);
});

test('rejects invalid request schema and invalid categories', async () => {
  const env = makeEnv();
  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeValidPayload({ category: 'arbitrary-label', title: 'ab' }))
  });

  const res = await handleRequest(req, env);
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.ok, false);
});

test('rejects oversized payloads', async () => {
  const env = makeEnv();
  const huge = 'x'.repeat(MAX_PAYLOAD_BYTES + 100);
  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeValidPayload({ description: huge }))
  });

  const res = await handleRequest(req, env);
  assert.equal(res.status, 413);
});

test('returns 503 when GitHub App credentials are missing without leaking secrets', async () => {
  const env = makeEnv({ GITHUB_APP_PRIVATE_KEY: '' });
  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeValidPayload())
  });

  const res = await handleRequest(req, env);
  assert.equal(res.status, 503);
  const json = await res.json();
  assert.equal(json.ok, false);
  assert.doesNotMatch(json.error, /PRIVATE KEY|GITHUB_APP/i);
});

test('handles GitHub API failures safely', async () => {
  const env = makeEnv();
  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeValidPayload())
  });

  const res = await handleRequest(req, env, {
    getInstallationToken: async () => 'mock-token',
    createGitHubIssue: async () => {
      const err = new Error('GitHub internal error');
      err.status = 502;
      throw err;
    }
  });

  assert.equal(res.status, 502);
  const json = await res.json();
  assert.equal(json.ok, false);
  assert.match(json.error, /saved locally/i);
});

test('enforces rate limiting', async () => {
  const env = makeEnv({ RATE_LIMIT_MAX: '2' });
  const deps = {
    getInstallationToken: async () => 'mock-token',
    createGitHubIssue: async () => ({
      issueNumber: 1,
      issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/1'
    })
  };

  for (let i = 0; i < 2; i++) {
    const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.9' },
      body: JSON.stringify(makeValidPayload({ idempotencyKey: `jbeam_rate_key_${i}_1234` }))
    });
    const res = await handleRequest(req, env, deps);
    assert.equal(res.status, 201);
  }

  const blockedReq = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.9' },
    body: JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_rate_key_3_1234' }))
  });
  const blockedRes = await handleRequest(blockedReq, env, deps);
  assert.equal(blockedRes.status, 429);
});

test('enforces idempotency so retries return existing issue without creating duplicates', async () => {
  const env = makeEnv();
  let createCalls = 0;
  const deps = {
    getInstallationToken: async () => 'mock-token',
    createGitHubIssue: async () => {
      createCalls += 1;
      return {
        issueNumber: 99,
        issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/99'
      };
    }
  };

  const payload = JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_idemp_99999' }));

  const res1 = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    }),
    env,
    deps
  );
  assert.equal(res1.status, 201);

  const res2 = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    }),
    env,
    deps
  );
  assert.equal(res2.status, 200);
  const json2 = await res2.json();
  assert.equal(json2.issueNumber, 99);
  assert.equal(json2.newlyCreated, false);
  assert.equal(createCalls, 1);
});

test('strips diagnostics when includeDiagnostics is false and sanitizes when true', () => {
  const optedOut = validateSubmitPayload(
    makeValidPayload({
      includeDiagnostics: false,
      diagnostics: { entries: [{ level: 'error', message: 'Should be stripped' }] }
    })
  );
  assert.equal(optedOut.valid, true);
  assert.equal(optedOut.report.diagnostics, null);

  const optedIn = validateSubmitPayload(
    makeValidPayload({
      includeDiagnostics: true,
      diagnostics: {
        context: { appVersion: '0.5.0', distributionChannel: 'github-release' },
        entries: [
          {
            ts: '2026-12-22T00:00:00Z',
            level: 'error',
            subsystem: 'viewport',
            message: 'Crash in C:\\Users\\SecretUser\\car.jbeam token ghp_1234567890abcdef'
          }
        ]
      }
    })
  );
  assert.equal(optedIn.valid, true);
  const body = formatGitHubIssueBody(optedIn.report);
  assert.doesNotMatch(body, /SecretUser/);
  assert.doesNotMatch(body, /ghp_1234567890abcdef/);
  assert.match(body, /<USER>/);
});

test('rejects non-HTTPS requests in production mode', async () => {
  const env = makeEnv({ REQUIRE_HTTPS: 'true' });
  const req = new Request('http://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeValidPayload())
  });
  const res = await handleRequest(req, env);
  assert.equal(res.status, 403);
});

test('signs GitHub App JWTs for both PKCS#1 (RSA PRIVATE KEY) and PKCS#8 PEMs', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pkcs1Pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const pkcs8Pem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  const jwt1 = await createGitHubAppJwt('12345', pkcs1Pem);
  const jwt8 = await createGitHubAppJwt('12345', pkcs8Pem);

  assert.equal(jwt1.split('.').length, 3);
  assert.equal(jwt8.split('.').length, 3);
});

test('sanitizeText redacts non-profile Windows drive, UNC, network share, Unix, and nested paths', () => {
  const drive = sanitizeText('Error in D:\\Projects\\SecretMod\\car.jbeam');
  assert.match(drive, /D:\\<PATH>\\car\.jbeam/);
  assert.doesNotMatch(drive, /SecretMod/);

  const unc = sanitizeText('Path \\\\fileserver\\team\\secret\\part.jbeam');
  assert.match(unc, /\\\\<UNC_HOST>\\<SHARE>\\<PATH>\\part\.jbeam/);
  assert.doesNotMatch(unc, /fileserver/);

  const share = sanitizeText('Open smb://nas/mods/wip/mesh.dae');
  assert.match(share, /smb:\/\/<HOST>\/<PATH>\/mesh\.dae/);

  const unix = sanitizeText('Read /mnt/ssd/alice/mod.jbeam and /home/bob/src/index.js');
  assert.match(unix, /\/<PATH>\/mod\.jbeam/);
  assert.match(unix, /\/home\/<USER>\/src\/index\.js/);

  const nested = sanitizeText('At "E:\\Work\\Private\\app.js" (https://github.com/JagaTheGhost/JBeam.editor)');
  assert.match(nested, /E:\\<PATH>\\app\.js/);
  assert.match(nested, /https:\/\/github\.com\/JagaTheGhost\/JBeam\.editor/);
});

test('cleanupExpiredRecords enforces D1 retention boundaries and never throws on DB error', async () => {
  const nowMs = Date.UTC(2026, 11, 22, 3, 0, 0);
  const queries = [];
  const mockDb = {
    prepare(sql) {
      return {
        bind(...args) {
          queries.push({ sql, args });
          return {
            async run() {
              return { meta: { changes: 2 } };
            }
          };
        }
      };
    }
  };

  const res = await cleanupExpiredRecords({ DB: mockDb, RATE_LIMIT_WINDOW_SEC: '900' }, nowMs);
  assert.equal(res.ok, true);
  assert.equal(res.deletedRateLimits, 2);
  assert.equal(res.deletedIdempotency, 2);
  assert.equal(res.deletedAssociations, 2);
  assert.equal(queries.length, 3);
  assert.equal(queries[0].args[0], Math.floor(nowMs / 1000) - 900);

  const failingDb = {
    prepare() {
      return {
        bind() {
          return {
            async run() {
              throw new Error('D1 transient failure');
            }
          };
        }
      };
    }
  };
  const errRes = await cleanupExpiredRecords({ DB: failingDb }, nowMs);
  assert.equal(errRes.ok, false);
  assert.match(errRes.error, /D1 transient failure/);
});

test('endpoint-specific rate limiting: independent buckets, Retry-After, hashed IP, missing IP, DB error resilience, and idempotent replay', async () => {
  const rateLimits = new Map();
  const idempotency = new Map();
  const mockDb = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('FROM rate_limits')) return rateLimits.get(args[0]) || null;
              if (sql.includes('FROM idempotency_records')) return idempotency.get(args[0]) || null;
              return null;
            },
            async run() {
              if (sql.includes('INSERT INTO rate_limits')) {
                rateLimits.set(args[0], { bucket_key: args[0], count: 1, window_start: args[1] });
              } else if (sql.includes('UPDATE rate_limits')) {
                const cur = rateLimits.get(args[0]);
                if (cur) cur.count += 1;
              } else if (sql.includes('INSERT INTO idempotency_records')) {
                idempotency.set(args[0], {
                  idempotency_key: args[0],
                  status: args[1],
                  issue_number: null,
                  issue_url: null
                });
              } else if (sql.includes('UPDATE idempotency_records')) {
                const cur = idempotency.get(args[args.length - 1]);
                if (cur) {
                  cur.status = args[0];
                  if (sql.includes('issue_number = ?')) {
                    cur.issue_number = args[1];
                    cur.issue_url = args[2];
                  }
                }
              }
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };

  const env = makeEnv({
    DB: mockDb,
    PREFLIGHT_RATE_LIMIT_MAX: '2',
    STATUS_RATE_LIMIT_MAX: '3',
    RATE_LIMIT_MAX: '1',
    RATE_LIMIT_WINDOW_SEC: '900'
  });

  const deps = {
    getInstallationToken: async () => 'ghs_tok',
    searchGitHubIssues: async () => [],
    getGitHubIssueStatus: async ({ issueNumber }) => ({
      issueNumber,
      issueUrl: `https://github.com/JagaTheGhost/JBeam.editor/issues/${issueNumber}`,
      state: 'open',
      title: 'Test issue',
      updatedAt: '2026-12-22T00:00:00Z'
    }),
    createGitHubIssue: async () => ({
      issueNumber: 55,
      issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/55'
    })
  };

  const rawIp = '203.0.113.42';

  // 1. Exhaust preflight (limit 2) -> 3rd returns 429 with Retry-After
  for (let i = 0; i < 2; i++) {
    const r = await handleRequest(
      new Request('https://feedback.example.test/api/v1/reports/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': rawIp },
        body: JSON.stringify(makeValidPayload())
      }),
      env,
      deps
    );
    assert.equal(r.status, 200);
  }
  const pf429 = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/preflight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': rawIp },
      body: JSON.stringify(makeValidPayload())
    }),
    env,
    deps
  );
  assert.equal(pf429.status, 429);
  assert.ok(Number(pf429.headers.get('Retry-After')) >= 1);

  // 2. Bucket keys never contain raw IP
  for (const key of rateLimits.keys()) {
    assert.equal(key.includes(rawIp), false);
    assert.match(key, /^(preflight|status|submit):[0-9a-f]{16}$/);
  }

  // 3. Independent buckets: status polling and submit still succeed
  for (let i = 0; i < 3; i++) {
    const stRes = await handleRequest(
      new Request('https://feedback.example.test/api/v1/reports/status/55', {
        method: 'GET',
        headers: { 'cf-connecting-ip': rawIp }
      }),
      env,
      deps
    );
    assert.equal(stRes.status, 200);
  }
  const st429 = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/status/55', {
      method: 'GET',
      headers: { 'cf-connecting-ip': rawIp }
    }),
    env,
    deps
  );
  assert.equal(st429.status, 429);
  assert.ok(Number(st429.headers.get('Retry-After')) >= 1);

  // 4. Submit (limit 1) succeeds, then 2nd new key gets 429, while idempotent replay still returns 200
  const sub1 = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': rawIp },
      body: JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_rl_idem_1' }))
    }),
    env,
    deps
  );
  assert.equal(sub1.status, 201);

  const subReplay = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': rawIp },
      body: JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_rl_idem_1' }))
    }),
    env,
    deps
  );
  assert.equal(subReplay.status, 200);
  const replayBody = await subReplay.json();
  assert.equal(replayBody.issueNumber, 55);
  assert.equal(replayBody.newlyCreated, false);

  const sub2 = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': rawIp },
      body: JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_rl_idem_2' }))
    }),
    env,
    deps
  );
  assert.equal(sub2.status, 429);
  assert.ok(Number(sub2.headers.get('Retry-After')) >= 1);

  // 5. Missing cf-connecting-ip falls back safely to hashed 'local' bucket
  const noIpRes = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/status/55', { method: 'GET' }),
    env,
    deps
  );
  assert.equal(noIpRes.status, 200);

  // 6. Rate-limit DB failure fails open without breaking legitimate submission
  const brokenRlDb = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes('FROM rate_limits')) throw new Error('rate_limits offline');
              return null;
            },
            async run() {
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  const failOpenRes = await handleRequest(
    new Request('https://feedback.example.test/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeValidPayload({ idempotencyKey: 'jbeam_rl_failopen' }))
    }),
    makeEnv({ DB: brokenRlDb }),
    deps
  );
  assert.equal(failOpenRes.status, 201);
});

test('D1 retention stateful boundary verification: preserves active references and is idempotent', async () => {
  const nowMs = Date.UTC(2026, 11, 22, 3, 0, 0);
  const nowSec = Math.floor(nowMs / 1000);
  const isoAgo = (ms) => new Date(nowMs - ms).toISOString();

  const state = {
    rateLimits: [
      { bucket_key: 'rl_fresh', window_start: nowSec - 899 },
      { bucket_key: 'rl_expired', window_start: nowSec - 901 }
    ],
    idempotency: [
      { idempotency_key: 'sub_fresh', status: 'submitted', updated_at: isoAgo(29 * 86400 * 1000) },
      { idempotency_key: 'sub_old', status: 'submitted', updated_at: isoAgo(31 * 86400 * 1000) },
      { idempotency_key: 'fail_fresh', status: 'failed', updated_at: isoAgo(6 * 86400 * 1000) },
      { idempotency_key: 'fail_old', status: 'failed', updated_at: isoAgo(8 * 86400 * 1000) },
      { idempotency_key: 'prog_fresh', status: 'in_progress', updated_at: isoAgo(59 * 60 * 1000) },
      { idempotency_key: 'prog_stale', status: 'in_progress', updated_at: isoAgo(61 * 60 * 1000) }
    ],
    associations: [
      { id: 1, idempotency_key: 'sub_fresh', created_at: isoAgo(95 * 86400 * 1000) }, // active ref -> KEEP
      { id: 2, idempotency_key: 'sub_old', created_at: isoAgo(95 * 86400 * 1000) }, // purged ref -> DELETE
      { id: 3, idempotency_key: 'recent_orphan', created_at: isoAgo(89 * 86400 * 1000) } // <90d -> KEEP
    ]
  };

  const statefulDb = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (sql.includes('DELETE FROM rate_limits')) {
                const before = state.rateLimits.length;
                state.rateLimits = state.rateLimits.filter((r) => r.window_start >= args[0]);
                return { meta: { changes: before - state.rateLimits.length } };
              }
              if (sql.includes('DELETE FROM idempotency_records')) {
                const before = state.idempotency.length;
                const [subCut, failCut, progCut] = args;
                state.idempotency = state.idempotency.filter((r) => {
                  if (r.status === 'submitted' && r.updated_at < subCut) return false;
                  if (r.status === 'failed' && r.updated_at < failCut) return false;
                  if (r.status === 'in_progress' && r.updated_at < progCut) return false;
                  return true;
                });
                return { meta: { changes: before - state.idempotency.length } };
              }
              if (sql.includes('DELETE FROM fingerprint_associations')) {
                const before = state.associations.length;
                const activeKeys = new Set(state.idempotency.map((r) => r.idempotency_key));
                state.associations = state.associations.filter(
                  (a) => !(a.created_at < args[0] && !activeKeys.has(a.idempotency_key))
                );
                return { meta: { changes: before - state.associations.length } };
              }
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };

  const run1 = await cleanupExpiredRecords({ DB: statefulDb, RATE_LIMIT_WINDOW_SEC: '900' }, nowMs);
  assert.equal(run1.ok, true);
  assert.equal(run1.deletedRateLimits, 1);
  assert.equal(run1.deletedIdempotency, 3);
  assert.equal(run1.deletedAssociations, 1);
  assert.deepEqual(state.rateLimits.map((r) => r.bucket_key), ['rl_fresh']);
  assert.deepEqual(state.idempotency.map((r) => r.idempotency_key), ['sub_fresh', 'fail_fresh', 'prog_fresh']);
  assert.deepEqual(state.associations.map((a) => a.id), [1, 3]);

  // Repeated execution is idempotent
  const run2 = await cleanupExpiredRecords({ DB: statefulDb, RATE_LIMIT_WINDOW_SEC: '900' }, nowMs);
  assert.equal(run2.ok, true);
  assert.equal(run2.deletedRateLimits, 0);
  assert.equal(run2.deletedIdempotency, 0);
  assert.equal(run2.deletedAssociations, 0);
});

test('validateSubmitPayload enforces strict 4-field hardwareSpecs schema and formats GitHub issue body', () => {
  const base = {
    idempotencyKey: 'jbeam_hw_test_001',
    category: 'bug',
    title: 'Viewport stutter on high poly mesh',
    description: 'Frame rate drops when orbiting detailed vehicle.',
    includeDiagnostics: false
  };

  // 1. Disabled hardware specs omits hardwareSpecs even if passed
  const disabled = validateSubmitPayload({
    ...base,
    includeHardwareSpecs: false,
    hardwareSpecs: { cpu: 'Intel', gpu: 'RTX', ram: '16 GB', vram: '8 GB' }
  });
  assert.equal(disabled.valid, true);
  assert.equal(disabled.report.includeHardwareSpecs, false);
  assert.equal(disabled.report.hardwareSpecs, null);
  assert.doesNotMatch(formatGitHubIssueBody(disabled.report), /### Hardware Specifications/);

  // 2. Rejects unexpected hardware fields
  const extraField = validateSubmitPayload({
    ...base,
    includeHardwareSpecs: true,
    hardwareSpecs: {
      cpu: 'Intel Core i5-12400',
      gpu: 'NVIDIA GeForce RTX 3060',
      ram: '16 GB',
      vram: '12 GB',
      serialNumber: 'SECRET-123'
    }
  });
  assert.equal(extraField.valid, false);
  assert.match(extraField.error, /Unexpected hardware specification field/i);

  // 3. Rejects non-string values
  const badType = validateSubmitPayload({
    ...base,
    includeHardwareSpecs: true,
    hardwareSpecs: { cpu: 123, gpu: 'RTX 3060', ram: '16 GB', vram: '12 GB' }
  });
  assert.equal(badType.valid, false);
  assert.match(badType.error, /must be a string/i);

  // 4. Accepts valid 4 fields and formats markdown
  const valid = validateSubmitPayload({
    ...base,
    includeHardwareSpecs: true,
    hardwareSpecs: {
      cpu: 'Intel Core i5-12400',
      gpu: 'NVIDIA GeForce RTX 3060',
      ram: '16 GB',
      vram: '12 GB'
    }
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(Object.keys(valid.report.hardwareSpecs).sort(), ['cpu', 'gpu', 'ram', 'vram']);
  const md = formatGitHubIssueBody(valid.report);
  assert.match(md, /### Hardware Specifications/);
  assert.match(md, /- \*\*CPU:\*\* Intel Core i5-12400/);
  assert.match(md, /- \*\*GPU:\*\* NVIDIA GeForce RTX 3060/);
  assert.match(md, /- \*\*RAM:\*\* 16 GB/);
  assert.match(md, /- \*\*VRAM:\*\* 12 GB/);
});
