import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  evaluateChecks,
  isPlainRecord,
  isValidBindingPath,
  resolveDynamicValue,
  resolveScopedPath,
  type CheckEvaluationResult,
  type CheckRule,
  type SurfaceState,
  type SurfaceStore,
} from '@speakui/core';

const TEMPLATE_POINTER_RE = /\$\{([^}]+)\}/g;

function collectReferencedPaths(value: unknown, out: Set<string>, scopePath?: string): void {
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      for (const item of current) {
        stack.push(item);
      }
      continue;
    }
    if (!isPlainRecord(current)) {
      continue;
    }
    const pathVal = current['@path'];
    if (typeof pathVal === 'string' && isValidBindingPath(pathVal)) {
      out.add(resolveScopedPath(scopePath, pathVal));
    }
    if (current['@call'] === 'formatString' && isPlainRecord(current['args'])) {
      const tpl = current['args']['value'] ?? current['args']['template'];
      if (typeof tpl === 'string') {
        TEMPLATE_POINTER_RE.lastIndex = 0;
        let match = TEMPLATE_POINTER_RE.exec(tpl);
        while (match !== null) {
          const expr = match[1]?.trim() ?? '';
          if (!expr.startsWith('@index') && isValidBindingPath(expr)) {
            out.add(resolveScopedPath(scopePath, expr));
          }
          match = TEMPLATE_POINTER_RE.exec(tpl);
        }
      }
    }
    for (const key of Object.keys(current)) {
      stack.push(current[key]);
    }
  }
}

function subscribeToPaths(
  store: SurfaceStore,
  surfaceId: string,
  paths: readonly string[],
  listener: () => void,
): () => void {
  if (paths.length === 0) {
    return () => {};
  }
  const unsubs = paths.map((p) => store.subscribePath(surfaceId, p, listener));
  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

function arraysEqualByObjectIs(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (!Object.is(a[i], b[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Subscribes to surface-level metadata and component map changes (not unrelated data model paths).
 */
export function useSurfaceState(store: SurfaceStore, surfaceId: string): SurfaceState | undefined {
  const cacheRef = useRef<{
    components: SurfaceState['components'] | undefined;
    errors: SurfaceState['errors'] | undefined;
    catalogId: string | undefined;
    surface: SurfaceState | undefined;
  }>({
    components: undefined,
    errors: undefined,
    catalogId: undefined,
    surface: undefined,
  });

  const subscribe = useCallback(
    (listener: () => void) => store.subscribeSurface(surfaceId, listener),
    [store, surfaceId],
  );

  const getSnapshot = useCallback(() => {
    const next = store.getSurface(surfaceId);
    if (!next) {
      cacheRef.current = {
        components: undefined,
        errors: undefined,
        catalogId: undefined,
        surface: undefined,
      };
      return undefined;
    }
    if (
      cacheRef.current.surface !== undefined &&
      cacheRef.current.components === next.components &&
      cacheRef.current.errors === next.errors &&
      cacheRef.current.catalogId === next.catalogId
    ) {
      return cacheRef.current.surface;
    }
    cacheRef.current = {
      components: next.components,
      errors: next.errors,
      catalogId: next.catalogId,
      surface: next,
    };
    return next;
  }, [store, surfaceId]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Subscribes directly to a single JSON Pointer path on a surface for two-way bound controls.
 */
export function useSurfaceDataPath(
  store: SurfaceStore,
  surfaceId: string,
  path: string | undefined,
): unknown {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (path === undefined) {
        return () => {};
      }
      return store.subscribePath(surfaceId, path, listener);
    },
    [store, surfaceId, path],
  );

  const getSnapshot = useCallback(() => {
    if (path === undefined) {
      return undefined;
    }
    return store.getDataAtPath(surfaceId, path);
  }, [store, surfaceId, path]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Resolves a literal, `@path` (absolute or template-scoped), or `@call` value
 * and re-renders only when its bound paths change.
 */
export function useBoundValue(
  store: SurfaceStore,
  surfaceId: string,
  rawValue: unknown,
  index?: number,
  scopePath?: string,
): unknown {
  const paths = useMemo(() => {
    const set = new Set<string>();
    collectReferencedPaths(rawValue, set, scopePath);
    return Array.from(set);
  }, [rawValue, scopePath]);

  const cacheRef = useRef<{
    rawValue: unknown;
    index: number | undefined;
    scopePath: string | undefined;
    deps: readonly unknown[];
    result: unknown;
  } | null>(null);

  const subscribe = useCallback(
    (listener: () => void) => subscribeToPaths(store, surfaceId, paths, listener),
    [store, surfaceId, paths],
  );

  const getSnapshot = useCallback(() => {
    const deps = paths.map((p) => store.getDataAtPath(surfaceId, p));
    const prev = cacheRef.current;
    if (
      prev !== null &&
      Object.is(prev.rawValue, rawValue) &&
      prev.index === index &&
      prev.scopePath === scopePath &&
      arraysEqualByObjectIs(prev.deps, deps)
    ) {
      return prev.result;
    }
    const surface = store.getSurface(surfaceId);
    const ctx = {
      dataModel: surface?.dataModel ?? {},
      ...(index !== undefined ? { index } : {}),
      ...(scopePath !== undefined ? { scopePath } : {}),
    };
    const result = resolveDynamicValue(rawValue, ctx);
    cacheRef.current = { rawValue, index, scopePath, deps, result };
    return result;
  }, [store, surfaceId, paths, rawValue, index, scopePath]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

const VALID_CHECKS: CheckEvaluationResult = { valid: true, messages: [] };

/**
 * Evaluates `@checks` rules reactively whenever their referenced data paths change.
 */
export function useCheckValidation(
  store: SurfaceStore,
  surfaceId: string,
  checks: readonly CheckRule[] | undefined,
  index?: number,
  scopePath?: string,
): CheckEvaluationResult {
  const paths = useMemo(() => {
    const set = new Set<string>();
    if (checks) {
      collectReferencedPaths(checks, set, scopePath);
    }
    return Array.from(set);
  }, [checks, scopePath]);

  const cacheRef = useRef<{
    checks: readonly CheckRule[] | undefined;
    index: number | undefined;
    scopePath: string | undefined;
    deps: readonly unknown[];
    result: CheckEvaluationResult;
  } | null>(null);

  const subscribe = useCallback(
    (listener: () => void) => subscribeToPaths(store, surfaceId, paths, listener),
    [store, surfaceId, paths],
  );

  const getSnapshot = useCallback(() => {
    if (!checks || checks.length === 0) {
      return VALID_CHECKS;
    }
    const deps = paths.map((p) => store.getDataAtPath(surfaceId, p));
    const prev = cacheRef.current;
    if (
      prev !== null &&
      prev.checks === checks &&
      prev.index === index &&
      prev.scopePath === scopePath &&
      arraysEqualByObjectIs(prev.deps, deps)
    ) {
      return prev.result;
    }
    const surface = store.getSurface(surfaceId);
    const ctx = {
      dataModel: surface?.dataModel ?? {},
      ...(index !== undefined ? { index } : {}),
      ...(scopePath !== undefined ? { scopePath } : {}),
    };
    const result = evaluateChecks(checks, ctx);
    cacheRef.current = { checks, index, scopePath, deps, result };
    return result;
  }, [store, surfaceId, paths, checks, index, scopePath]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Extracts and resolves a `@path` string if the property is a DataBinding object.
 */
export function extractBoundPath(rawValue: unknown, scopePath?: string): string | undefined {
  if (isPlainRecord(rawValue) && typeof rawValue['@path'] === 'string') {
    return resolveScopedPath(scopePath, rawValue['@path']);
  }
  return undefined;
}
