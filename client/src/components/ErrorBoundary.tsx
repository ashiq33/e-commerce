import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
  componentStack: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, componentStack: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App error boundary caught:', error, info);
    this.setState({ componentStack: info.componentStack ?? '' });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="container-x py-20 text-center">
          <h1 className="text-2xl font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-red-700">{this.state.error.message}</p>
          <pre className="mx-auto mt-4 max-w-2xl overflow-auto bg-white p-4 text-left text-xs text-charcoal/80">
            {this.state.error.stack}
            {this.state.componentStack}
          </pre>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null, componentStack: '' });
                window.location.href = '/';
              }}
              className="bg-charcoal px-5 py-2 text-sm text-ivory"
            >
              Go home
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="border border-charcoal px-5 py-2 text-sm"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
