# JBeam.editor Feedback & Diagnostics Backend

Serverless Cloudflare Worker + D1 backend for securely routing **JBeam.editor** user feedback and redacted diagnostics to `https://github.com/JagaTheGhost/JBeam.editor`.

## Architecture

- **Runtime:** Cloudflare Workers (`src/worker.mjs`) using Web Crypto (`RS256`) for GitHub App JWT signing and native `fetch` for GitHub REST API calls.
- **Storage:** Cloudflare D1 (`migrations/0001_initial.sql`) storing `idempotency_records` and hashed `rate_limits` buckets.
- **Client Integration:** JBeam.editor's Electron main process (`electron/ipc/diagnosticsHandlers.cjs`) sends HTTPS `POST` requests to `/api/v1/reports/submit`. No GitHub tokens or secrets ever exist in the Electron app.

## GitHub App Setup (Minimum Permissions)

1. Create a GitHub App under the `JagaTheGhost` account/organization.
2. Set **Repository permissions**:
   - **Issues:** `Read and write` (required to create issues and read issue status).
   - All other permissions: `No access`.
3. Generate and download the App's **Private Key (`.pem`)**.
4. Install the GitHub App on **`JagaTheGhost/JBeam.editor`** only, and note the **Installation ID** and **App ID**.

## Environment Variables & Secrets

Non-secret configuration in `wrangler.toml`:
- `ENVIRONMENT` (`"production"`)
- `REQUIRE_HTTPS` (`"true"`)
- `GITHUB_REPO_OWNER` (`"JagaTheGhost"`)
- `GITHUB_REPO_NAME` (`"JBeam.editor"`)
- `RATE_LIMIT_MAX` (`"10"`)
- `RATE_LIMIT_WINDOW_SEC` (`"900"`)

Secrets (configure via `wrangler secret put`, **never commit**):
- `GITHUB_APP_ID`: `<YOUR_GITHUB_APP_ID>`
- `GITHUB_APP_PRIVATE_KEY`: `<CONTENTS_OF_PRIVATE_KEY_PEM>`
- `GITHUB_INSTALLATION_ID`: `<YOUR_INSTALLATION_ID>`

## Local Development & Deployment

```bash
# Run syntax check and unit tests (Node >= 20, zero external dependencies)
npm run check
npm test

# Create D1 database and apply schemas
wrangler d1 create jbeam-feedback-db
# Update [[d1_databases]] in wrangler.toml with your database_id
wrangler d1 migrations apply jbeam-feedback-db --remote

# Configure secrets
wrangler secret put GITHUB_APP_ID
wrangler secret put GITHUB_APP_PRIVATE_KEY
wrangler secret put GITHUB_INSTALLATION_ID

# Deploy
wrangler deploy
```

## Production Deployment & Rollback Checklist

1. **GitHub App:** Verify `Issues: Read and write` permission only, installed on `JagaTheGhost/JBeam.editor`.
2. **D1 Migrations:** Verify both `migrations/0001_initial.sql` (`idempotency_records`, `rate_limits`) and `migrations/0002_fingerprints.sql` (`fingerprints`, `fingerprint_associations`, `idempotency_records` columns) are applied.
3. **Secrets:** Confirm `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, and `GITHUB_INSTALLATION_ID` are set via `wrangler secret put` (never in `wrangler.toml`).
4. **Client URL:** Verify `DEFAULT_FEEDBACK_BACKEND_URL` in `jbeam-studio/electron/ipc/diagnosticsHandlers.cjs` points to the deployed `https://` Worker URL.
5. **Controlled Verification:** Test `/api/v1/reports/preflight` and `/api/v1/reports/submit` against a controlled test repository or an explicitly approved test issue, then close/label the test issue.
6. **Rollback:** Run `wrangler rollback` to revert to the previous Worker deployment; D1 tables are additive and backward-compatible.

## API Endpoints

### `POST /api/v1/reports/preflight`
Computes server-side normalized error fingerprint (`v1`) and checks D1 + GitHub search for open/closed candidate issues (`high`, `medium`, `low` confidence).

### `POST /api/v1/reports/submit`
Request JSON:
```json
{
  "idempotencyKey": "jbeam_...",
  "category": "bug",
  "title": "Short summary",
  "description": "Detailed description...",
  "stepsToReproduce": "...",
  "expectedBehavior": "...",
  "actualBehavior": "...",
  "includeDiagnostics": false,
  "diagnostics": null,
  "appVersion": "0.5.0",
  "distributionChannel": "microsoft-store"
}
```
Response JSON (`201 Created` or `200 OK` on idempotent replay):
```json
{
  "ok": true,
  "status": "submitted",
  "issueNumber": 123,
  "issueUrl": "https://github.com/JagaTheGhost/JBeam.editor/issues/123",
  "newlyCreated": true
}
```

### `GET /api/v1/reports/status/:issueNumber`
Returns `{ ok: true, issueNumber, issueUrl, state, title, updatedAt }`.

## Privacy & Data Handling
- Raw client IP addresses are never stored; rate limiting hashes `cf-connecting-ip` with SHA-256 (truncated) in memory/D1 for the active rate-limit window only. (Cloudflare edge infrastructure necessarily processes transport metadata per its standard network handling.)
- Diagnostic payloads are ignored unless `includeDiagnostics === true`, and are re-sanitized server-side to redact user paths, emails, and tokens.
- `.jbeam`, `.dae`, `.zip`, and raw crash dumps are never accepted or uploaded.
- **Scheduled D1 Retention (`0 3 * * *` UTC):**
  - `rate_limits`: purged once `window_start` is older than `RATE_LIMIT_WINDOW_SEC` (900s default).
  - `idempotency_records`: `submitted` records retained for 30 days, `failed` records for 7 days, and abandoned `in_progress` locks for 60 minutes.
  - `fingerprint_associations`: audit rows older than 90 days (whose `idempotency_key` is no longer active) are purged; `fingerprints` summary mappings are kept for duplicate detection.
