// Catches errors thrown in any child component and shows a friendly overlay
// with a "Reload" button instead of a blank screen.
import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Uncaught child error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80">
          <div className="card max-w-md px-6 py-8 text-center">
            <p className="text-lg font-semibold text-ink">Something went wrong.</p>
            <p className="mt-1 text-sm text-muted">An unexpected error occurred while rendering this page.</p>
            <button className="btn-primary mt-4" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
