import React from 'react';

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
        <div className="assembly-empty">
          <p>Unable to display complete vehicle slot hierarchy.</p>
          <p className="subtext">
            A part contains complex metadata. Try selecting another configuration.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Recursive tree node rendering a slot and its assigned child part.
 */
