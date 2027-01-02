import { Component, type ErrorInfo, type ReactNode } from "react";
import Link from "next/link";

type State = { hasError: boolean };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log error name/stack only (avoid serializing component props with user data).
    console.error("Homebase render error", {
      name: error.name,
      componentStack: info.componentStack?.slice(0, 500),
    });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="paper-atmosphere flex min-h-screen items-center justify-center px-6">
        <div className="panel max-w-md space-y-4 p-6 text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Something went wrong
          </h1>
          <p className="text-sm text-muted">
            Homebase ran into an unexpected display error. Your saved data is
            safe.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className="hb-primary"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
            <Link href="/app" className="hb-secondary">
              Go home
            </Link>
          </div>
        </div>
      </div>
    );
  }
}
