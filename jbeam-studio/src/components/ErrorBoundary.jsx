import React from 'react';
import { WarningIcon } from './Icons.jsx';
import { Button, EmptyState, ValidationBanner } from './ui/index.js';
import { logDiagnostic } from '../infrastructure/diagnosticsLogger.js';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[JBeam Studio ErrorBoundary]', error, info);
    logDiagnostic({
      level: 'error',
      subsystem: 'react',
      category: 'react-error-boundary',
      message: error?.message || String(error || 'React rendering error'),
      stack: error?.stack,
      context: {
        boundaryTitle: this.props.title || 'ErrorBoundary',
        componentStack: info?.componentStack ? info.componentStack.slice(0, 2000) : undefined
      }
    });
    this.setState({ info });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            width: '100%',
            background: 'var(--color-bg-canvas)'
          }}
        >
          <EmptyState
            icon={<WarningIcon size={28} />}
            title={this.props.title || 'An unexpected rendering error occurred'}
            description={
              <ValidationBanner severity="error">
                <code style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-sm)' }}>
                  {this.state.error?.message || String(this.state.error)}
                </code>
              </ValidationBanner>
            }
            action={
              <Button
                variant="primary"
                size="lg"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  if (this.props.onReset) this.props.onReset();
                  else window.location.reload();
                }}
              >
                Reload Component
              </Button>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
