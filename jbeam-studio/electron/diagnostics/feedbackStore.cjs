/**
 * JBeam.editor - Local Feedback & Report Store (Main Process)
 * Persists feedback drafts and locally saved reports under app.getPath('userData')/feedback.
 * No network calls or GitHub integration in Phase 3.
 */
const fs = require('fs');
const path = require('path');
const { redactSensitiveString, sanitizeValue } = require('./logger.cjs');
const { sanitizeHardwareSpecs } = require('./hardwareSpecs.cjs');

const MAX_REPORTS = 100;
const VALID_STATUSES = new Set(['saved-locally', 'submitting', 'submitted', 'submission-failed']);

class FeedbackStore {
  constructor(options = {}) {
    this.storeDir = options.storeDir || null;
  }

  init({ storeDir } = {}) {
    if (storeDir) this.storeDir = storeDir;
    if (this.storeDir) {
      try {
        fs.mkdirSync(this.storeDir, { recursive: true });
      } catch {
        // Ignore mkdir errors until write
      }
    }
  }

  _getDraftPath() {
    return this.storeDir ? path.join(this.storeDir, 'feedback-draft.json') : null;
  }

  _getReportsPath() {
    return this.storeDir ? path.join(this.storeDir, 'feedback-reports.json') : null;
  }

  loadDraft() {
    const draftPath = this._getDraftPath();
    if (!draftPath || !fs.existsSync(draftPath)) return null;
    try {
      const raw = fs.readFileSync(draftPath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  saveDraft(draft) {
    const draftPath = this._getDraftPath();
    if (!draftPath || !draft || typeof draft !== 'object') return false;
    try {
      fs.mkdirSync(this.storeDir, { recursive: true });
      const sanitized = sanitizeValue({
        category: typeof draft.category === 'string' ? draft.category : 'bug',
        title: typeof draft.title === 'string' ? draft.title.slice(0, 200) : '',
        description: typeof draft.description === 'string' ? draft.description.slice(0, 8000) : '',
        stepsToReproduce:
          typeof draft.stepsToReproduce === 'string' ? draft.stepsToReproduce.slice(0, 4000) : '',
        expectedBehavior:
          typeof draft.expectedBehavior === 'string' ? draft.expectedBehavior.slice(0, 2000) : '',
        actualBehavior:
          typeof draft.actualBehavior === 'string' ? draft.actualBehavior.slice(0, 2000) : '',
        includeDiagnostics: Boolean(draft.includeDiagnostics),
        includeHardwareSpecs: Boolean(draft.includeHardwareSpecs),
        updatedAt: new Date().toISOString()
      });
      fs.writeFileSync(draftPath, JSON.stringify(sanitized, null, 2), 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  clearDraft() {
    const draftPath = this._getDraftPath();
    if (!draftPath) return false;
    try {
      if (fs.existsSync(draftPath)) {
        fs.unlinkSync(draftPath);
      }
      return true;
    } catch {
      return false;
    }
  }

  getReports() {
    const reportsPath = this._getReportsPath();
    if (!reportsPath || !fs.existsSync(reportsPath)) return [];
    try {
      const raw = fs.readFileSync(reportsPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveReport(report) {
    const reportsPath = this._getReportsPath();
    if (!reportsPath || !report || typeof report !== 'object') {
      return { ok: false, error: 'Invalid report payload' };
    }

    try {
      fs.mkdirSync(this.storeDir, { recursive: true });
      const existing = this.getReports();
      const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const idempotencyKey =
        typeof report.idempotencyKey === 'string' &&
        /^[A-Za-z0-9_-]{8,128}$/.test(report.idempotencyKey)
          ? report.idempotencyKey
          : `jbeam_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const status = VALID_STATUSES.has(report.status) ? report.status : 'saved-locally';
      const entry = {
        id,
        idempotencyKey,
        createdAt: new Date().toISOString(),
        status,
        issueNumber: Number.isInteger(report.issueNumber) ? report.issueNumber : null,
        issueUrl: typeof report.issueUrl === 'string' ? report.issueUrl : null,
        lastError: typeof report.lastError === 'string' ? report.lastError : null,
        submittedAt: typeof report.submittedAt === 'string' ? report.submittedAt : null,
        category: redactSensitiveString(String(report.category || 'bug').slice(0, 64)),
        title: redactSensitiveString(String(report.title || '').slice(0, 200)),
        description: redactSensitiveString(String(report.description || '').slice(0, 8000)),
        stepsToReproduce: report.stepsToReproduce
          ? redactSensitiveString(String(report.stepsToReproduce).slice(0, 4000))
          : '',
        expectedBehavior: report.expectedBehavior
          ? redactSensitiveString(String(report.expectedBehavior).slice(0, 2000))
          : '',
        actualBehavior: report.actualBehavior
          ? redactSensitiveString(String(report.actualBehavior).slice(0, 2000))
          : '',
        includeDiagnostics: Boolean(report.includeDiagnostics),
        diagnostics:
          report.includeDiagnostics && report.diagnostics
            ? sanitizeValue(report.diagnostics)
            : null,
        includeHardwareSpecs: Boolean(report.includeHardwareSpecs),
        hardwareSpecs:
          report.includeHardwareSpecs && report.hardwareSpecs
            ? sanitizeHardwareSpecs(report.hardwareSpecs)
            : null
      };

      const updated = [entry, ...existing].slice(0, MAX_REPORTS);
      fs.writeFileSync(reportsPath, JSON.stringify(updated, null, 2), 'utf8');
      this.clearDraft();
      return { ok: true, report: entry };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to save report locally' };
    }
  }

  updateReportStatus(id, patch = {}) {
    const reportsPath = this._getReportsPath();
    if (!reportsPath || !id) return { ok: false, error: 'Invalid report id' };
    try {
      const existing = this.getReports();
      const idx = existing.findIndex((r) => r.id === id);
      if (idx === -1) return { ok: false, error: 'Report not found' };

      const current = existing[idx];
      const nextStatus = VALID_STATUSES.has(patch.status) ? patch.status : current.status;
      const updatedReport = {
        ...current,
        status: nextStatus,
        issueNumber: Number.isInteger(patch.issueNumber) ? patch.issueNumber : current.issueNumber,
        issueUrl: typeof patch.issueUrl === 'string' ? patch.issueUrl : current.issueUrl,
        lastError:
          patch.lastError === null
            ? null
            : typeof patch.lastError === 'string'
              ? redactSensitiveString(patch.lastError.slice(0, 500))
              : current.lastError,
        submittedAt:
          typeof patch.submittedAt === 'string' ? patch.submittedAt : current.submittedAt,
        updatedAt: new Date().toISOString()
      };

      existing[idx] = updatedReport;
      fs.writeFileSync(reportsPath, JSON.stringify(existing, null, 2), 'utf8');
      return { ok: true, report: updatedReport };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to update report status' };
    }
  }

  getStats() {
    const reports = this.getReports();
    const pendingCount = reports.filter((r) => r.status !== 'submitted').length;
    return {
      totalReports: reports.length,
      pendingReports: pendingCount,
      submittedReports: reports.length - pendingCount
    };
  }

  /**
   * Deletes a single locally stored report by ID.
   */
  deleteReport(id) {
    const targetId = typeof id === 'string' ? id.trim() : '';
    if (!targetId) {
      return { ok: false, deleted: false, error: 'Report ID is required' };
    }
    const reportsPath = this._getReportsPath();
    if (!reportsPath || !fs.existsSync(reportsPath)) {
      return { ok: true, deleted: false };
    }
    try {
      const existing = this.getReports();
      const retained = existing.filter((r) => r?.id !== targetId);
      if (retained.length === existing.length) {
        return { ok: true, deleted: false };
      }
      if (retained.length === 0) {
        fs.unlinkSync(reportsPath);
      } else {
        fs.writeFileSync(reportsPath, JSON.stringify(retained, null, 2), 'utf8');
      }
      return { ok: true, deleted: true };
    } catch (err) {
      return { ok: false, deleted: false, error: err?.message || 'Failed to delete report' };
    }
  }

  /**
   * Clears locally stored reports. By default, preserves pending/failed reports
   * so unsent user feedback is never silently lost.
   */
  clearReports({ includePending = false } = {}) {
    const reportsPath = this._getReportsPath();
    if (!reportsPath || !fs.existsSync(reportsPath)) {
      return { ok: true, deletedCount: 0, preservedPendingCount: 0 };
    }
    try {
      const existing = this.getReports();
      const retained = includePending ? [] : existing.filter((r) => r.status !== 'submitted');
      const deletedCount = existing.length - retained.length;
      if (retained.length === 0) {
        fs.unlinkSync(reportsPath);
      } else {
        fs.writeFileSync(reportsPath, JSON.stringify(retained, null, 2), 'utf8');
      }
      return {
        ok: true,
        deletedCount,
        preservedPendingCount: retained.length
      };
    } catch (err) {
      return { ok: false, deletedCount: 0, error: err?.message || 'Failed to clear reports' };
    }
  }
}

const sharedFeedbackStore = new FeedbackStore();

module.exports = {
  FeedbackStore,
  sharedFeedbackStore
};
