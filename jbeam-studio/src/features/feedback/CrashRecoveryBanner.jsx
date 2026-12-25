import React, { useEffect, useRef, useState } from 'react';
import { WarningIcon, CloseIcon } from '../../components/Icons.jsx';
import { Button, IconButton } from '../../components/ui/index.js';
import './feedbackCenter.css';

const AUTO_CLOSE_MS = 15000;

function getFriendlyNoticeCopy(incident) {
  if (!incident) return { title: '', body: '', tone: 'info' };

  if (incident.type === 'native-crash' || incident.type === 'renderer-crash') {
    return {
      title: 'Recovered from an unexpected close',
      body: 'JBeam.editor closed unexpectedly, but your workspace is back. Sending a quick report helps us fix it.',
      tone: 'warning'
    };
  }

  if (incident.type === 'renderer-hang') {
    return {
      title: 'Editor paused briefly',
      body: 'JBeam.editor stopped responding for a moment, but has recovered. Let us know if this keeps happening.',
      tone: 'info'
    };
  }

  return {
    title: 'Previous session didn’t close cleanly',
    body: 'JBeam.editor wasn’t closed normally last time. You can send a quick report if anything went wrong.',
    tone: 'warning'
  };
}

export function CrashRecoveryBanner({ incident, onOpenFeedback, onDismiss }) {
  const [isClosing, setIsClosing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const closeTimerRef = useRef(null);
  const remainingMsRef = useRef(AUTO_CLOSE_MS);
  const startedAtRef = useRef(null);

  const incidentId = incident?.id || null;

  useEffect(() => {
    setIsClosing(false);
    remainingMsRef.current = AUTO_CLOSE_MS;
    startedAtRef.current = null;
  }, [incidentId]);

  useEffect(() => {
    if (!incidentId || isClosing) return undefined;
    if (isPaused) {
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
        startedAtRef.current = null;
      }
      return undefined;
    }

    startedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      setIsClosing(true);
      closeTimerRef.current = setTimeout(() => {
        onDismiss?.(incidentId);
      }, 320);
    }, remainingMsRef.current);

    return () => {
      clearTimeout(timer);
    };
  }, [incidentId, isPaused, isClosing, onDismiss]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (!incident) return null;

  const { title, body, tone } = getFriendlyNoticeCopy(incident);

  const handleManualDismiss = () => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      onDismiss?.(incident.id);
    }, 320);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fb-recovery-toast fb-recovery-toast--${tone} ${isClosing ? 'is-closing' : ''} ${isPaused ? 'is-paused' : ''}`}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <span className="fb-recovery-toast-progress" aria-hidden="true">
        <span
          key={incidentId}
          className="fb-recovery-toast-progress-fill"
          style={{ animationDuration: `${AUTO_CLOSE_MS}ms` }}
        />
      </span>
      <div className="fb-recovery-toast-head">
        <div className="fb-recovery-toast-title-row">
          <WarningIcon size={14} className="fb-recovery-toast-icon" />
          <span className="fb-recovery-toast-title">{title}</span>
        </div>
        <IconButton
          size="sm"
          variant="ghost"
          ariaLabel="Dismiss notice"
          tooltip="Dismiss"
          icon={<CloseIcon size={12} />}
          onClick={handleManualDismiss}
        />
      </div>

      <p className="fb-recovery-toast-body">{body}</p>

      <div className="fb-recovery-toast-actions">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onOpenFeedback?.(incident);
            onDismiss?.(incident.id);
          }}
        >
          Send Report...
        </Button>
      </div>
    </div>
  );
}

export default CrashRecoveryBanner;
