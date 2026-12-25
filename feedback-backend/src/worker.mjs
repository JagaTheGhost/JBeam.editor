/**
 * JBeam.editor Feedback & Diagnostics Backend (Cloudflare Worker)
 * Endpoints:
 *   POST /api/v1/reports/preflight
 *   POST /api/v1/reports/submit
 *   GET  /api/v1/reports/status/:issueNumber
 */
import {
  MAX_PAYLOAD_BYTES,
  validatePreflightPayload,
  validateSubmitPayload
} from './validation.mjs';
import { getInstallationToken } from './githubAuth.mjs';
import {
  createGitHubIssue,
  getGitHubIssueStatus,
  searchGitHubIssues,
  addGitHubIssueComment
} from './githubClient.mjs';
import { formatGitHubIssueBody, formatGitHubCommentBody } from './issueTemplate.mjs';
import { computeReportFingerprint } from './fingerprint.mjs';
import { detectDuplicateIssues } from './duplicateDetector.mjs';

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function isHttpsAllowed(request, env) {
  if (env.REQUIRE_HTTPS === 'false') return true;
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') return true;
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

async function hashClientBucket(rawIp) {
  const data = new TextEncoder().encode(rawIp || 'unknown');
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function checkRateLimit(db, bucketKey, maxRequests, windowSec, nowSec = Math.floor(Date.now() / 1000)) {
  if (!db) return { allowed: true, retryAfterSec: 0 };
  try {
    const existing = await db
      .prepare('SELECT count, window_start FROM rate_limits WHERE bucket_key = ?')
      .bind(bucketKey)
      .first();

    if (!existing || nowSec - existing.window_start >= windowSec) {
      await db
        .prepare(
          'INSERT INTO rate_limits (bucket_key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET count = 1, window_start = excluded.window_start'
        )
        .bind(bucketKey, nowSec)
        .run();
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, windowSec - (nowSec - existing.window_start));
      return { allowed: false, retryAfterSec };
    }

    await db
      .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
      .bind(bucketKey)
      .run();
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    // Do not break feedback operations if rate-limit storage has a transient failure
    return { allowed: true, retryAfterSec: 0 };
  }
}

async function parseJsonBody(request) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_PAYLOAD_BYTES) {
    return { error: 'Payload exceeds maximum allowed size.', status: 413 };
  }
  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > MAX_PAYLOAD_BYTES) {
    return { error: 'Payload exceeds maximum allowed size.', status: 413 };
  }
  try {
    return { data: JSON.parse(rawText) };
  } catch {
    return { error: 'Invalid JSON request body.', status: 400 };
  }
}

async function recordFingerprintAssociation(
  db,
  { fingerprint, algoVersion, issueNumber, issueUrl, title, state, action, idempotencyKey }
) {
  if (!db || !fingerprint) return;
  const now = new Date().toISOString();
  if (action === 'created') {
    await db
      .prepare(
        'INSERT INTO fingerprints (fingerprint, algo_version, category, issue_number, issue_url, issue_title, issue_state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(fingerprint, algo_version) DO UPDATE SET updated_at = excluded.updated_at'
      )
      .bind(fingerprint, algoVersion, 'technical', issueNumber, issueUrl, title, state || 'open', now, now)
      .run();
  }
  await db
    .prepare(
      'INSERT INTO fingerprint_associations (fingerprint, algo_version, issue_number, action, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(fingerprint, algoVersion, issueNumber, action, idempotencyKey, now)
    .run();
}

export async function handleRequest(request, env, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const getTokenImpl = deps.getInstallationToken || getInstallationToken;
  const createIssueImpl = deps.createGitHubIssue || createGitHubIssue;
  const getStatusImpl = deps.getGitHubIssueStatus || getGitHubIssueStatus;
  const searchIssuesImpl = deps.searchGitHubIssues || searchGitHubIssues;
  const addCommentImpl = deps.addGitHubIssueComment || addGitHubIssueComment;

  if (!isHttpsAllowed(request, env)) {
    return jsonResponse({ ok: false, error: 'HTTPS is required.' }, 403);
  }

  const url = new URL(request.url);
  const owner = env.GITHUB_REPO_OWNER || 'JagaTheGhost';
  const repo = env.GITHUB_REPO_NAME || 'JBeam.editor';

  // GET /api/v1/reports/status/:issueNumber
  const statusMatch = url.pathname.match(/^\/api\/v1\/reports\/status\/(\d+)$/);
  if (request.method === 'GET' && statusMatch) {
    const issueNumber = Number(statusMatch[1]);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      return jsonResponse({ ok: false, error: 'Invalid issue number.' }, 400);
    }

    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY || !env.GITHUB_INSTALLATION_ID) {
      return jsonResponse({ ok: false, error: 'Feedback service is not configured.' }, 503);
    }

    const statusMaxReq = Number(env.STATUS_RATE_LIMIT_MAX || 60);
    const statusWindowSec = Number(env.STATUS_RATE_LIMIT_WINDOW_SEC || 900);
    const ipHash = await hashClientBucket(request.headers.get('cf-connecting-ip') || 'local');
    const statusRate = await checkRateLimit(env.DB, `status:${ipHash}`, statusMaxReq, statusWindowSec);
    if (!statusRate.allowed) {
      return jsonResponse(
        { ok: false, error: 'Too many status requests. Please wait before trying again.' },
        429,
        { 'Retry-After': String(statusRate.retryAfterSec) }
      );
    }

    try {
      const token = await getTokenImpl({
        appId: env.GITHUB_APP_ID,
        privateKeyPem: env.GITHUB_APP_PRIVATE_KEY,
        installationId: env.GITHUB_INSTALLATION_ID,
        fetchImpl
      });
      const status = await getStatusImpl({ token, owner, repo, issueNumber, fetchImpl });
      return jsonResponse({ ok: true, ...status }, 200);
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err?.status === 404 ? 'Issue not found.' : 'Unable to fetch issue status.' },
        err?.status || 502
      );
    }
  }

  // POST /api/v1/reports/preflight
  if (request.method === 'POST' && url.pathname === '/api/v1/reports/preflight') {
    const parsed = await parseJsonBody(request);
    if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status);

    const check = validatePreflightPayload(parsed.data);
    if (!check.valid) return jsonResponse({ ok: false, error: check.error }, 400);

    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY || !env.GITHUB_INSTALLATION_ID) {
      return jsonResponse({ ok: false, error: 'Feedback service is not configured.' }, 503);
    }

    const preflightMaxReq = Number(env.PREFLIGHT_RATE_LIMIT_MAX || 20);
    const preflightWindowSec = Number(env.PREFLIGHT_RATE_LIMIT_WINDOW_SEC || 900);
    const ipHash = await hashClientBucket(request.headers.get('cf-connecting-ip') || 'local');
    const preflightRate = await checkRateLimit(
      env.DB,
      `preflight:${ipHash}`,
      preflightMaxReq,
      preflightWindowSec
    );
    if (!preflightRate.allowed) {
      return jsonResponse(
        { ok: false, error: 'Too many duplicate-check requests. Please wait before trying again.' },
        429,
        { 'Retry-After': String(preflightRate.retryAfterSec) }
      );
    }

    try {
      const token = await getTokenImpl({
        appId: env.GITHUB_APP_ID,
        privateKeyPem: env.GITHUB_APP_PRIVATE_KEY,
        installationId: env.GITHUB_INSTALLATION_ID,
        fetchImpl
      });

      const detection = await detectDuplicateIssues({
        report: check.report,
        db: env.DB,
        token,
        owner,
        repo,
        searchIssuesImpl,
        getIssueStatusImpl: getStatusImpl,
        fetchImpl
      });

      return jsonResponse({ ok: true, ...detection }, 200);
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: 'Unable to check for duplicate issues right now.',
          ...(err?.code ? { code: err.code } : {})
        },
        502
      );
    }
  }

  // POST /api/v1/reports/submit
  if (request.method === 'POST' && url.pathname === '/api/v1/reports/submit') {
    const parsed = await parseJsonBody(request);
    if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status);

    const check = validateSubmitPayload(parsed.data);
    if (!check.valid) return jsonResponse({ ok: false, error: check.error }, 400);
    const report = check.report;

    const db = env.DB;
    if (db) {
      const existing = await db
        .prepare('SELECT status, issue_number, issue_url FROM idempotency_records WHERE idempotency_key = ?')
        .bind(report.idempotencyKey)
        .first();
      if (existing && existing.status === 'submitted' && existing.issue_number) {
        return jsonResponse(
          {
            ok: true,
            status: 'submitted',
            issueNumber: existing.issue_number,
            issueUrl: existing.issue_url,
            newlyCreated: false
          },
          200
        );
      }
      if (existing && existing.status === 'in_progress') {
        return jsonResponse(
          { ok: false, error: 'Submission is already in progress. Please retry shortly.' },
          409
        );
      }
    }

    const maxReq = Number(env.RATE_LIMIT_MAX || 10);
    const windowSec = Number(env.RATE_LIMIT_WINDOW_SEC || 900);
    const ipHash = await hashClientBucket(request.headers.get('cf-connecting-ip') || 'local');
    const rate = await checkRateLimit(env.DB, `submit:${ipHash}`, maxReq, windowSec);
    if (!rate.allowed) {
      return jsonResponse(
        { ok: false, error: 'Too many submissions. Please wait before trying again.' },
        429,
        { 'Retry-After': String(rate.retryAfterSec) }
      );
    }

    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY || !env.GITHUB_INSTALLATION_ID) {
      return jsonResponse({ ok: false, error: 'Feedback service is not configured.' }, 503);
    }

    if (db) {
      const now = new Date().toISOString();
      await db
        .prepare(
          'INSERT INTO idempotency_records (idempotency_key, status, action, target_issue_number, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(idempotency_key) DO UPDATE SET status = ?, action = ?, target_issue_number = ?, updated_at = ?'
        )
        .bind(
          report.idempotencyKey,
          'in_progress',
          report.submissionMode,
          report.targetIssueNumber,
          now,
          now,
          'in_progress',
          report.submissionMode,
          report.targetIssueNumber,
          now
        )
        .run();
    }

    const fp = await computeReportFingerprint(report);

    try {
      const token = await getTokenImpl({
        appId: env.GITHUB_APP_ID,
        privateKeyPem: env.GITHUB_APP_PRIVATE_KEY,
        installationId: env.GITHUB_INSTALLATION_ID,
        fetchImpl
      });

      // Mode 1: Attach comment to an existing validated issue
      if (report.submissionMode === 'attach_comment') {
        let targetIssue;
        try {
          targetIssue = await getStatusImpl({
            token,
            owner,
            repo,
            issueNumber: report.targetIssueNumber,
            fetchImpl
          });
        } catch (err) {
          if (db) {
            await db
              .prepare('UPDATE idempotency_records SET status = ?, updated_at = ? WHERE idempotency_key = ?')
              .bind('failed', new Date().toISOString(), report.idempotencyKey)
              .run();
          }
          return jsonResponse(
            { ok: false, error: 'Target GitHub issue could not be verified.' },
            err?.status === 404 ? 404 : 400
          );
        }

        const commentBody = formatGitHubCommentBody(report, {
          isRegression: report.isRegression || targetIssue.state === 'closed',
          fingerprint: fp.fingerprint
        });
        await addCommentImpl({
          token,
          owner,
          repo,
          issueNumber: targetIssue.issueNumber,
          body: commentBody,
          fetchImpl
        });

        try {
          if (db) {
            await db
              .prepare(
                'UPDATE idempotency_records SET status = ?, issue_number = ?, issue_url = ?, updated_at = ? WHERE idempotency_key = ?'
              )
              .bind(
                'submitted',
                targetIssue.issueNumber,
                targetIssue.issueUrl,
                new Date().toISOString(),
                report.idempotencyKey
              )
              .run();
            await recordFingerprintAssociation(db, {
              fingerprint: fp.fingerprint,
              algoVersion: fp.algoVersion,
              issueNumber: targetIssue.issueNumber,
              issueUrl: targetIssue.issueUrl,
              title: targetIssue.title,
              state: targetIssue.state,
              action: report.isRegression ? 'regression' : 'attached',
              idempotencyKey: report.idempotencyKey
            });
          }
        } catch {
          // Partial D1 failure after GitHub succeeded: still return success so client does not retry and duplicate comment
        }

        return jsonResponse(
          {
            ok: true,
            status: 'submitted',
            action: 'attached',
            issueNumber: targetIssue.issueNumber,
            issueUrl: targetIssue.issueUrl,
            newlyCreated: false
          },
          200
        );
      }

      // Mode 2: Atomic deduplication check for concurrent create_new submissions
      if (db && fp.fingerprint && !report.confirmNewIssue) {
        const existingFp = await db
          .prepare(
            'SELECT issue_number, issue_url, issue_title FROM fingerprints WHERE fingerprint = ? AND algo_version = ?'
          )
          .bind(fp.fingerprint, fp.algoVersion)
          .first();

        if (existingFp && existingFp.issue_number) {
          const commentBody = formatGitHubCommentBody(report, {
            isRegression: false,
            fingerprint: fp.fingerprint
          });
          await addCommentImpl({
            token,
            owner,
            repo,
            issueNumber: existingFp.issue_number,
            body: commentBody,
            fetchImpl
          });
          await db
            .prepare(
              'UPDATE idempotency_records SET status = ?, issue_number = ?, issue_url = ?, updated_at = ? WHERE idempotency_key = ?'
            )
            .bind(
              'submitted',
              existingFp.issue_number,
              existingFp.issue_url,
              new Date().toISOString(),
              report.idempotencyKey
            )
            .run();
          return jsonResponse(
            {
              ok: true,
              status: 'submitted',
              action: 'attached',
              issueNumber: existingFp.issue_number,
              issueUrl: existingFp.issue_url,
              newlyCreated: false
            },
            200
          );
        }
      }

      // Create new GitHub issue
      const issueBody = formatGitHubIssueBody(report, {
        fingerprint: fp.fingerprint,
        algoVersion: fp.algoVersion
      });
      const created = await createIssueImpl({
        token,
        owner,
        repo,
        title: report.title,
        body: issueBody,
        labels: report.labels,
        fetchImpl
      });

      try {
        if (db) {
          await db
            .prepare(
              'UPDATE idempotency_records SET status = ?, issue_number = ?, issue_url = ?, updated_at = ? WHERE idempotency_key = ?'
            )
            .bind(
              'submitted',
              created.issueNumber,
              created.issueUrl,
              new Date().toISOString(),
              report.idempotencyKey
            )
            .run();
          await recordFingerprintAssociation(db, {
            fingerprint: fp.fingerprint,
            algoVersion: fp.algoVersion,
            issueNumber: created.issueNumber,
            issueUrl: created.issueUrl,
            title: report.title,
            state: 'open',
            action: 'created',
            idempotencyKey: report.idempotencyKey
          });
        }
      } catch {
        // Partial D1 failure after GitHub issue creation: return created issue so client doesn't duplicate
      }

      return jsonResponse(
        {
          ok: true,
          status: 'submitted',
          action: 'created',
          issueNumber: created.issueNumber,
          issueUrl: created.issueUrl,
          newlyCreated: true
        },
        201
      );
    } catch (err) {
      if (db) {
        await db
          .prepare('UPDATE idempotency_records SET status = ?, updated_at = ? WHERE idempotency_key = ?')
          .bind('failed', new Date().toISOString(), report.idempotencyKey)
          .run();
      }

      const status = err?.status === 429 ? 429 : 502;
      return jsonResponse(
        {
          ok: false,
          ...(err?.code ? { code: err.code } : {}),
          error:
            status === 429
              ? 'GitHub rate limit reached. Your report is saved locally; please retry shortly.'
              : 'Unable to submit report to GitHub right now. Your report is saved locally.'
        },
        status
      );
    }
  }

  return jsonResponse({ ok: false, error: 'Not found.' }, 404);
}

export const RETENTION_DEFAULTS = {
  submittedIdempotencyDays: 30,
  failedIdempotencyDays: 7,
  staleInProgressMinutes: 60,
  fingerprintAssociationDays: 90
};

/**
 * Bounded D1 cleanup for expired rate-limit buckets, aged idempotency records,
 * and old fingerprint association audit rows. Never throws into request paths.
 */
export async function cleanupExpiredRecords(env, nowMs = Date.now()) {
  const db = env?.DB;
  if (!db) {
    return { ok: true, skipped: true, deletedRateLimits: 0, deletedIdempotency: 0, deletedAssociations: 0 };
  }

  try {
    const nowSec = Math.floor(nowMs / 1000);
    const windowSec = Number(env.RATE_LIMIT_WINDOW_SEC || 900);
    const rateCutoffSec = nowSec - windowSec;

    const submittedCutoffIso = new Date(
      nowMs - RETENTION_DEFAULTS.submittedIdempotencyDays * 86400 * 1000
    ).toISOString();
    const failedCutoffIso = new Date(
      nowMs - RETENTION_DEFAULTS.failedIdempotencyDays * 86400 * 1000
    ).toISOString();
    const staleInProgressCutoffIso = new Date(
      nowMs - RETENTION_DEFAULTS.staleInProgressMinutes * 60 * 1000
    ).toISOString();
    const assocCutoffIso = new Date(
      nowMs - RETENTION_DEFAULTS.fingerprintAssociationDays * 86400 * 1000
    ).toISOString();

    const rlRes = await db
      .prepare('DELETE FROM rate_limits WHERE window_start < ?')
      .bind(rateCutoffSec)
      .run();

    const idemRes = await db
      .prepare(
        `DELETE FROM idempotency_records
         WHERE (status = 'submitted' AND updated_at < ?)
            OR (status = 'failed' AND updated_at < ?)
            OR (status = 'in_progress' AND updated_at < ?)`
      )
      .bind(submittedCutoffIso, failedCutoffIso, staleInProgressCutoffIso)
      .run();

    const assocRes = await db
      .prepare(
        `DELETE FROM fingerprint_associations
         WHERE created_at < ?
           AND idempotency_key NOT IN (SELECT idempotency_key FROM idempotency_records)`
      )
      .bind(assocCutoffIso)
      .run();

    return {
      ok: true,
      deletedRateLimits: rlRes?.meta?.changes ?? 0,
      deletedIdempotency: idemRes?.meta?.changes ?? 0,
      deletedAssociations: assocRes?.meta?.changes ?? 0
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'D1 cleanup failed',
      deletedRateLimits: 0,
      deletedIdempotency: 0,
      deletedAssociations: 0
    };
  }
}

export default {
  fetch: (request, env) => handleRequest(request, env),
  scheduled: async (_event, env, ctx) => {
    const work = cleanupExpiredRecords(env);
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(work);
    } else {
      await work;
    }
  }
};
