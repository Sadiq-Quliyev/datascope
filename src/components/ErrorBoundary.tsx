import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Gözlənilməz xəta baş verəndə ağ ekran əvəzinə xətanın mətnini göstərir. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DataScope AI xətası:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-lg p-6">
          <h1 className="text-lg font-semibold text-white">Səhifə açılarkən xəta baş verdi</h1>
          <p className="mt-2 text-sm text-slate-300">Aşağıdakı mətni kopyalayıb göndərsəniz, səbəbi tapmaq asan olar.</p>
          <pre className="scroll-thin mt-4 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-night p-3 text-xs text-rose-300">
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack}
          </pre>
          <button type="button" className="btn-primary mt-4" onClick={() => window.location.reload()}>
            Səhifəni yenilə
          </button>
        </div>
      </div>
    );
  }
}
