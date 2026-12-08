export const DEFAULT_MAX_MESSAGE_BYTES = 256 * 1024;
export const DEFAULT_MAX_DEPTH = 32;
export const DEFAULT_MAX_COMPONENTS = 1000;
export const DEFAULT_MAX_REGEX_LENGTH = 256;

export const ALLOWED_URL_SCHEMES = new Set<string>(['https', 'mailto']);

const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$/;

const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

/**
 * Computes UTF-8 byte length using pure ES2022 primitives (no DOM or Node globals).
 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair encodes a 4-byte UTF-8 character.
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Returns true if the URL uses an allowlisted scheme (`https` or `mailto`) with valid structure.
 * Pure ES2022 implementation without DOM or Node `URL` globals.
 */
export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.startsWith('//')) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return false;
    }
  }
  const match = SCHEME_RE.exec(trimmed);
  if (!match) {
    return false;
  }
  const scheme = match[1]?.toLowerCase();
  const rest = match[2] ?? '';
  if (scheme === undefined || !ALLOWED_URL_SCHEMES.has(scheme)) {
    return false;
  }
  if (scheme === 'https') {
    if (!rest.startsWith('//')) {
      return false;
    }
    const afterSlashes = rest.slice(2);
    const authorityEnd = afterSlashes.search(/[/?#]/);
    const authority = authorityEnd === -1 ? afterSlashes : afterSlashes.slice(0, authorityEnd);
    return authority.length > 0;
  }
  // mailto:
  return rest.length > 0 && !rest.startsWith('//');
}

/**
 * Checks whether an object key is safe against prototype pollution.
 */
export function isSafePropertyKey(key: string): boolean {
  return !FORBIDDEN_KEYS.has(key);
}

/**
 * Iteratively measures maximum container nesting depth without risking JS call-stack overflow.
 */
export function measureJsonDepth(
  value: unknown,
  maxDepth: number,
): { readonly ok: boolean; readonly depth: number } {
  const stack: Array<{ readonly node: unknown; readonly depth: number }> = [
    { node: value, depth: 0 },
  ];
  let deepest = 0;

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    if (current.depth > deepest) {
      deepest = current.depth;
    }
    if (deepest > maxDepth) {
      return { ok: false, depth: deepest };
    }

    const { node, depth } = current;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        stack.push({ node: node[i], depth: depth + 1 });
      }
    } else if (isPlainRecord(node)) {
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (key !== undefined) {
          stack.push({ node: node[key], depth: depth + 1 });
        }
      }
    }
  }

  return { ok: true, depth: deepest };
}

/**
 * Narrows unknown values to plain non-null, non-array records.
 */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}
