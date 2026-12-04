import { Component, type ReactElement, type ReactNode } from 'react';
import { A2UI_PROTOCOL_VERSION, type RendererToAgentMessage } from '@speakui/core';

export interface ComponentErrorBoundaryProps {
  readonly surfaceId: string;
  readonly componentId: string;
  readonly componentType: string;
  readonly onError?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly children: ReactNode;
}

interface ComponentErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
}

/**
 * Isolates rendering faults to a single A2UI component node so sibling nodes keep rendering.
 */
export class ComponentErrorBoundary extends Component<
  ComponentErrorBoundaryProps,
  ComponentErrorBoundaryState
> {
  public override state: ComponentErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ComponentErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Component failed to render',
    };
  }

  public override componentDidCatch(error: Error): void {
    this.props.onError?.({
      version: A2UI_PROTOCOL_VERSION,
      error: {
        code: 'COMPONENT_RENDER_ERROR',
        surfaceId: this.props.surfaceId,
        path: `/components/${this.props.componentId}`,
        message: `Component "${this.props.componentId}" (${this.props.componentType}) failed: ${error.message}`,
      },
    });
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          <p className="font-semibold">
            Component error: {this.props.componentType} ({this.props.componentId})
          </p>
          <p className="mt-1 text-xs opacity-90">{this.state.errorMessage}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface UnknownComponentFallbackProps {
  readonly componentId: string;
  readonly componentType: string;
}

/**
 * Accessible diagnostic fallback rendered when a component type is not in the trusted catalog.
 */
export function UnknownComponentFallback({
  componentId,
  componentType,
}: UnknownComponentFallbackProps): ReactElement {
  return (
    <div
      role="status"
      className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <p className="font-medium">
        Unsupported catalog component: <code>{componentType}</code>
      </p>
      <p className="mt-1 text-xs opacity-80">Component ID: {componentId}</p>
    </div>
  );
}
