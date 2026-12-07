import { memo, useMemo, type ReactElement, type ReactNode } from 'react';
import {
  DEFAULT_MAX_DEPTH,
  isPlainRecord,
  normalizeJsonPointer,
  type ComponentNode,
  type RendererToAgentMessage,
  type SurfaceStore,
} from '@speakui/core';
import { BASIC_CATALOG, type CatalogRegistry } from './catalog.js';
import { ComponentErrorBoundary, UnknownComponentFallback } from './ErrorBoundary.js';
import { useSurfaceDataPath, useSurfaceState } from './hooks.js';

export interface A2UISurfaceProps {
  readonly surfaceId: string;
  readonly store: SurfaceStore;
  readonly rootId?: string;
  readonly catalog?: CatalogRegistry;
  readonly maxDepth?: number;
  readonly onAction?: (envelope: RendererToAgentMessage) => void;
  readonly onError?: (envelope: RendererToAgentMessage) => void;
  readonly onDataChange?: (surfaceId: string, path: string, value: unknown) => void;
  readonly className?: string;
}

interface NodeRendererProps {
  readonly surfaceId: string;
  readonly store: SurfaceStore;
  readonly components: ReadonlyMap<string, ComponentNode>;
  readonly componentId: string;
  readonly catalog: CatalogRegistry;
  readonly depth: number;
  readonly maxDepth: number;
  readonly index?: number | undefined;
  readonly scopePath?: string | undefined;
  readonly onAction?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly onError?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly onDataChange?: ((surfaceId: string, path: string, value: unknown) => void) | undefined;
}

interface TemplateListProps {
  readonly surfaceId: string;
  readonly store: SurfaceStore;
  readonly components: ReadonlyMap<string, ComponentNode>;
  readonly templateId: string;
  readonly dataPath: string;
  readonly wrapListItem: boolean;
  readonly catalog: CatalogRegistry;
  readonly depth: number;
  readonly maxDepth: number;
  readonly onAction?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly onError?: ((envelope: RendererToAgentMessage) => void) | undefined;
  readonly onDataChange?: ((surfaceId: string, path: string, value: unknown) => void) | undefined;
}

function TemplateChildren({
  surfaceId,
  store,
  components,
  templateId,
  dataPath,
  wrapListItem,
  catalog,
  depth,
  maxDepth,
  onAction,
  onError,
  onDataChange,
}: TemplateListProps): ReactElement {
  const items = useSurfaceDataPath(store, surfaceId, dataPath);
  const count = Array.isArray(items) ? items.length : 0;
  const normalizedBase = normalizeJsonPointer(dataPath);

  const rendered: ReactNode[] = [];
  for (let i = 0; i < count; i += 1) {
    const item = Array.isArray(items) ? items[i] : undefined;
    const itemKey =
      isPlainRecord(item) && typeof item['id'] === 'string'
        ? `${templateId}:${item['id']}`
        : `${templateId}:${i}`;
    const itemScopePath = normalizedBase === '/' ? `/${i}` : `${normalizedBase}/${i}`;
    const childEl = (
      <SurfaceNodeRenderer
        key={itemKey}
        surfaceId={surfaceId}
        store={store}
        components={components}
        componentId={templateId}
        catalog={catalog}
        depth={depth}
        maxDepth={maxDepth}
        index={i}
        scopePath={itemScopePath}
        onAction={onAction}
        onError={onError}
        onDataChange={onDataChange}
      />
    );
    rendered.push(
      wrapListItem ? (
        <li key={`li:${itemKey}`} className="min-w-0">
          {childEl}
        </li>
      ) : (
        childEl
      ),
    );
  }

  return <>{rendered}</>;
}

const SurfaceNodeRenderer = memo(function SurfaceNodeRenderer({
  surfaceId,
  store,
  components,
  componentId,
  catalog,
  depth,
  maxDepth,
  index,
  scopePath,
  onAction,
  onError,
  onDataChange,
}: NodeRendererProps): ReactElement | null {
  if (depth > maxDepth) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
      >
        Maximum component nesting depth ({maxDepth}) exceeded at &ldquo;{componentId}&rdquo;.
      </div>
    );
  }

  const node = components.get(componentId);
  if (!node) {
    return <UnknownComponentFallback componentId={componentId} componentType="missing" />;
  }

  const CatalogComponent = catalog[node.component];
  if (!CatalogComponent) {
    return <UnknownComponentFallback componentId={node.id} componentType={node.component} />;
  }

  const wrapListItem = node.component === 'List';

  const renderChildren = (): ReactNode => {
    if (Array.isArray(node.children)) {
      return node.children.map((childId, childIdx) => {
        const childEl = (
          <SurfaceNodeRenderer
            key={`${childId}:${childIdx}`}
            surfaceId={surfaceId}
            store={store}
            components={components}
            componentId={childId}
            catalog={catalog}
            depth={depth + 1}
            maxDepth={maxDepth}
            index={index}
            scopePath={scopePath}
            onAction={onAction}
            onError={onError}
            onDataChange={onDataChange}
          />
        );
        return wrapListItem ? (
          <li key={`li:${childId}:${childIdx}`} className="min-w-0">
            {childEl}
          </li>
        ) : (
          childEl
        );
      });
    }

    if (
      isPlainRecord(node.children) &&
      typeof node.children['componentId'] === 'string' &&
      typeof node.children['path'] === 'string'
    ) {
      return (
        <TemplateChildren
          surfaceId={surfaceId}
          store={store}
          components={components}
          templateId={node.children['componentId']}
          dataPath={node.children['path']}
          wrapListItem={wrapListItem}
          catalog={catalog}
          depth={depth + 1}
          maxDepth={maxDepth}
          onAction={onAction}
          onError={onError}
          onDataChange={onDataChange}
        />
      );
    }

    if (typeof node.child === 'string') {
      return (
        <SurfaceNodeRenderer
          surfaceId={surfaceId}
          store={store}
          components={components}
          componentId={node.child}
          catalog={catalog}
          depth={depth + 1}
          maxDepth={maxDepth}
          index={index}
          scopePath={scopePath}
          onAction={onAction}
          onError={onError}
          onDataChange={onDataChange}
        />
      );
    }

    return null;
  };

  return (
    <ComponentErrorBoundary
      surfaceId={surfaceId}
      componentId={node.id}
      componentType={node.component}
      onError={onError}
    >
      <CatalogComponent
        node={node}
        surfaceId={surfaceId}
        store={store}
        index={index}
        scopePath={scopePath}
        renderChildren={renderChildren}
        onAction={onAction}
        onError={onError}
        onDataChange={onDataChange}
      />
    </ComponentErrorBoundary>
  );
});

/**
 * Accessible A2UI v1.0 surface renderer subscribed to `@speakui/core` with granular path updates
 * and per-node React ErrorBoundary fault isolation.
 */
export function A2UISurface({
  surfaceId,
  store,
  rootId = 'root',
  catalog,
  maxDepth = DEFAULT_MAX_DEPTH,
  onAction,
  onError,
  onDataChange,
  className,
}: A2UISurfaceProps): ReactElement {
  const surface = useSurfaceState(store, surfaceId);
  const mergedCatalog = useMemo<CatalogRegistry>(
    () => (catalog ? { ...BASIC_CATALOG, ...catalog } : BASIC_CATALOG),
    [catalog],
  );

  if (!surface) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400"
      >
        Surface &ldquo;{surfaceId}&rdquo; has not been initialized yet.
      </div>
    );
  }

  return (
    <section
      aria-label={`A2UI surface ${surfaceId}`}
      className={className ?? 'flex flex-col gap-4'}
      data-a2ui-surface={surfaceId}
    >
      <div role="status" aria-live="polite" className="sr-only">
        Surface {surfaceId} active with {surface.components.size} components and{' '}
        {surface.errors.length} validation errors.
      </div>
      {surface.components.has(rootId) ? (
        <SurfaceNodeRenderer
          surfaceId={surfaceId}
          store={store}
          components={surface.components}
          componentId={rootId}
          catalog={mergedCatalog}
          depth={0}
          maxDepth={maxDepth}
          onAction={onAction}
          onError={onError}
          onDataChange={onDataChange}
        />
      ) : (
        <div
          role="status"
          className="rounded-lg border border-slate-200 p-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400"
        >
          Surface &ldquo;{surfaceId}&rdquo; is awaiting root component &ldquo;{rootId}&rdquo;.
        </div>
      )}
    </section>
  );
}
