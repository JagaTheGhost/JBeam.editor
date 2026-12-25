-- JBeam.editor Feedback Backend D1 Schema (Phase 5: Duplicate Detection & Associations)

CREATE TABLE IF NOT EXISTS fingerprints (
  fingerprint TEXT NOT NULL,
  algo_version TEXT NOT NULL,
  category TEXT NOT NULL,
  issue_number INTEGER NOT NULL,
  issue_url TEXT NOT NULL,
  issue_title TEXT NOT NULL,
  issue_state TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (fingerprint, algo_version)
);

CREATE TABLE IF NOT EXISTS fingerprint_associations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT NOT NULL,
  algo_version TEXT NOT NULL,
  issue_number INTEGER NOT NULL,
  action TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

ALTER TABLE idempotency_records ADD COLUMN action TEXT;
ALTER TABLE idempotency_records ADD COLUMN target_issue_number INTEGER;
