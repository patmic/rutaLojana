import { Component, type ReactNode } from "react";
import { Button } from "./controls";

interface Props {
  /** Nombre visible de la sección, para el mensaje. */
  name: string;
  onError?: (error: unknown) => void;
  onRetry?: () => void;
  children: ReactNode;
}

/** Aísla la falla de una sección: el resto de la página sigue funcionando. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  private retry = () => {
    this.props.onRetry?.();
    this.setState({ failed: false });
  };

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="grid justify-items-start gap-3 rounded-card border border-line bg-surface p-4"
      >
        <p className="font-semibold">No pudimos mostrar {this.props.name}.</p>
        <p className="text-muted">El resto del sitio sigue disponible.</p>
        <Button safe variant="secondary" onClick={this.retry}>
          Reintentar
        </Button>
      </div>
    );
  }
}
