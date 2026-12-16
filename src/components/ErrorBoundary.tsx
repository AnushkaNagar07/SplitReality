import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected rendering error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="pastel-glass-strong rounded-3xl p-8 max-w-lg w-full text-center space-y-4">
            <h1 className="text-3xl font-semibold">This timeline momentarily fractured</h1>
            <p className="text-sm text-[var(--plum-700)]">{this.state.message}</p>
            <button
              type="button"
              className="btn-plum"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
            >
              Return to SplitReality
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
