import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { clearLocalSave } from '../services/persistence.ts';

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
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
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
      <div
        role="alert"
        style={{
          position: 'relative',
          zIndex: 100,
          width: '100%',
          minHeight: '100dvh',
          maxHeight: '100dvh',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          padding:
            'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
          backgroundColor: '#0f172a',
          color: '#f8fafc',
          overflowY: 'auto',
          touchAction: 'pan-y',
          overscrollBehavior: 'contain',
          boxSizing: 'border-box',
        }}
      >
        <section
          style={{
            width: '100%',
            maxWidth: '520px',
            margin: 'auto 0',
            backgroundColor: '#1e293b',
            border: '2px solid #ef4444',
            borderRadius: '12px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              aria-hidden="true"
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '999px',
                backgroundColor: '#ef4444',
                flexShrink: 0,
              }}
            />
            <h1 style={{ margin: 0, fontSize: '18px', lineHeight: 1.3 }}>
              Error en DevOps Tycoon
            </h1>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '14px',
              lineHeight: 1.5,
              color: '#cbd5e1',
            }}
          >
            La interfaz ha detectado un fallo en tiempo de ejecución y se ha
            detenido de forma segura para evitar una pantalla en blanco.
          </p>

          <div
            style={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
              padding: '12px',
              fontFamily: 'var(--mono)',
              fontSize: '13px',
              color: '#fca5a5',
              wordBreak: 'break-word',
              userSelect: 'text',
              WebkitUserSelect: 'text',
            }}
          >
            <strong>{this.state.error?.name ?? 'Error'}:</strong> {message}
          </div>

          {stack ? (
            <pre
              style={{
                margin: 0,
                maxHeight: '180px',
                overflow: 'auto',
                backgroundColor: '#020617',
                border: '1px solid #334155',
                borderRadius: '8px',
                padding: '10px',
                fontFamily: 'var(--mono)',
                fontSize: '11px',
                lineHeight: 1.45,
                color: '#94a3b8',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                userSelect: 'text',
                WebkitUserSelect: 'text',
              }}
            >
              {stack}
            </pre>
          ) : null}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleRetry}
              style={{
                flex: '1 1 140px',
                minHeight: '44px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #38bdf8',
                backgroundColor: '#0284c7',
                color: '#f8fafc',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                flex: '1 1 140px',
                minHeight: '44px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #475569',
                backgroundColor: '#334155',
                color: '#f8fafc',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Recargar app
            </button>
            <button
              type="button"
              onClick={this.handleClearLocalSave}
              style={{
                flex: '1 1 100%',
                minHeight: '44px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #ef4444',
                backgroundColor: this.state.confirmResetLocal
                  ? '#b91c1c'
                  : 'rgba(127, 29, 29, 0.5)',
                color: '#fecaca',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {this.state.confirmResetLocal
                ? '¿Confirmar borrado de guardado local? (Toca otra vez)'
                : 'Borrar guardado local y reiniciar'}
            </button>
          </div>
        </section>
      </div>
    );
  }
}
