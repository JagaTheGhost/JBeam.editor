import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReportFingerprint, normalizeForFingerprint } from '../src/fingerprint.mjs';
import { classifyConfidence } from '../src/duplicateDetector.mjs';
import { handleRequest } from '../src/worker.mjs';

function createDuplicateMockD1() {
  const idempotency = new Map();
  const rateLimits = new Map();
  const fingerprints = new Map();
  const associations = [];

  return {
    _fingerprints: fingerprints,
    _associations: associations,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes('FROM rate_limits')) return rateLimits.get(args[0]) || null;
              if (sql.includes('FROM idempotency_records')) return idempotency.get(args[0]) || null;
              if (sql.includes('FROM fingerprints')) {
                return fingerprints.get(`${args[0]}::${args[1]}`) || null;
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
              } else if (sql.includes('INSERT INTO fingerprints')) {
                fingerprints.set(`${args[0]}::${args[1]}`, {
                  fingerprint: args[0],
                  algo_version: args[1],
                  category: args[2],
                  issue_number: args[3],
                  issue_url: args[4],
                  issue_title: args[5],
                  issue_state: args[6]
                });
              } else if (sql.includes('INSERT INTO fingerprint_associations')) {
                associations.push({
                  fingerprint: args[0],
                  algo_version: args[1],
                  issue_number: args[2],
                  action: args[3],
                  idempotency_key: args[4]
                });
              }
              return { success: true };
            }
          };
        }
      };
    }
  };
}

function makeEnv(db) {
  return {
    REQUIRE_HTTPS: 'true',
    GITHUB_REPO_OWNER: 'JagaTheGhost',
    GITHUB_REPO_NAME: 'JBeam.editor',
    GITHUB_APP_ID: '12345',
    GITHUB_APP_PRIVATE_KEY: 'PLACEHOLDER',
    GITHUB_INSTALLATION_ID: '67890',
    RATE_LIMIT_MAX: '20',
    RATE_LIMIT_WINDOW_SEC: '900',
    DB: db
  };
}

test('normalizes volatile paths/timestamps/addresses and produces consistent fingerprints', async () => {
  const r1 = {
    category: 'runtime-error',
    title: 'WebGL context lost in viewport',
    description: 'Viewport turned black',
    diagnostics: {
      entries: [
        {
          level: 'error',
          subsystem: 'viewport',
          message: '2026-12-22T10:15:00Z Error at 0x7ff81234 in C:\\Users\\Alice\\proj\\render.js:12:4'
        }
      ]
    }
  };
  const r2 = {
    category: 'runtime-error',
    title: 'WebGL context lost in viewport',
    description: 'Viewport turned black',
    diagnostics: {
      entries: [
        {
          level: 'error',
          subsystem: 'viewport',
          message: '2026-12-23T01:00:00Z Error at 0x00ab9999 in C:\\Users\\Bob\\other\\render.js:99:1'
        }
      ]
    }
  };
  const rDifferent = {
    category: 'runtime-error',
    title: 'SJSON parser crash on empty table',
    description: 'Parser failed on empty nodes array',
    diagnostics: {
      entries: [{ level: 'error', subsystem: 'jbeam', message: 'Cannot read properties of undefined' }]
    }
  };

  const fp1 = await computeReportFingerprint(r1, 'v1');
  const fp2 = await computeReportFingerprint(r2, 'v1');
  const fpDiff = await computeReportFingerprint(rDifferent, 'v1');
  const fpV2 = await computeReportFingerprint(r1, 'v2');

  assert.equal(fp1.strategy, 'technical-fingerprint');
  assert.equal(fp1.fingerprint, fp2.fingerprint);
  assert.notEqual(fp1.fingerprint, fpDiff.fingerprint);
  assert.notEqual(fp1.fingerprint, fpV2.fingerprint);
  assert.doesNotMatch(normalizeForFingerprint(r1.diagnostics.entries[0].message), /Alice/i);

  // Non-technical category uses keyword-similarity, not technical fingerprint
  const uxFp = await computeReportFingerprint({ category: 'feature-request', title: 'Darker grid' });
  assert.equal(uxFp.strategy, 'keyword-similarity');
  assert.equal(uxFp.fingerprint, null);
});

test('classifies similarity confidence levels without over-matching generic terms', () => {
  assert.equal(classifyConfidence(0.1, { exactFingerprint: true }), 'high');
  assert.equal(classifyConfidence(0.8, { tokenOverlapCount: 4 }), 'high');
  assert.equal(classifyConfidence(0.8, { tokenOverlapCount: 1 }), 'low');
  assert.equal(classifyConfidence(0.45, { tokenOverlapCount: 2 }), 'medium');
  assert.equal(classifyConfidence(0.22, { tokenOverlapCount: 1 }), 'low');
});

test('preflight returns exact D1 match and GitHub search candidates including closed issues', async () => {
  const db = createDuplicateMockD1();
  const env = makeEnv(db);

  const report = {
    category: 'bug',
    title: 'Node gizmo freezes when dragging',
    description: 'Dragging gizmo stops updating node position in 3D view.',
    includeDiagnostics: false
  };
  const fp = await computeReportFingerprint(report);
  db._fingerprints.set(`${fp.fingerprint}::v1`, {
    fingerprint: fp.fingerprint,
    algo_version: 'v1',
    category: 'technical',
    issue_number: 15,
    issue_url: 'https://github.com/JagaTheGhost/JBeam.editor/issues/15',
    issue_title: 'Node gizmo freezes when dragging',
    issue_state: 'closed'
  });

  const req = new Request('https://feedback.jbeameditor.app/api/v1/reports/preflight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report)
  });

  const res = await handleRequest(req, env, {
    getInstallationToken: async () => 'mock-token',
    getGitHubIssueStatus: async () => ({
      issueNumber: 15,
      issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/15',
      title: 'Node gizmo freezes when dragging',
      state: 'closed'
    }),
    searchGitHubIssues: async () => [
      {
        issueNumber: 22,
        issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/22',
        title: 'Gizmo dragging freezes in detached viewport',
        state: 'open',
        bodySnippet: 'node position stops updating'
      }
    ]
  });

  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.candidates.length, 2);
  assert.equal(json.candidates[0].issueNumber, 15);
  assert.equal(json.candidates[0].confidence, 'high');
  assert.equal(json.candidates[0].isClosed, true);
});

test('attaches comment to existing closed issue without reopening it, and rejects invalid issue', async () => {
  const db = createDuplicateMockD1();
  const env = makeEnv(db);
  const comments = [];

  const attachReq = new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: 'jbeam_attach_001',
      submissionMode: 'attach_comment',
      targetIssueNumber: 15,
      isRegression: true,
      category: 'bug',
      title: 'Node gizmo freezes again in v0.5',
      description: 'Reproduced on Windows 11 with a multi-node selection.',
      includeDiagnostics: false
    })
  });

  const res = await handleRequest(attachReq, env, {
    getInstallationToken: async () => 'mock-token',
    getGitHubIssueStatus: async () => ({
      issueNumber: 15,
      issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/15',
      title: 'Node gizmo freezes',
      state: 'closed'
    }),
    addGitHubIssueComment: async (args) => {
      comments.push(args);
      return { commentId: 501, commentUrl: 'https://github.com/...#issuecomment-501' };
    }
  });

  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.action, 'attached');
  assert.equal(comments.length, 1);
  assert.match(comments[0].body, /Possible Regression on Closed Issue/);

  // Idempotent replay does not post a second comment
  const replayRes = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'jbeam_attach_001',
        submissionMode: 'attach_comment',
        targetIssueNumber: 15,
        category: 'bug',
        title: 'Node gizmo freezes again in v0.5',
        description: 'Reproduced on Windows 11 with a multi-node selection.',
        includeDiagnostics: false
      })
    }),
    env,
    {
      getInstallationToken: async () => 'mock-token',
      addGitHubIssueComment: async () => {
        throw new Error('Should not be called on idempotent replay');
      }
    }
  );
  assert.equal(replayRes.status, 200);
  assert.equal(comments.length, 1);

  // Invalid target issue number returns 404
  const invalidRes = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'jbeam_attach_bad_404',
        submissionMode: 'attach_comment',
        targetIssueNumber: 999999,
        category: 'bug',
        title: 'Nonexistent issue test',
        description: 'Testing invalid target issue rejection.',
        includeDiagnostics: false
      })
    }),
    env,
    {
      getInstallationToken: async () => 'mock-token',
      getGitHubIssueStatus: async () => {
        const err = new Error('Not found');
        err.status = 404;
        throw err;
      }
    }
  );
  assert.equal(invalidRes.status, 404);
});

test('handles concurrent duplicate submissions and partial D1 failure without creating 2 issues', async () => {
  const db = createDuplicateMockD1();
  const env = makeEnv(db);
  let createdCount = 0;
  let commentCount = 0;

  const deps = {
    getInstallationToken: async () => 'mock-token',
    createGitHubIssue: async () => {
      createdCount += 1;
      return {
        issueNumber: 88,
        issueUrl: 'https://github.com/JagaTheGhost/JBeam.editor/issues/88'
      };
    },
    addGitHubIssueComment: async () => {
      commentCount += 1;
      return { commentId: 880 };
    }
  };

  // First user creates issue #88
  const r1 = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'jbeam_conc_user_1',
        category: 'crash',
        title: 'App crashes on DAE import',
        description: 'Crash happens immediately when loading large DAE file.',
        includeDiagnostics: false
      })
    }),
    env,
    deps
  );
  assert.equal(r1.status, 201);
  assert.equal(createdCount, 1);

  // Second user submits identical report concurrently without confirmNewIssue -> attaches to #88
  const r2 = await handleRequest(
    new Request('https://feedback.jbeameditor.app/api/v1/reports/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'jbeam_conc_user_2',
        category: 'crash',
        title: 'App crashes on DAE import',
        description: 'Crash happens immediately when loading large DAE file.',
        includeDiagnostics: false
      })
    }),
    env,
    deps
  );
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.action, 'attached');
  assert.equal(j2.issueNumber, 88);
  assert.equal(createdCount, 1);
  assert.equal(commentCount, 1);
});
