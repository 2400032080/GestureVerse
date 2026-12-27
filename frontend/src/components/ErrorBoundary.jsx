import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('GestureVerse UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-fallback">
          <div className="glass-panel error-card">
            <h2>3D Playground Encountered an Error</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              WebGL or a scene component failed to render. Reload the page or check browser
              hardware acceleration settings.
            </p>
            <pre>{String(this.state.error?.message || this.state.error || 'Unknown error')}</pre>
            <button
              className="action-btn active"
              onClick={() => window.location.reload()}
            >
              Reload Playground
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
