import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  Tabs,
  Button,
  Input,
  Checkbox,
  ValidationBanner,
  EmptyState,
  ConfirmDialog
} from '../../components/ui/index.js';
import { CustomSelect } from '../../components/CustomSelect.jsx';
import {
  WarningIcon,
  TrashIcon,
  ChevronRightIcon,
  ChevronDownIcon
} from '../../components/Icons.jsx';
import DiagnosticPreview from './DiagnosticPreview.jsx';
import DuplicateMatchPanel from './DuplicateMatchPanel.jsx';
import {
  REPORT_CATEGORIES,
  REPORT_STATUS_LABELS,
  categorySupportsTechnicalDetails,
  createEmptyDraft,
  validateFeedbackDraft,
  loadFeedbackDraft,
  saveFeedbackDraft,
  clearFeedbackDraft,
  getLocalReports,
  saveLocalReport,
  deleteLocalReport,
  clearLocalReports,
  checkDuplicateIssues,
  submitFeedbackReport,
  fetchDiagnosticSnapshot,
  fetchHardwareSpecs,
  fetchCrashIncidents,
  exportDiagnosticLogs
} from './feedbackService.js';
import './feedbackCenter.css';

export function FeedbackCenterModal({
  isOpen,
  onClose,
  feedbackApiUrl = '',
  defaultAttachDiagnostics = false,
  initialIncident = null,
  onOpenPrivacyPolicy = null
}) {
  const [activeTab, setActiveTab] = useState('report');
  const [step, setStep] = useState('compose'); // 'compose' | 'review' | 'checking' | 'duplicates' | 'preflight-error' | 'submitting' | 'saved' | 'error'
  const [draft, setDraft] = useState(() => createEmptyDraft('bug'));
  const [validationErrors, setValidationErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedReport, setLastSavedReport] = useState(null);
  const [failedReport, setFailedReport] = useState(null);
  const [draftRecovered, setDraftRecovered] = useState(false);

  // Duplicate detection state (Phase 5)
  const [candidates, setCandidates] = useState([]);
  const [selectedIssueNumber, setSelectedIssueNumber] = useState(null);
  const [isRegression, setIsRegression] = useState(false);
  const [preflightError, setPreflightError] = useState(null);

  // Diagnostics state
  const [diagContext, setDiagContext] = useState(null);
  const [diagEntries, setDiagEntries] = useState([]);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [excludedIndices, setExcludedIndices] = useState(() => new Set());
  const [includeContext, setIncludeContext] = useState(true);
  const [exportStatus, setExportStatus] = useState(null);

  // Crash/Hang incidents state (Phase 6)
  const [incidents, setIncidents] = useState([]);
  const [selectedIncidentIds, setSelectedIncidentIds] = useState(() => new Set());

  // History state
  const [reports, setReports] = useState([]);
  const [expandedReportId, setExpandedReportId] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [isMutatingHistory, setIsMutatingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(null);

  // Optional Hardware Specifications state (only fetched when user enables checkbox)
  const [hardwareSpecs, setHardwareSpecs] = useState(null);
  const [isLoadingHardware, setIsLoadingHardware] = useState(false);

  const refreshDiagnostics = useCallback(async () => {
    const [snapshot, incidentList] = await Promise.all([
      fetchDiagnosticSnapshot(150),
      fetchCrashIncidents()
    ]);
    setDiagContext(snapshot.context);
    setDiagEntries(snapshot.entries);
    setIncidents(incidentList);
    setExcludedIndices(new Set());
  }, []);

  const refreshHistory = useCallback(async () => {
    const list = await getLocalReports();
    setReports(list);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStep('compose');
    setSubmitError(null);
    setFailedReport(null);
    setCandidates([]);
    setSelectedIssueNumber(null);
    setIsRegression(false);
    setPreflightError(null);
    setValidationErrors({});
    setExportStatus(null);
    setConfirmAction(null);
    setHistoryError(null);
    setHardwareSpecs(null);
    setIsLoadingHardware(false);

    loadFeedbackDraft().then((loaded) => {
      if (initialIncident) {
        const cat = initialIncident.type === 'renderer-hang' ? 'hang' : 'crash';
        setDraft({
          ...createEmptyDraft(cat),
          title: initialIncident.summary ? initialIncident.summary.slice(0, 120) : ''
        });
        setSelectedIncidentIds(new Set([initialIncident.id]));
        setDraftRecovered(false);
      } else if (loaded && (loaded.title || loaded.description)) {
        setDraft({
          ...createEmptyDraft('bug'),
          ...loaded,
          includeHardwareSpecs: Boolean(loaded.includeHardwareSpecs)
        });
        setDraftRecovered(true);
        if (loaded.includeHardwareSpecs) {
          setIsLoadingHardware(true);
          fetchHardwareSpecs()
            .then((specs) => setHardwareSpecs(specs))
            .finally(() => setIsLoadingHardware(false));
        }
      } else {
        setDraft({
          ...createEmptyDraft('bug'),
          includeDiagnostics: Boolean(defaultAttachDiagnostics)
        });
        setDraftRecovered(false);
      }
    });

    refreshDiagnostics();
    refreshHistory();
  }, [isOpen, initialIncident, defaultAttachDiagnostics, refreshDiagnostics, refreshHistory]);

  const updateDraftField = (field, value) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value };
      saveFeedbackDraft(next);
      return next;
    });
    if (validationErrors[field]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleToggleExcludeEntry = (idx) => {
    setExcludedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleExportLogs = async () => {
    setExportStatus(null);
    const res = await exportDiagnosticLogs();
    if (res?.canceled && !res?.error) return;
    if (res?.error) {
      setExportStatus({ type: 'error', message: res.error });
    } else if (res?.filePath) {
      setExportStatus({
        type: 'success',
        message: `Exported ${res.count || 0} redacted diagnostic entries.`
      });
    }
  };

  const handleProceedToReview = () => {
    const check = validateFeedbackDraft(draft);
    if (!check.valid) {
      setValidationErrors(check.errors);
      return;
    }
    setValidationErrors({});
    setSubmitError(null);
    setStep('review');
  };

  const handleToggleHardwareSpecs = async (checked) => {
    updateDraftField('includeHardwareSpecs', checked);
    if (checked && !hardwareSpecs) {
      setIsLoadingHardware(true);
      try {
        const specs = await fetchHardwareSpecs();
        setHardwareSpecs(specs);
      } finally {
        setIsLoadingHardware(false);
      }
    }
  };

  const buildPayloadFromDraft = () => {
    const selectedEntries = diagEntries.filter((_, idx) => !excludedIndices.has(idx));
    const selectedIncidents = incidents
      .filter((inc) => selectedIncidentIds.has(inc.id))
      .map((inc) => ({
        ts: inc.timestamp,
        level: inc.severity || 'error',
        subsystem: 'crash-monitor',
        category: inc.type,
        message: inc.summary
      }));
    return {
      ...draft,
      diagnostics: draft.includeDiagnostics
        ? {
            context: includeContext ? diagContext : null,
            entries: [...selectedIncidents, ...selectedEntries].slice(0, 50)
          }
        : null,
      includeHardwareSpecs: Boolean(draft.includeHardwareSpecs),
      hardwareSpecs: draft.includeHardwareSpecs && hardwareSpecs ? hardwareSpecs : null
    };
  };

  const handleSaveLocally = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSubmitError(null);

    const res = await saveLocalReport(buildPayloadFromDraft());
    setIsSaving(false);

    if (!res?.ok) {
      setSubmitError(res?.error || 'Failed to save report locally.');
      return;
    }

    setLastSavedReport(res.report);
    setDraft(createEmptyDraft('bug'));
    setDraftRecovered(false);
    setStep('saved');
    refreshHistory();
  };

  const handleStartDuplicateCheck = async () => {
    if (isSaving) return;
    setPreflightError(null);
    setCandidates([]);
    setSelectedIssueNumber(null);
    setIsRegression(false);
    setStep('checking');

    const payload = buildPayloadFromDraft();
    const res = await checkDuplicateIssues(payload, { backendUrl: feedbackApiUrl });
    if (!res?.ok) {
      // Preserve local draft/report and let user retry or explicitly confirm new issue
      const saved = await saveLocalReport(payload);
      if (saved?.ok && saved.report) {
        setFailedReport(saved.report);
        refreshHistory();
      }
      setPreflightError(res?.error || 'Duplicate check could not be completed.');
      setStep('preflight-error');
      return;
    }

    if (res.candidates && res.candidates.length > 0) {
      setCandidates(res.candidates);
      setSelectedIssueNumber(res.candidates[0].issueNumber);
      setStep('duplicates');
      return;
    }

    await handleSubmitToGitHub({ ...payload, submissionMode: 'create_new', confirmNewIssue: true });
  };

  const handleSubmitToGitHub = async (existingReport = null) => {
    if (isSaving) return;
    setIsSaving(true);
    setSubmitError(null);
    setStep('submitting');

    const payload = existingReport || buildPayloadFromDraft();
    const res = await submitFeedbackReport(payload, { backendUrl: feedbackApiUrl });
    setIsSaving(false);

    if (!res?.ok) {
      setSubmitError(res?.error || 'Submission failed. Your report was saved locally.');
      if (res?.report) {
        setFailedReport(res.report);
      }
      setStep('error');
      refreshHistory();
      return;
    }

    setFailedReport(null);
    setLastSavedReport(
      res.report || {
        ...payload,
        status: 'submitted',
        issueNumber: res.issueNumber,
        issueUrl: res.issueUrl
      }
    );
    setDraft(createEmptyDraft('bug'));
    setDraftRecovered(false);
    setStep('saved');
    refreshHistory();
  };

  const handleOpenIssueUrl = (url) => {
    if (!url) return;
    if (window.jbeamAPI?.openExternalUrl) {
      window.jbeamAPI.openExternalUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDiscardDraft = () => {
    setConfirmAction({ type: 'clear-draft' });
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || isMutatingHistory) return;
    const action = confirmAction;

    if (action.type === 'clear-draft') {
      setConfirmAction(null);
      await clearFeedbackDraft();
      setDraft(createEmptyDraft('bug'));
      setDraftRecovered(false);
      setValidationErrors({});
      setStep('compose');
      return;
    }

    setIsMutatingHistory(true);
    setHistoryError(null);
    try {
      if (action.type === 'delete-report' && action.report?.id) {
        const res = await deleteLocalReport(action.report.id);
        if (!res?.ok) {
          setHistoryError(res?.error || 'Failed to delete the selected local report.');
        } else {
          if (expandedReportId === action.report.id) {
            setExpandedReportId(null);
          }
          await refreshHistory();
        }
      } else if (action.type === 'clear-all-reports') {
        const res = await clearLocalReports({ includePending: true });
        if (!res?.ok) {
          setHistoryError(res?.error || 'Failed to clear local reports.');
        } else {
          setExpandedReportId(null);
          await refreshHistory();
        }
      }
    } finally {
      setIsMutatingHistory(false);
      setConfirmAction(null);
    }
  };

  const showTechnicalFields = categorySupportsTechnicalDetails(draft.category);
  const selectedCategoryObj = REPORT_CATEGORIES.find((c) => c.value === draft.category);
  const includedLogCount = diagEntries.length - excludedIndices.size;

  const modalTabs = [
    { id: 'report', label: 'New Report' },
    { id: 'diagnostics', label: 'Diagnostics Preview', badge: diagEntries.length },
    { id: 'history', label: 'Local History', badge: reports.length }
  ];

  const renderFooter = () => {
    if (activeTab !== 'report') {
      return (
        <Button variant="primary" size="md" onClick={onClose}>
          Close
        </Button>
      );
    }

    if (step === 'compose') {
      return (
        <div className="fb-footer-row">
          <div className="fb-footer-left">
            {(draft.title || draft.description) && (
              <Button variant="ghost" size="md" onClick={handleDiscardDraft}>
                Clear Draft
              </Button>
            )}
          </div>
          <div className="fb-footer-right">
            <Button variant="secondary" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={handleProceedToReview}>
              Review Report
            </Button>
          </div>
        </div>
      );
    }

    if (step === 'review') {
      return (
        <div className="fb-footer-row">
          <Button variant="secondary" size="md" onClick={() => setStep('compose')}>
            Back to Edit
          </Button>
          <div className="fb-footer-right">
            <Button variant="secondary" size="md" disabled={isSaving} onClick={handleSaveLocally}>
              Save Locally Only
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isSaving}
              onClick={handleStartDuplicateCheck}
            >
              Check & Submit to GitHub
            </Button>
          </div>
        </div>
      );
    }

    if (step === 'checking') {
      return (
        <div className="fb-footer-row">
          <span className="fb-muted-text">Checking GitHub for existing matching issues...</span>
          <Button variant="secondary" size="md" disabled>
            Checking...
          </Button>
        </div>
      );
    }

    if (step === 'duplicates') {
      const selectedCand = candidates.find((c) => c.issueNumber === selectedIssueNumber);
      return (
        <div className="fb-footer-row">
          <Button variant="secondary" size="md" onClick={handleSaveLocally}>
            Cancel & Save Locally
          </Button>
          <div className="fb-footer-right">
            <Button
              variant="secondary"
              size="md"
              disabled={isSaving}
              onClick={() =>
                handleSubmitToGitHub({
                  ...buildPayloadFromDraft(),
                  submissionMode: 'create_new',
                  confirmNewIssue: true
                })
              }
            >
              Create New Issue Anyway
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isSaving || !selectedIssueNumber}
              onClick={() =>
                handleSubmitToGitHub({
                  ...buildPayloadFromDraft(),
                  submissionMode: 'attach_comment',
                  targetIssueNumber: selectedIssueNumber,
                  isRegression: Boolean(selectedCand?.isClosed && isRegression)
                })
              }
            >
              {selectedCand?.isClosed
                ? `Comment on Closed #${selectedIssueNumber}`
                : `Attach to #${selectedIssueNumber}`}
            </Button>
          </div>
        </div>
      );
    }

    if (step === 'preflight-error') {
      return (
        <div className="fb-footer-row">
          <Button variant="secondary" size="md" onClick={() => setStep('review')}>
            Back to Review
          </Button>
          <div className="fb-footer-right">
            <Button variant="secondary" size="md" onClick={handleStartDuplicateCheck}>
              Retry Duplicate Check
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isSaving}
              onClick={() =>
                handleSubmitToGitHub({
                  ...(failedReport || buildPayloadFromDraft()),
                  submissionMode: 'create_new',
                  confirmNewIssue: true
                })
              }
            >
              Create New Issue Anyway
            </Button>
          </div>
        </div>
      );
    }

    if (step === 'submitting') {
      return (
        <div className="fb-footer-row">
          <span className="fb-muted-text">Submitting report to JBeam.editor GitHub...</span>
          <Button variant="secondary" size="md" disabled>
            Submitting...
          </Button>
        </div>
      );
    }

    if (step === 'error') {
      return (
        <div className="fb-footer-row">
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              setStep('compose');
              setActiveTab('history');
            }}
          >
            View History
          </Button>
          <div className="fb-footer-right">
            <Button variant="secondary" size="md" onClick={() => setStep('review')}>
              Back to Review
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={isSaving}
              onClick={() => handleSubmitToGitHub(failedReport)}
            >
              Retry Submission
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="fb-footer-row">
        <Button
          variant="secondary"
          size="md"
          onClick={() => {
            setStep('compose');
            setActiveTab('history');
          }}
        >
          View Local History
        </Button>
        <Button variant="primary" size="md" onClick={onClose}>
          Done
        </Button>
      </div>
    );
  };

  const confirmDialogConfig = (() => {
    if (!confirmAction) return null;
    if (confirmAction.type === 'clear-draft') {
      return {
        title: 'Clear Local Draft?',
        message: 'Are you sure you want to clear your current report draft?',
        subtext:
          'Any unsaved title, description, and reproduction steps in this draft will be permanently removed.',
        confirmLabel: 'Clear Draft'
      };
    }
    if (confirmAction.type === 'delete-report') {
      const label = confirmAction.report?.title || confirmAction.report?.id || 'this report';
      return {
        title: 'Delete Local Report?',
        message: `Are you sure you want to delete "${label}" from your device?`,
        subtext:
          confirmAction.report?.status === 'submitted' && confirmAction.report?.issueNumber
            ? `This only removes the local copy on your device. GitHub issue #${confirmAction.report.issueNumber} will not be affected.`
            : 'This local report and its attached diagnostic snapshot will be permanently deleted from your device.',
        confirmLabel: 'Delete Report'
      };
    }
    if (confirmAction.type === 'clear-all-reports') {
      return {
        title: 'Clear All Local Reports?',
        message: `Are you sure you want to delete all ${reports.length} locally saved ${
          reports.length === 1 ? 'report' : 'reports'
        }?`,
        subtext:
          'All saved, pending, and failed local reports on this device will be permanently removed. Already submitted GitHub issues are not affected.',
        confirmLabel: 'Clear All Reports'
      };
    }
    return null;
  })();

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Feedback & Diagnostics Center"
        icon={<WarningIcon size={15} />}
        size="xl"
        className="fb-modal"
        footer={renderFooter()}
      >
        <div className="fb-shell">
          <div className="fb-tabs-wrap">
            <Tabs
              tabs={modalTabs}
              activeTab={activeTab}
              onChange={setActiveTab}
              ariaLabel="Feedback and Diagnostics sections"
            />
          </div>

          <div className="fb-tab-viewport">
            {activeTab === 'report' && step === 'compose' && (
              <div className="fb-form">
                <ValidationBanner severity="info">
                  Reports can be submitted to GitHub or saved locally on your device. Nothing is
                  uploaded until you confirm in the Review step.
                </ValidationBanner>

                {draftRecovered && (
                  <ValidationBanner severity="warning">
                    Unsent draft recovered from your previous session.
                  </ValidationBanner>
                )}

                <div className="fb-top-row">
                  <div className="fb-field">
                    <label htmlFor="fb-category" className="fb-label">
                      Report Category
                    </label>
                    <CustomSelect
                      id="fb-category"
                      value={draft.category}
                      onChange={(val) => updateDraftField('category', val)}
                      options={REPORT_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                      ariaLabel="Report Category"
                    />
                    {selectedCategoryObj && (
                      <span className="fb-hint">{selectedCategoryObj.description}</span>
                    )}
                  </div>

                  <div className="fb-field">
                    <label htmlFor="fb-title" className="fb-label">
                      Short Title <span className="fb-required">*</span>
                    </label>
                    <Input
                      id="fb-title"
                      value={draft.title}
                      onChange={(e) => updateDraftField('title', e.target.value)}
                      placeholder="Concise summary of the issue or suggestion"
                      invalid={Boolean(validationErrors.title)}
                      errorMessage={validationErrors.title}
                      maxLength={200}
                    />
                  </div>
                </div>

                <div className="fb-field">
                  <label htmlFor="fb-description" className="fb-label">
                    Detailed Description <span className="fb-required">*</span>
                  </label>
                  <textarea
                    id="fb-description"
                    className={`ui-textarea fb-textarea ${validationErrors.description ? 'is-invalid' : ''}`}
                    rows={3}
                    value={draft.description}
                    onChange={(e) => updateDraftField('description', e.target.value)}
                    placeholder="Describe what happened or what you would like to see improved..."
                    aria-invalid={Boolean(validationErrors.description) || undefined}
                    maxLength={8000}
                  />
                  {validationErrors.description && (
                    <div className="ui-field-error" role="alert">
                      {validationErrors.description}
                    </div>
                  )}
                </div>

                {showTechnicalFields && (
                  <>
                    <div className="fb-field">
                      <label htmlFor="fb-steps" className="fb-label">
                        Steps to Reproduce <span className="fb-optional">(optional)</span>
                      </label>
                      <textarea
                        id="fb-steps"
                        className="ui-textarea fb-textarea"
                        rows={3}
                        value={draft.stepsToReproduce}
                        onChange={(e) => updateDraftField('stepsToReproduce', e.target.value)}
                        placeholder="1. Open vehicle project...&#10;2. Select node..."
                        maxLength={4000}
                      />
                    </div>

                    <div className="fb-two-col">
                      <div className="fb-field">
                        <label htmlFor="fb-expected" className="fb-label">
                          Expected Behavior <span className="fb-optional">(optional)</span>
                        </label>
                        <textarea
                          id="fb-expected"
                          className="ui-textarea fb-textarea"
                          rows={2}
                          value={draft.expectedBehavior}
                          onChange={(e) => updateDraftField('expectedBehavior', e.target.value)}
                          placeholder="What you expected to happen"
                          maxLength={2000}
                        />
                      </div>
                      <div className="fb-field">
                        <label htmlFor="fb-actual" className="fb-label">
                          Actual Behavior <span className="fb-optional">(optional)</span>
                        </label>
                        <textarea
                          id="fb-actual"
                          className="ui-textarea fb-textarea"
                          rows={2}
                          value={draft.actualBehavior}
                          onChange={(e) => updateDraftField('actualBehavior', e.target.value)}
                          placeholder="What actually happened"
                          maxLength={2000}
                        />
                      </div>
                    </div>
                  </>
                )}

                {incidents.length > 0 &&
                  (draft.category === 'crash' || draft.category === 'hang') && (
                    <div className="fb-consent-box">
                      <span className="fb-label">Recent Captured Crash / Hang Events</span>
                      {incidents.slice(0, 4).map((inc) => (
                        <Checkbox
                          key={inc.id}
                          checked={selectedIncidentIds.has(inc.id)}
                          onChange={(checked) => {
                            setSelectedIncidentIds((prev) => {
                              const next = new Set(prev);
                              if (checked) next.add(inc.id);
                              else next.delete(inc.id);
                              return next;
                            });
                          }}
                          label={`${inc.type}: ${inc.summary} (${new Date(inc.timestamp).toLocaleString()})`}
                        />
                      ))}
                      <p className="fb-hint">
                        Only sanitized event metadata is attached when diagnostics are enabled. Raw
                        crash dumps are never uploaded.
                      </p>
                    </div>
                  )}

                <div className="fb-consent-box">
                  <Checkbox
                    id="fb-include-diag"
                    checked={draft.includeDiagnostics}
                    onChange={(checked) => updateDraftField('includeDiagnostics', checked)}
                    label={`Attach sanitized diagnostic logs & environment info (${includedLogCount} entries)`}
                  />
                  <div className="fb-consent-actions">
                    <Button variant="ghost" size="sm" onClick={() => setActiveTab('diagnostics')}>
                      Inspect & Filter Diagnostics
                    </Button>
                    {onOpenPrivacyPolicy && (
                      <Button variant="ghost" size="sm" onClick={onOpenPrivacyPolicy}>
                        Privacy Policy
                      </Button>
                    )}
                  </div>
                  <p className="fb-hint">
                    Optional. User paths, emails, and tokens are redacted. JBeam, DAE, and vehicle
                    project files are never included.
                  </p>
                </div>

                <div className="fb-consent-box">
                  <span className="fb-label">Hardware Specifications</span>
                  <Checkbox
                    id="fb-include-hw"
                    checked={Boolean(draft.includeHardwareSpecs)}
                    onChange={handleToggleHardwareSpecs}
                    label="Include Hardware Specifications"
                  />
                  {draft.includeHardwareSpecs && (
                    <div className="fb-hw-preview" aria-live="polite">
                      {isLoadingHardware ? (
                        <span className="fb-hint">Detecting hardware specifications...</span>
                      ) : (
                        <>
                          <div className="fb-hw-row">
                            <span className="fb-hw-key">CPU:</span>
                            <span className="fb-hw-val">{hardwareSpecs?.cpu || 'Unknown'}</span>
                          </div>
                          <div className="fb-hw-row">
                            <span className="fb-hw-key">GPU:</span>
                            <span className="fb-hw-val">{hardwareSpecs?.gpu || 'Unknown'}</span>
                          </div>
                          <div className="fb-hw-row">
                            <span className="fb-hw-key">RAM:</span>
                            <span className="fb-hw-val">{hardwareSpecs?.ram || 'Unknown'}</span>
                          </div>
                          <div className="fb-hw-row">
                            <span className="fb-hw-key">VRAM:</span>
                            <span className="fb-hw-val">{hardwareSpecs?.vram || 'Unknown'}</span>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  <p className="fb-hint">
                    Optional hardware information helps us investigate compatibility and performance
                    issues. You can review it before submitting.
                  </p>
                </div>
              </div>
            )}

            {activeTab === 'report' && step === 'review' && (
              <div className="fb-review">
                <ValidationBanner severity="info">
                  <strong>Final Review &amp; Preflight Disclosure:</strong> Clicking{' '}
                  <strong>Check &amp; Submit to GitHub</strong> first sends your report draft
                  {draft.includeDiagnostics ? ' and the selected redacted diagnostic info' : ''} to
                  the JBeam.editor feedback backend and GitHub issue search to check for duplicates
                  before creating or commenting on a public issue in{' '}
                  <code>JagaTheGhost/JBeam.editor</code>. Choose <strong>Save Locally Only</strong>{' '}
                  to store this report on your device without any network request.
                </ValidationBanner>

                {submitError && <ValidationBanner severity="error">{submitError}</ValidationBanner>}

                <div className="fb-section-card">
                  <div className="fb-review-row">
                    <span className="fb-review-key">Category</span>
                    <span className="fb-review-val">
                      {selectedCategoryObj?.label || draft.category}
                    </span>
                  </div>
                  <div className="fb-review-row">
                    <span className="fb-review-key">Title</span>
                    <span className="fb-review-val">{draft.title}</span>
                  </div>
                  <div className="fb-review-row">
                    <span className="fb-review-key">Description</span>
                    <pre className="fb-review-pre">{draft.description}</pre>
                  </div>
                  {showTechnicalFields && draft.stepsToReproduce && (
                    <div className="fb-review-row">
                      <span className="fb-review-key">Steps to Reproduce</span>
                      <pre className="fb-review-pre">{draft.stepsToReproduce}</pre>
                    </div>
                  )}
                  {showTechnicalFields && draft.expectedBehavior && (
                    <div className="fb-review-row">
                      <span className="fb-review-key">Expected Behavior</span>
                      <pre className="fb-review-pre">{draft.expectedBehavior}</pre>
                    </div>
                  )}
                  {showTechnicalFields && draft.actualBehavior && (
                    <div className="fb-review-row">
                      <span className="fb-review-key">Actual Behavior</span>
                      <pre className="fb-review-pre">{draft.actualBehavior}</pre>
                    </div>
                  )}
                  <div className="fb-review-row">
                    <span className="fb-review-key">Diagnostics Attached</span>
                    <span className="fb-review-val">
                      {draft.includeDiagnostics
                        ? `Yes (${includedLogCount} redacted log entries${includeContext ? ' + environment context' : ''})`
                        : 'No (report without diagnostics)'}
                    </span>
                  </div>
                  <div className="fb-review-row">
                    <span className="fb-review-key">Hardware Specifications</span>
                    <span className="fb-review-val">
                      {draft.includeHardwareSpecs && hardwareSpecs
                        ? `CPU: ${hardwareSpecs.cpu} | GPU: ${hardwareSpecs.gpu} | RAM: ${hardwareSpecs.ram} | VRAM: ${hardwareSpecs.vram}`
                        : 'No (not included)'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'report' && step === 'checking' && (
              <div className="fb-saved-state">
                <ValidationBanner severity="info">
                  Searching existing GitHub issues and fingerprints for potential duplicates...
                </ValidationBanner>
              </div>
            )}

            {activeTab === 'report' && step === 'duplicates' && (
              <DuplicateMatchPanel
                candidates={candidates}
                selectedIssueNumber={selectedIssueNumber}
                onSelectIssue={(num) => {
                  setSelectedIssueNumber(num);
                  setIsRegression(false);
                }}
                isRegression={isRegression}
                onToggleRegression={setIsRegression}
                onOpenIssueUrl={handleOpenIssueUrl}
              />
            )}

            {activeTab === 'report' && step === 'preflight-error' && (
              <div className="fb-saved-state">
                <ValidationBanner severity="warning">
                  <strong>Duplicate Check Unavailable:</strong> {preflightError} Your report has
                  been saved locally. You can retry duplicate detection or explicitly confirm
                  creating a new GitHub issue.
                </ValidationBanner>
              </div>
            )}

            {activeTab === 'report' && step === 'submitting' && (
              <div className="fb-saved-state">
                <ValidationBanner severity="info">
                  Submitting your report to GitHub. Please wait...
                </ValidationBanner>
              </div>
            )}

            {activeTab === 'report' && step === 'error' && (
              <div className="fb-saved-state">
                <ValidationBanner severity="error">
                  {submitError || 'Submission failed. Your report is safely preserved locally.'}
                </ValidationBanner>
                <p className="fb-hint">
                  Retrying reuses the same idempotency key so an interrupted or timed-out request
                  will not create a duplicate GitHub issue.
                </p>
                {failedReport && (
                  <div className="fb-section-card">
                    <div className="fb-review-row">
                      <span className="fb-review-key">Local Reference ID</span>
                      <span className="fb-review-val fb-mono">{failedReport.id}</span>
                    </div>
                    <div className="fb-review-row">
                      <span className="fb-review-key">Status</span>
                      <span className="fb-review-val">
                        {REPORT_STATUS_LABELS[failedReport.status] || failedReport.status}
                      </span>
                    </div>
                    <div className="fb-review-row">
                      <span className="fb-review-key">Title</span>
                      <span className="fb-review-val">{failedReport.title}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'report' && step === 'saved' && (
              <div className="fb-saved-state">
                <ValidationBanner severity="success">
                  {lastSavedReport?.status === 'submitted'
                    ? 'Report submitted to GitHub successfully.'
                    : 'Report saved locally on your device. No data was transmitted to GitHub.'}
                </ValidationBanner>
                {lastSavedReport && (
                  <div className="fb-section-card">
                    <div className="fb-review-row">
                      <span className="fb-review-key">Reference ID</span>
                      <span className="fb-review-val fb-mono">{lastSavedReport.id}</span>
                    </div>
                    <div className="fb-review-row">
                      <span className="fb-review-key">Status</span>
                      <span className="fb-review-val">
                        {REPORT_STATUS_LABELS[lastSavedReport.status] || lastSavedReport.status}
                      </span>
                    </div>
                    {lastSavedReport.issueNumber && lastSavedReport.issueUrl && (
                      <div className="fb-review-row">
                        <span className="fb-review-key">GitHub Issue</span>
                        <div className="fb-review-val">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenIssueUrl(lastSavedReport.issueUrl)}
                          >
                            #{lastSavedReport.issueNumber} — Open on GitHub
                          </Button>
                        </div>
                      </div>
                    )}
                    <div className="fb-review-row">
                      <span className="fb-review-key">Title</span>
                      <span className="fb-review-val">{lastSavedReport.title}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'diagnostics' && (
              <DiagnosticPreview
                context={diagContext}
                entries={diagEntries}
                severityFilter={severityFilter}
                onChangeSeverityFilter={setSeverityFilter}
                excludedIndices={excludedIndices}
                onToggleExcludeEntry={handleToggleExcludeEntry}
                onSetExcludedIndices={setExcludedIndices}
                includeContext={includeContext}
                onToggleIncludeContext={setIncludeContext}
                onExportLogs={handleExportLogs}
                exportStatus={exportStatus}
                onRefresh={refreshDiagnostics}
              />
            )}

            {activeTab === 'history' && (
              <div className="fb-history">
                {historyError && (
                  <ValidationBanner severity="error">{historyError}</ValidationBanner>
                )}
                {reports.length === 0 ? (
                  <EmptyState
                    title="No locally saved reports yet"
                    description="Reports you save from the New Report tab will appear here."
                  />
                ) : (
                  <>
                    <div className="fb-history-toolbar">
                      <div className="fb-history-summary">
                        <span className="fb-history-count">
                          {reports.length} saved {reports.length === 1 ? 'report' : 'reports'}
                        </span>
                        <span className="fb-history-subnote">Stored locally on this device</span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="fb-history-clear-btn"
                        disabled={isSaving || isMutatingHistory}
                        onClick={() => setConfirmAction({ type: 'clear-all-reports' })}
                      >
                        <TrashIcon size={13} />
                        <span>Clear All...</span>
                      </Button>
                    </div>
                    <div className="fb-history-list">
                      {reports.map((rep) => {
                        const isExpanded = expandedReportId === rep.id;
                        const catLabel =
                          REPORT_CATEGORIES.find((c) => c.value === rep.category)?.label ||
                          rep.category;
                        return (
                          <div
                            key={rep.id}
                            className={`fb-history-card ${isExpanded ? 'is-expanded' : ''}`}
                          >
                            <div className="fb-history-header-row">
                              <button
                                type="button"
                                className="fb-history-header"
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedReportId(isExpanded ? null : rep.id)}
                              >
                                <div className="fb-history-main">
                                  <span className="fb-history-chevron" aria-hidden="true">
                                    {isExpanded ? (
                                      <ChevronDownIcon size={13} />
                                    ) : (
                                      <ChevronRightIcon size={13} />
                                    )}
                                  </span>
                                  <span className="fb-history-cat">{catLabel}</span>
                                  <span className="fb-history-title">{rep.title}</span>
                                </div>
                                <div className="fb-history-meta">
                                  <span
                                    className={`fb-status-pill fb-status--${rep.status || 'saved-locally'}`}
                                  >
                                    {REPORT_STATUS_LABELS[rep.status] || 'Saved locally'}
                                  </span>
                                  {rep.issueNumber && (
                                    <span className="fb-history-issue">#{rep.issueNumber}</span>
                                  )}
                                  <span className="fb-history-date">
                                    {rep.createdAt ? new Date(rep.createdAt).toLocaleString() : ''}
                                  </span>
                                </div>
                              </button>
                              <button
                                type="button"
                                className="fb-history-delete-icon-btn"
                                title="Delete local report"
                                aria-label={`Delete report ${rep.title || rep.id}`}
                                disabled={isSaving || isMutatingHistory}
                                onClick={() =>
                                  setConfirmAction({ type: 'delete-report', report: rep })
                                }
                              >
                                <TrashIcon size={14} />
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="fb-history-body">
                                <p className="fb-history-desc">
                                  {rep.description || 'No description provided.'}
                                </p>
                                {rep.lastError && (
                                  <ValidationBanner severity="error">
                                    {rep.lastError}
                                  </ValidationBanner>
                                )}
                                <div className="fb-history-foot">
                                  <div className="fb-history-foot-meta">
                                    <span className="fb-history-meta-chip">ID: {rep.id}</span>
                                    <span className="fb-history-meta-chip">
                                      Diagnostics:{' '}
                                      {rep.includeDiagnostics
                                        ? `Included (${rep.diagnostics?.entries?.length || 0} logs)`
                                        : 'Excluded'}
                                    </span>
                                  </div>
                                  <div className="fb-history-actions">
                                    {rep.issueUrl && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleOpenIssueUrl(rep.issueUrl)}
                                      >
                                        View Issue #{rep.issueNumber}
                                      </Button>
                                    )}
                                    {rep.status !== 'submitted' && (
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        disabled={isSaving || isMutatingHistory}
                                        onClick={() => {
                                          setActiveTab('report');
                                          handleSubmitToGitHub(rep);
                                        }}
                                      >
                                        {rep.status === 'submission-failed'
                                          ? 'Retry Submission'
                                          : 'Submit to GitHub'}
                                      </Button>
                                    )}
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="fb-history-delete-btn"
                                      disabled={isSaving || isMutatingHistory}
                                      onClick={() =>
                                        setConfirmAction({ type: 'delete-report', report: rep })
                                      }
                                    >
                                      <TrashIcon size={13} />
                                      <span>Delete</span>
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={Boolean(confirmDialogConfig)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmAction}
        title={confirmDialogConfig?.title || ''}
        message={confirmDialogConfig?.message || ''}
        subtext={confirmDialogConfig?.subtext || null}
        confirmLabel={confirmDialogConfig?.confirmLabel || 'Confirm'}
        cancelLabel="Cancel"
        confirmVariant="destructive"
      />
    </>
  );
}

export default FeedbackCenterModal;
