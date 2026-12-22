import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { clearLocalSave } from '../services/persistence.ts';
import './errorBoundary.css';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly error: Error | null;
  readonly componentStack: string | null;
  readonly confirmResetLocal: boolean;
}

/**
 * Top-level React Error Boundary that renders a readable, mobile-friendly
 * diagnostic fallback instead of leaving a silent blank screen on runtime errors.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    componentStack: null,
    confirmResetLocal: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
      componentStack: null,
      confirmResetLocal: false,
    };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[DevOps Tycoon] Runtime UI error:', error, errorInfo);
    this.setState({
      hasError: true,
      error,
      componentStack: errorInfo.componentStack ?? null,
    });
  }

  private readonly handleRetry = (): void => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: null,
      confirmResetLocal: false,
    });
  };

  private readonly handleReload = (): void => {
    window.location.reload();
  };

  private readonly handleClearLocalSave = (): void => {
    if (!this.state.confirmResetLocal) {
      this.setState({ confirmResetLocal: true });
      return;
    }
    try {
      clearLocalSave();
    } catch {
      // Best-effort clear in restricted storage contexts
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.location?.reload === 'function'
    ) {
      window.location.reload();
    }
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message =
      this.state.error?.message || 'Error inesperado en tiempo de ejecución.';
    const stack = this.state.error?.stack ?? this.state.componentStack;

    return (
      <div role="alert" className="eb-backdrop">
        <section className="eb-card">
          <div className="eb-header">
            <span aria-hidden="true" className="eb-dot" />
            <h1 className="eb-title">Error en DevOps Tycoon</h1>
          </div>

          <p className="eb-desc">
            La interfaz ha detectado un fallo en tiempo de ejecución y se ha
            detenido de forma segura para evitar una pantalla en blanco.
          </p>

          <div className="eb-msg">
            <strong>{this.state.error?.name ?? 'Error'}:</strong> {message}
          </div>

          {stack ? <pre className="eb-stack">{stack}</pre> : null}

          <div className="eb-actions">
            <button
              type="button"
              onClick={this.handleRetry}
              className="eb-btn eb-btn-primary"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="eb-btn eb-btn-secondary"
            >
              Recargar app
            </button>
            <button
              type="button"
              onClick={this.handleClearLocalSave}
              className={`eb-btn eb-btn-danger ${
                this.state.confirmResetLocal ? 'eb-btn-danger-confirm' : ''
              }`}
            >
              {this.state.confirmResetLocal
                ? '¿Confirmar? Se borrará el progreso local'
                : 'Borrar guardado local y reiniciar'}
            </button>
          </div>
        </section>
      </div>
    );
  }
}
