import {
  getAtPointer,
  isValidBindingPath,
  resolveScopedPath,
  type DataObject,
} from './jsonPointer.js';
import type {
  CheckRule,
  DynamicBoolean,
  DynamicNumber,
  DynamicString,
  DynamicStringList,
  FunctionCall,
} from './schemas.js';
import {
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_REGEX_LENGTH,
  isPlainRecord,
  isSafeUrl,
} from './security.js';

export interface ResolveContext {
  readonly dataModel: DataObject;
  readonly index?: number;
  readonly scopePath?: string;
  readonly maxDepth?: number;
}

export interface CheckEvaluationResult {
  readonly valid: boolean;
  readonly messages: readonly string[];
}

const INDEX_EXPR_RE = /^@index(?:\(\s*offset\s*[:=]\s*(-?\d+)\s*\))?$/;

function isDataBinding(value: unknown): value is { readonly '@path': string } {
  return (
    isPlainRecord(value) && Object.keys(value).length === 1 && typeof value['@path'] === 'string'
  );
}

function isFunctionCall(value: unknown): value is FunctionCall {
  return isPlainRecord(value) && typeof value['@call'] === 'string';
}

/**
 * Resolves a literal value, `@path` data binding, or `@call` built-in function call.
 */
export function resolveDynamicValue(value: unknown, ctx: ResolveContext, depth = 0): unknown {
  const maxDepth = ctx.maxDepth ?? DEFAULT_MAX_DEPTH;
  if (depth > maxDepth) {
    return undefined;
  }

  if (isDataBinding(value)) {
    const targetPath = resolveScopedPath(ctx.scopePath, value['@path']);
    return getAtPointer(ctx.dataModel, targetPath);
  }

  if (isFunctionCall(value)) {
    return evaluateFunctionCall(value, ctx, depth + 1);
  }

  return value;
}

/**
 * Resolves a DynamicString into a string if possible, otherwise undefined.
 */
export function resolveDynamicString(
  value: DynamicString,
  ctx: ResolveContext,
): string | undefined {
  const resolved = resolveDynamicValue(value, ctx);
  if (typeof resolved === 'string') {
    return resolved;
  }
  if (typeof resolved === 'number' || typeof resolved === 'boolean') {
    return String(resolved);
  }
  return undefined;
}

/**
 * Resolves a DynamicNumber into a finite number if possible, otherwise undefined.
 */
export function resolveDynamicNumber(
  value: DynamicNumber,
  ctx: ResolveContext,
): number | undefined {
  const resolved = resolveDynamicValue(value, ctx);
  if (typeof resolved === 'number' && Number.isFinite(resolved)) {
    return resolved;
  }
  return undefined;
}

/**
 * Resolves a DynamicBoolean into a boolean if possible, otherwise undefined.
 */
export function resolveDynamicBoolean(
  value: DynamicBoolean,
  ctx: ResolveContext,
): boolean | undefined {
  const resolved = resolveDynamicValue(value, ctx);
  if (typeof resolved === 'boolean') {
    return resolved;
  }
  return undefined;
}

/**
 * Resolves a DynamicStringList into a string array if possible, otherwise undefined.
 */
export function resolveDynamicStringList(
  value: DynamicStringList,
  ctx: ResolveContext,
): readonly string[] | undefined {
  const resolved = resolveDynamicValue(value, ctx);
  if (
    Array.isArray(resolved) &&
    resolved.every((item): item is string => typeof item === 'string')
  ) {
    return resolved;
  }
  return undefined;
}

/**
 * Resolves a dynamic URL string and verifies its scheme against the https:/mailto: allowlist.
 */
export function resolveSafeUrl(value: DynamicString, ctx: ResolveContext): string | undefined {
  const resolved = resolveDynamicString(value, ctx);
  if (resolved === undefined || !isSafeUrl(resolved)) {
    return undefined;
  }
  return resolved;
}

/**
 * Evaluates allowlisted built-in A2UI v1.0 functions (`formatString`, `regex`, `@index`).
 */
export function evaluateFunctionCall(call: FunctionCall, ctx: ResolveContext, depth = 0): unknown {
  const maxDepth = ctx.maxDepth ?? DEFAULT_MAX_DEPTH;
  if (depth > maxDepth) {
    return undefined;
  }

  const args = call.args ?? {};
  switch (call['@call']) {
    case '@index': {
      const rawOffset = resolveDynamicValue(args['offset'], ctx, depth + 1);
      const offset = typeof rawOffset === 'number' && Number.isFinite(rawOffset) ? rawOffset : 0;
      return (ctx.index ?? 0) + offset;
    }

    case 'formatString': {
      const rawTemplate = args['value'] !== undefined ? args['value'] : args['template'];
      const resolvedTemplate = resolveDynamicValue(rawTemplate, ctx, depth + 1);
      if (typeof resolvedTemplate !== 'string') {
        return undefined;
      }
      return interpolateTemplate(resolvedTemplate, ctx);
    }

    case 'regex': {
      const rawInput = resolveDynamicValue(args['value'], ctx, depth + 1);
      const rawPattern = resolveDynamicValue(args['pattern'], ctx, depth + 1);
      if (
        typeof rawPattern !== 'string' ||
        rawPattern.length === 0 ||
        rawPattern.length > DEFAULT_MAX_REGEX_LENGTH
      ) {
        return false;
      }
      if (typeof rawInput !== 'string') {
        return false;
      }
      try {
        const compiled = new RegExp(rawPattern, 'u');
        return compiled.test(rawInput);
      } catch {
        return false;
      }
    }

    default:
      return undefined;
  }
}

/**
 * Evaluates `@checks` validation rules against the current data model and index context.
 */
export function evaluateChecks(
  checks: readonly CheckRule[],
  ctx: ResolveContext,
): CheckEvaluationResult {
  const messages: string[] = [];

  for (let i = 0; i < checks.length; i += 1) {
    const rule = checks[i];
    if (!rule) {
      continue;
    }
    const result = resolveDynamicValue(rule.condition, ctx);
    let passed = false;
    let customMessage: string | undefined;

    if (typeof result === 'boolean') {
      passed = result;
    } else if (isPlainRecord(result) && typeof result['valid'] === 'boolean') {
      passed = result['valid'];
      if (typeof result['message'] === 'string') {
        customMessage = result['message'];
      }
    }

    if (!passed) {
      messages.push(customMessage ?? rule.message ?? 'Validation check failed');
    }
  }

  return {
    valid: messages.length === 0,
    messages,
  };
}

/**
 * Recursively resolves dynamic `@path` and `@call` values inside an action context object.
 */
export function resolveContextObject(
  template: Record<string, unknown>,
  ctx: ResolveContext,
  depth = 0,
): Record<string, unknown> {
  const maxDepth = ctx.maxDepth ?? DEFAULT_MAX_DEPTH;
  if (depth > maxDepth) {
    return {};
  }

  const out: Record<string, unknown> = {};
  const keys = Object.keys(template);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key === undefined) {
      continue;
    }
    const raw = template[key];
    if (isDataBinding(raw) || isFunctionCall(raw)) {
      out[key] = resolveDynamicValue(raw, ctx, depth + 1);
    } else if (isPlainRecord(raw)) {
      out[key] = resolveContextObject(raw, ctx, depth + 1);
    } else if (Array.isArray(raw)) {
      out[key] = raw.map((item) =>
        isDataBinding(item) || isFunctionCall(item)
          ? resolveDynamicValue(item, ctx, depth + 1)
          : isPlainRecord(item)
            ? resolveContextObject(item, ctx, depth + 1)
            : item,
      );
    } else {
      out[key] = raw;
    }
  }
  return out;
}

function interpolateTemplate(template: string, ctx: ResolveContext): string {
  return template.replace(/\$\{([^}]+)\}/g, (_match, rawExpr: string) => {
    const expr = rawExpr.trim();
    const indexMatch = INDEX_EXPR_RE.exec(expr);
    if (indexMatch) {
      const offsetStr = indexMatch[1];
      const offset = offsetStr !== undefined ? Number(offsetStr) : 0;
      return String((ctx.index ?? 0) + offset);
    }
    if (isValidBindingPath(expr)) {
      const targetPath = resolveScopedPath(ctx.scopePath, expr);
      const val = getAtPointer(ctx.dataModel, targetPath);
      if (val === undefined || val === null) {
        return '';
      }
      return typeof val === 'object' ? JSON.stringify(val) : String(val);
    }
    return '';
  });
}
