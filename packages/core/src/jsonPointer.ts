import { isPlainRecord, isSafePropertyKey } from './security.js';

export type DataObject = Record<string, unknown>;

export type PointerParseResult =
  | { readonly ok: true; readonly segments: readonly string[] }
  | { readonly ok: false; readonly error: string };

export type PointerSetResult =
  | { readonly ok: true; readonly nextRoot: DataObject; readonly changed: boolean }
  | { readonly ok: false; readonly error: string };

/**
 * Validates RFC 6901 JSON Pointer syntax (treating "" and "/" as valid root pointers in A2UI).
 */
export function isValidJsonPointer(pointer: string): boolean {
  return parseJsonPointerSegments(pointer).ok;
}

/**
 * Validates either an absolute JSON Pointer or a relative binding path inside a ChildList template.
 */
export function isValidBindingPath(path: string): boolean {
  if (path === '' || path.startsWith('/')) {
    return isValidJsonPointer(path);
  }
  if (path.trim() !== path || path.length === 0 || path.includes('//')) {
    return false;
  }
  return parseJsonPointerSegments(`/${path}`).ok;
}

/**
 * Resolves a binding path against an optional template item scope path (e.g. "/trip/filteredHotels/0").
 */
export function resolveScopedPath(scopePath: string | undefined, bindingPath: string): string {
  if (bindingPath === '' || bindingPath.startsWith('/')) {
    return bindingPath;
  }
  if (scopePath === undefined || scopePath === '' || scopePath === '/') {
    return `/${bindingPath}`;
  }
  const normalizedScope = scopePath.endsWith('/') ? scopePath.slice(0, -1) : scopePath;
  return `${normalizedScope}/${bindingPath}`;
}

/**
 * Parses a JSON Pointer into unescaped path segments, rejecting prototype-polluting keys.
 */
export function parseJsonPointerSegments(pointer: string): PointerParseResult {
  if (pointer === '' || pointer === '/') {
    return { ok: true, segments: [] };
  }
  if (!pointer.startsWith('/')) {
    return {
      ok: false,
      error: `JSON Pointer "${pointer}" must be empty or start with "/"`,
    };
  }

  const rawSegments = pointer.slice(1).split('/');
  const segments: string[] = [];

  for (let i = 0; i < rawSegments.length; i += 1) {
    const raw = rawSegments[i] ?? '';
    let decoded = '';
    for (let j = 0; j < raw.length; j += 1) {
      const ch = raw[j];
      if (ch === '~') {
        const next = raw[j + 1];
        if (next === '0') {
          decoded += '~';
          j += 1;
        } else if (next === '1') {
          decoded += '/';
          j += 1;
        } else {
          return {
            ok: false,
            error: `Invalid escape sequence in JSON Pointer "${pointer}"`,
          };
        }
      } else if (ch !== undefined) {
        decoded += ch;
      }
    }

    if (!isSafePropertyKey(decoded)) {
      return {
        ok: false,
        error: `Forbidden property segment "${decoded}" in JSON Pointer "${pointer}"`,
      };
    }
    segments.push(decoded);
  }

  return { ok: true, segments };
}

/**
 * Normalizes a valid JSON Pointer into canonical form ("/" for root).
 */
export function normalizeJsonPointer(pointer: string): string {
  const parsed = parseJsonPointerSegments(pointer);
  if (!parsed.ok || parsed.segments.length === 0) {
    return '/';
  }
  return '/' + parsed.segments.map((seg) => seg.replace(/~/g, '~0').replace(/\//g, '~1')).join('/');
}

/**
 * Reads a value from a hierarchical data model by JSON Pointer. Returns undefined if absent.
 */
export function getAtPointer(root: DataObject, pointer: string): unknown {
  const parsed = parseJsonPointerSegments(pointer);
  if (!parsed.ok) {
    return undefined;
  }

  let current: unknown = root;
  for (let i = 0; i < parsed.segments.length; i += 1) {
    const segment = parsed.segments[i];
    if (segment === undefined) {
      return undefined;
    }
    if (Array.isArray(current)) {
      const idx = parseArrayIndex(segment);
      if (idx === undefined || idx >= current.length) {
        return undefined;
      }
      current = current[idx];
    } else if (isPlainRecord(current)) {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        return undefined;
      }
      current = current[segment];
    } else {
      return undefined;
    }
  }

  return current;
}

/**
 * Returns a new data model with the value updated (or deleted when deleteOnNull is true and value is null).
 */
export function setAtPointer(
  root: DataObject,
  pointer: string,
  value: unknown,
  options?: { readonly deleteOnNull?: boolean },
): PointerSetResult {
  const parsed = parseJsonPointerSegments(pointer);
  if (!parsed.ok) {
    return parsed;
  }

  const deleteOnNull = options?.deleteOnNull ?? false;
  const segments = parsed.segments;

  if (segments.length === 0) {
    if (deleteOnNull && value === null) {
      return {
        ok: true,
        nextRoot: {},
        changed: Object.keys(root).length > 0,
      };
    }
    if (!isPlainRecord(value)) {
      return {
        ok: false,
        error: 'Root data model replacement must be a plain JSON object',
      };
    }
    return { ok: true, nextRoot: { ...value }, changed: !Object.is(root, value) };
  }

  const next = setRecursive(root, segments, 0, value, deleteOnNull);
  if (!next.ok) {
    return next;
  }
  if (!isPlainRecord(next.value)) {
    return { ok: false, error: 'Root data model must remain an object' };
  }
  return { ok: true, nextRoot: next.value, changed: next.changed };
}

/**
 * Returns true if updating `pathA` can affect subscribers observing `pathB`.
 */
export function pathsOverlap(pathA: string, pathB: string): boolean {
  const parsedA = parseJsonPointerSegments(pathA);
  const parsedB = parseJsonPointerSegments(pathB);
  if (!parsedA.ok || !parsedB.ok) {
    return false;
  }

  const segA = parsedA.segments;
  const segB = parsedB.segments;
  const minLen = Math.min(segA.length, segB.length);

  for (let i = 0; i < minLen; i += 1) {
    if (segA[i] !== segB[i]) {
      return false;
    }
  }
  return true;
}

function parseArrayIndex(segment: string): number | undefined {
  if (!/^(0|[1-9][0-9]*)$/.test(segment)) {
    return undefined;
  }
  const idx = Number(segment);
  return Number.isSafeInteger(idx) ? idx : undefined;
}

function setRecursive(
  current: unknown,
  segments: readonly string[],
  depth: number,
  value: unknown,
  deleteOnNull: boolean,
):
  | { readonly ok: true; readonly value: unknown; readonly changed: boolean }
  | { readonly ok: false; readonly error: string } {
  const segment = segments[depth];
  if (segment === undefined) {
    return {
      ok: true,
      value,
      changed: !Object.is(current, value),
    };
  }

  const isLeaf = depth === segments.length - 1;

  if (Array.isArray(current)) {
    const idx = parseArrayIndex(segment);
    if (idx === undefined) {
      return {
        ok: false,
        error: `Cannot index array with non-numeric segment "${segment}"`,
      };
    }
    if (isLeaf && deleteOnNull && value === null) {
      if (idx >= current.length) {
        return { ok: true, value: current, changed: false };
      }
      const nextArr = [...current];
      nextArr.splice(idx, 1);
      return { ok: true, value: nextArr, changed: true };
    }

    const childValue = idx < current.length ? current[idx] : {};
    const updatedChild = isLeaf
      ? { ok: true as const, value, changed: !Object.is(childValue, value) }
      : setRecursive(
          isPlainRecord(childValue) || Array.isArray(childValue) ? childValue : {},
          segments,
          depth + 1,
          value,
          deleteOnNull,
        );
    if (!updatedChild.ok) {
      return updatedChild;
    }
    if (!updatedChild.changed) {
      return { ok: true, value: current, changed: false };
    }
    const nextArr = [...current];
    nextArr[idx] = updatedChild.value;
    return { ok: true, value: nextArr, changed: true };
  }

  const container: DataObject = isPlainRecord(current) ? current : {};
  const hasExisting = Object.prototype.hasOwnProperty.call(container, segment);

  if (isLeaf && deleteOnNull && value === null) {
    if (!hasExisting) {
      return { ok: true, value: container, changed: false };
    }
    const nextObj = { ...container };
    delete nextObj[segment];
    return { ok: true, value: nextObj, changed: true };
  }

  const existingChild = hasExisting ? container[segment] : undefined;
  const updatedChild = isLeaf
    ? {
        ok: true as const,
        value,
        changed: !hasExisting || !Object.is(existingChild, value),
      }
    : setRecursive(
        isPlainRecord(existingChild) || Array.isArray(existingChild) ? existingChild : {},
        segments,
        depth + 1,
        value,
        deleteOnNull,
      );

  if (!updatedChild.ok) {
    return updatedChild;
  }
  if (!updatedChild.changed) {
    return { ok: true, value: container, changed: false };
  }

  return {
    ok: true,
    value: { ...container, [segment]: updatedChild.value },
    changed: true,
  };
}
