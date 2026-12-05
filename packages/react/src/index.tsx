export { A2UISurface, type A2UISurfaceProps } from './A2UISurface.js';
export {
  AgentMarkdownStream,
  DEFAULT_MARKDOWN_ANIMATE_OPTIONS,
  resolveMarkdownAnimateOptions,
  type AgentMarkdownStreamProps,
} from './AgentMarkdownStream.js';
export { BASIC_CATALOG, type CatalogComponentProps, type CatalogRegistry } from './catalog.js';
export {
  ComponentErrorBoundary,
  UnknownComponentFallback,
  type ComponentErrorBoundaryProps,
  type UnknownComponentFallbackProps,
} from './ErrorBoundary.js';
export {
  extractBoundPath,
  useBoundValue,
  useCheckValidation,
  useSurfaceDataPath,
  useSurfaceState,
} from './hooks.js';

import type { ReactElement } from 'react';
import { A2UI_PROTOCOL_VERSION } from '@speakui/core';

export interface SurfacePlaceholderProps {
  readonly label?: string;
}

/**
 * Minimal placeholder retained for Phase 1 playground wiring until Phase 5 replaces it.
 */
export function SurfacePlaceholder({
  label = 'speakUI surface',
}: SurfacePlaceholderProps): ReactElement {
  return (
    <section aria-label={label}>
      <p>speakUI renderer initialized (A2UI v{A2UI_PROTOCOL_VERSION})</p>
    </section>
  );
}
