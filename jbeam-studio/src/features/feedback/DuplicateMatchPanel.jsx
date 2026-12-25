import React from 'react';
import { Button, Checkbox, ValidationBanner } from '../../components/ui/index.js';

const CONFIDENCE_LABELS = {
  high: 'High Confidence Match',
  medium: 'Possible Match',
  low: 'Weak Similarity'
};

export function DuplicateMatchPanel({
  candidates = [],
  selectedIssueNumber = null,
  onSelectIssue,
  isRegression = false,
  onToggleRegression,
  onOpenIssueUrl
}) {
  const hasHigh = candidates.some((c) => c.confidence === 'high');
  const selectedCandidate = candidates.find((c) => c.issueNumber === selectedIssueNumber) || null;

  return (
    <div className="fb-dup-panel">
      <ValidationBanner severity={hasHigh ? 'warning' : 'info'}>
        {hasHigh
          ? 'A strong matching issue already exists on GitHub. Attaching your report as a comment is recommended to avoid duplicates.'
          : 'Potentially related issues were found on GitHub. Review them below before creating a new issue.'}
      </ValidationBanner>

      <div className="fb-dup-list" role="radiogroup" aria-label="Candidate GitHub issues">
        {candidates.map((cand) => {
          const isSelected = selectedIssueNumber === cand.issueNumber;
          return (
            <div
              key={cand.issueNumber}
              className={`fb-dup-card ${isSelected ? 'is-selected' : ''}`}
            >
              <div className="fb-dup-card-top">
                <label className="fb-dup-select-label">
                  <input
                    type="radio"
                    name="fb-dup-candidate"
                    checked={isSelected}
                    onChange={() => onSelectIssue?.(cand.issueNumber)}
                  />
                  <span className="fb-dup-num">#{cand.issueNumber}</span>
                  <span className="fb-dup-title">{cand.title}</span>
                </label>
                <div className="fb-dup-badges">
                  <span className={`fb-conf-badge fb-conf--${cand.confidence}`}>
                    {CONFIDENCE_LABELS[cand.confidence] || cand.confidence}
                  </span>
                  <span className={`fb-issue-state fb-issue-state--${cand.state || 'open'}`}>
                    {cand.isClosed ? 'Closed' : 'Open'}
                  </span>
                </div>
              </div>

              <div className="fb-dup-card-meta">
                <span className="fb-dup-reason">{cand.reason}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenIssueUrl?.(cand.issueUrl)}
                >
                  Open on GitHub
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedCandidate?.isClosed && (
        <div className="fb-regression-box">
          <ValidationBanner severity="warning">
            Issue #{selectedCandidate.issueNumber} is currently <strong>closed</strong>. Attaching
            a comment will not automatically reopen it.
          </ValidationBanner>
          <Checkbox
            id="fb-regression-check"
            checked={isRegression}
            onChange={onToggleRegression}
            label="This issue has returned (report as a regression in the comment)"
          />
        </div>
      )}
    </div>
  );
}

export default DuplicateMatchPanel;
