
import React from 'react';
import SprayFoamCalculator from './components/SprayFoamCalculator';
import { OfflineIndicator } from './components/PWAInstallPrompt';
import { CalculatorProvider } from './context/CalculatorContext';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  state: AppErrorBoundaryState;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App runtime error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#f4f0e9] text-[#141211] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white rounded-[16px] border border-[#dfd9d0] p-6 space-y-4">
            <h1 className="text-xl font-bold tracking-[-0.02em] text-[#141211]">
              Something went wrong
            </h1>
            <p className="text-base text-[#615a53]">
              Your unsaved estimate draft is safely stored on this device. Reload the workspace to
              continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base"
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function App() {
  return (
    <div className="min-h-[100dvh] bg-slate-50">
      <OfflineIndicator />
      <AppErrorBoundary>
        <CalculatorProvider>
          <SprayFoamCalculator />
        </CalculatorProvider>
      </AppErrorBoundary>
    </div>
  );
}

export default App;
