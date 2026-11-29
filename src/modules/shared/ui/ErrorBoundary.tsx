import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';

interface State {
  error: Error | null;
}

/** Catches render errors so users get a recovery option instead of a blank screen. Saved projects are unaffected. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AvatarForge crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="af-screen" role="alert">
        <h1>Something went wrong</h1>
        <p className="muted">Your saved projects are safe on this device. Reload to continue.</p>
        <p className="muted small">{this.state.error.message}</p>
        <div className="stack">
          <Button block onClick={() => window.location.reload()}>
            Reload AvatarForge
          </Button>
          <Button
            block
            variant="secondary"
            onClick={() => {
              window.location.hash = '#/';
              this.setState({ error: null });
            }}
          >
            Go to Home
          </Button>
        </div>
      </div>
    );
  }
}
