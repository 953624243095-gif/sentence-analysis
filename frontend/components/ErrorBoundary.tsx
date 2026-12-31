import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Kept silent in production UI; user sees clean recovery screen.
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF8F3] dark:bg-[#09090C] text-[#171512] dark:text-[#F5F1E6]">
          <div className="max-w-md w-full bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-8 text-center space-y-4 gold-surface shadow-2xl">
            <div className="text-3xl" aria-hidden="true">✨</div>
            <h1 className="text-xl font-display font-bold">
              Something went sideways
            </h1>
            <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl gold-btn"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
