import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Something went wrong.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App error boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          friendly = `${parsed.error} (${parsed.operationType} on ${parsed.path || 'database'})`;
        }
      } catch {
        // Keep raw message
      }
      return (
        <div className="mx-auto my-12 max-w-lg rounded-xl border border-[#c0392b]/40 bg-white p-6 text-center dark:border-[#ef7a6f]/40 dark:bg-[#142224]">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            Unable to complete this action
          </h2>
          <p className="mt-2 break-words text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {friendly}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5c5c]"
          >
            Reload app
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
