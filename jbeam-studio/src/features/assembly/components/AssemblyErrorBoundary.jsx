import React from 'react';
import { WarningIcon } from '../../../components/Icons.jsx';
import { EmptyState } from '../../../components/ui/index.js';

export class AssemblyErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.warn('[AssemblyManager] Tree render warning:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <EmptyState
          icon={<WarningIcon size={22} />}
          title="Unable to display complete vehicle slot hierarchy"
          description="A part contains complex metadata. Try selecting another configuration."
        />
      );
    }
    return this.props.children;
  }
}
