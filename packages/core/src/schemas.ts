import { z } from 'zod';
import { isValidBindingPath, isValidJsonPointer } from './jsonPointer.js';
import {
  DEFAULT_MAX_COMPONENTS,
  DEFAULT_MAX_DEPTH,
  DEFAULT_MAX_MESSAGE_BYTES,
  isPlainRecord,
  isSafePropertyKey,
  isSafeUrl,
  measureJsonDepth,
  utf8ByteLength,
} from './security.js';

export const A2UI_PROTOCOL_VERSION = '1.0' as const;
export type A2UIVersion = typeof A2UI_PROTOCOL_VERSION;

export const DEFAULT_CATALOG_ID =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json' as const;

const URL_PROP_NAMES = new Set<string>(['url', 'href', 'src', 'imageUrl', 'sourceUrl']);

const LEGACY_COMPONENT_ENVELOPE_KEYS = new Set<string>(['catalogId', 'accessibility', 'checks']);

export const JsonPointerSchema = z
  .string()
  .refine(isValidJsonPointer, { message: 'Invalid RFC 6901 JSON Pointer' });

export const BindingPathSchema = z
  .string()
  .refine(isValidBindingPath, { message: 'Invalid A2UI binding path' });

export const ComponentIdSchema = z.string().min(1);

export const DataBindingSchema = z
  .object({
    '@path': BindingPathSchema,
  })
  .strict();

export type DataBinding = z.infer<typeof DataBindingSchema>;

export const FunctionCallSchema = z
  .object({
    '@call': z.string().min(1),
    args: z.record(z.unknown()).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.args !== undefined) {
      validateNestedValue(val.args, ['args'], ctx, false);
    }
  });

export type FunctionCall = z.infer<typeof FunctionCallSchema>;

export const DynamicStringSchema = z.union([z.string(), DataBindingSchema, FunctionCallSchema]);
export type DynamicString = z.infer<typeof DynamicStringSchema>;

export const DynamicNumberSchema = z.union([
  z.number().finite(),
  DataBindingSchema,
  FunctionCallSchema,
]);
export type DynamicNumber = z.infer<typeof DynamicNumberSchema>;

export const DynamicBooleanSchema = z.union([z.boolean(), DataBindingSchema, FunctionCallSchema]);
export type DynamicBoolean = z.infer<typeof DynamicBooleanSchema>;

export const DynamicStringListSchema = z.union([
  z.array(z.string()),
  DataBindingSchema,
  FunctionCallSchema,
]);
export type DynamicStringList = z.infer<typeof DynamicStringListSchema>;

export const ChildTemplateSchema = z
  .object({
    componentId: ComponentIdSchema,
    path: JsonPointerSchema,
  })
  .strict();

export type ChildTemplate = z.infer<typeof ChildTemplateSchema>;

export const ChildListSchema = z.union([z.array(ComponentIdSchema), ChildTemplateSchema]);

export type ChildList = z.infer<typeof ChildListSchema>;

export const AccessibilityAttributesSchema = z
  .object({
    label: DynamicStringSchema.optional(),
    description: DynamicStringSchema.optional(),
    live: z.enum(['off', 'polite', 'assertive']).optional(),
    hidden: DynamicBooleanSchema.optional(),
  })
  .strict();

export type AccessibilityAttributes = z.infer<typeof AccessibilityAttributesSchema>;

export const CheckRuleSchema = z
  .object({
    condition: z.union([z.boolean(), DataBindingSchema, FunctionCallSchema]),
    message: z.string().optional(),
  })
  .strict();

export type CheckRule = z.infer<typeof CheckRuleSchema>;

export const ComponentNodeSchema = z
  .object({
    id: ComponentIdSchema,
    component: z.string().min(1),
    '@catalogId': z.string().min(1).optional(),
    '@accessibility': AccessibilityAttributesSchema.optional(),
    '@metadata': z.record(z.unknown()).optional(),
    '@checks': z.array(CheckRuleSchema).optional(),
    children: ChildListSchema.optional(),
    child: ComponentIdSchema.optional(),
  })
  .passthrough()
  .superRefine((node, ctx) => {
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key === undefined) {
        continue;
      }
      if (!isSafePropertyKey(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Forbidden property key "${key}"`,
        });
        continue;
      }
      if (LEGACY_COMPONENT_ENVELOPE_KEYS.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Legacy v0.9 key "${key}" is invalid in A2UI v1.0; use "@${key}"`,
        });
        continue;
      }
      if (
        key === 'id' ||
        key === 'component' ||
        key === '@catalogId' ||
        key === '@accessibility' ||
        key === '@checks' ||
        key === 'children' ||
        key === 'child'
      ) {
        continue;
      }
      const value = (node as Record<string, unknown>)[key];
      if (URL_PROP_NAMES.has(key) && typeof value === 'string') {
        if (!isSafeUrl(value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `Unsafe URL scheme in "${key}"; only https: and mailto: are allowed`,
          });
        }
      }
      validateNestedValue(value, [key], ctx, key === 'children');
    }
  });

export type ComponentNode = z.infer<typeof ComponentNodeSchema>;

function validateNestedValue(
  value: unknown,
  path: (string | number)[],
  ctx: z.RefinementCtx,
  allowTemplatePath: boolean,
): void {
  const stack: Array<{
    readonly node: unknown;
    readonly path: (string | number)[];
    readonly allowTemplatePath: boolean;
  }> = [{ node: value, path, allowTemplatePath }];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }
    const { node } = current;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        stack.push({
          node: node[i],
          path: [...current.path, i],
          allowTemplatePath: false,
        });
      }
      continue;
    }
    if (!isPlainRecord(node)) {
      continue;
    }

    const keys = Object.keys(node);
    if (Object.prototype.hasOwnProperty.call(node, '@path')) {
      const pointerVal = node['@path'];
      if (keys.length > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: current.path,
          message: 'DataBinding object with "@path" must not contain extra keys',
        });
      }
      if (typeof pointerVal !== 'string' || !isValidBindingPath(pointerVal)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...current.path, '@path'],
          message: `Invalid binding path in "@path": ${JSON.stringify(pointerVal)}`,
        });
      }
    }
    if (Object.prototype.hasOwnProperty.call(node, '@call')) {
      const callVal = node['@call'];
      if (typeof callVal !== 'string' || callVal.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...current.path, '@call'],
          message: '"@call" must be a non-empty function name string',
        });
      }
      for (const k of keys) {
        if (k !== '@call' && k !== 'args') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...current.path, k],
            message: `Unexpected key "${k}" on FunctionCall object`,
          });
        }
      }
    }
    if (
      !current.allowTemplatePath &&
      keys.length === 1 &&
      Object.prototype.hasOwnProperty.call(node, 'path') &&
      typeof node['path'] === 'string'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...current.path, 'path'],
        message: 'Legacy v0.9 "{ path }" binding is invalid in A2UI v1.0; use "{ @path }"',
      });
    }
    if (Object.prototype.hasOwnProperty.call(node, 'call') && typeof node['call'] === 'string') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...current.path, 'call'],
        message: 'Legacy v0.9 "{ call }" binding is invalid in A2UI v1.0; use "{ @call }"',
      });
    }

    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (k === undefined) {
        continue;
      }
      if (!isSafePropertyKey(k)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [...current.path, k],
          message: `Forbidden property key "${k}"`,
        });
        continue;
      }
      const childVal = node[k];
      if (URL_PROP_NAMES.has(k) && typeof childVal === 'string') {
        if (!isSafeUrl(childVal)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [...current.path, k],
            message: `Unsafe URL scheme in "${k}"; only https: and mailto: are allowed`,
          });
        }
      }
      stack.push({
        node: childVal,
        path: [...current.path, k],
        allowTemplatePath: false,
      });
    }
  }
}

export const CreateSurfacePayloadSchema = z
  .object({
    surfaceId: z.string().min(1),
    catalogId: z.string().min(1).optional(),
    sendDataModel: z.boolean().optional(),
    components: z.array(ComponentNodeSchema).optional(),
    dataModel: z.record(z.unknown()).optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (Object.prototype.hasOwnProperty.call(val, 'theme')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['theme'],
        message: 'Legacy v0.9 "theme" property is invalid on createSurface in A2UI v1.0',
      });
    }
  });

export type CreateSurfacePayload = z.infer<typeof CreateSurfacePayloadSchema>;

export const UpdateComponentsPayloadSchema = z
  .object({
    surfaceId: z.string().min(1),
    components: z.array(ComponentNodeSchema).min(1),
  })
  .strict();

export type UpdateComponentsPayload = z.infer<typeof UpdateComponentsPayloadSchema>;

export const UpdateDataModelPayloadSchema = z
  .object({
    surfaceId: z.string().min(1),
    path: JsonPointerSchema.optional(),
    value: z.unknown(),
  })
  .strict()
  .refine((val) => Object.prototype.hasOwnProperty.call(val, 'value'), {
    message: 'updateDataModel requires an explicit "value" property',
    path: ['value'],
  });

export type UpdateDataModelPayload = z.infer<typeof UpdateDataModelPayloadSchema>;

export const DeleteSurfacePayloadSchema = z
  .object({
    surfaceId: z.string().min(1),
  })
  .strict();

export type DeleteSurfacePayload = z.infer<typeof DeleteSurfacePayloadSchema>;

export const CreateSurfaceMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    createSurface: CreateSurfacePayloadSchema,
  })
  .strict();

export const UpdateComponentsMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    updateComponents: UpdateComponentsPayloadSchema,
  })
  .strict();

export const UpdateDataModelMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    updateDataModel: UpdateDataModelPayloadSchema,
  })
  .strict();

export const DeleteSurfaceMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    deleteSurface: DeleteSurfacePayloadSchema,
  })
  .strict();

export const AgentToRendererMessageSchema = z.union([
  CreateSurfaceMessageSchema,
  UpdateComponentsMessageSchema,
  UpdateDataModelMessageSchema,
  DeleteSurfaceMessageSchema,
]);

export type AgentToRendererMessage = z.infer<typeof AgentToRendererMessageSchema>;

export const ActionPayloadSchema = z
  .object({
    surfaceId: z.string().min(1),
    sourceComponentId: z.string().min(1),
    name: z.string().min(1),
    context: z.record(z.unknown()),
    timestamp: z.string().datetime({ offset: true }),
    userMessage: z.string().optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .strict();

export type ActionPayload = z.infer<typeof ActionPayloadSchema>;

export const ErrorPayloadSchema = z
  .object({
    code: z.string().min(1),
    message: z.string().min(1),
    surfaceId: z.string().min(1).optional(),
    functionCallId: z.string().min(1).optional(),
    path: JsonPointerSchema.optional(),
  })
  .strict()
  .refine((val) => !(val.surfaceId !== undefined && val.functionCallId !== undefined), {
    message: 'surfaceId and functionCallId are mutually exclusive',
    path: ['functionCallId'],
  });

export type ErrorPayload = z.infer<typeof ErrorPayloadSchema>;

export const ActionMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    action: ActionPayloadSchema,
  })
  .strict();

export const ErrorMessageSchema = z
  .object({
    version: z.literal(A2UI_PROTOCOL_VERSION),
    error: ErrorPayloadSchema,
  })
  .strict();

export const RendererToAgentMessageSchema = z.union([ActionMessageSchema, ErrorMessageSchema]);

export type RendererToAgentMessage = z.infer<typeof RendererToAgentMessageSchema>;

export type A2UIErrorCode =
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'MAX_DEPTH_EXCEEDED'
  | 'TOO_MANY_COMPONENTS'
  | 'VALIDATION_FAILED'
  | 'UNSUPPORTED_VERSION'
  | 'SURFACE_NOT_FOUND'
  | 'SURFACE_ALREADY_EXISTS'
  | 'FUNCTION_NOT_ALLOWED';

export interface A2UIError {
  readonly code: A2UIErrorCode;
  readonly message: string;
  readonly surfaceId?: string;
  readonly path?: string;
}

export interface ParserOptions {
  readonly maxMessageBytes?: number;
  readonly maxDepth?: number;
  readonly maxComponents?: number;
}

export type ParseResult<T> =
  { readonly ok: true; readonly message: T } | { readonly ok: false; readonly error: A2UIError };

/**
 * Formats an A2UIError into a valid A2UI v1.0 `renderer_to_agent` error envelope.
 */
export function toErrorEnvelope(error: A2UIError): RendererToAgentMessage {
  const payload: ErrorPayload = {
    code: error.code,
    message: error.message,
    ...(error.surfaceId !== undefined ? { surfaceId: error.surfaceId } : {}),
    ...(error.path !== undefined ? { path: error.path } : {}),
  };
  return {
    version: A2UI_PROTOCOL_VERSION,
    error: payload,
  };
}

/**
 * Safely parses a JSON string into an `agent_to_renderer` v1.0 message without throwing.
 */
export function parseAgentMessageJson(
  rawJson: string,
  options?: ParserOptions,
): ParseResult<AgentToRendererMessage> {
  const maxBytes = options?.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
  const byteSize = utf8ByteLength(rawJson);
  if (byteSize > maxBytes) {
    return {
      ok: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: `Message size ${byteSize} bytes exceeds limit of ${maxBytes} bytes`,
        path: '/',
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch (err) {
    return {
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: err instanceof Error ? err.message : 'Malformed JSON payload',
        path: '/',
      },
    };
  }

  return parseAgentMessage(parsed, options, true);
}

/**
 * Safely validates an unknown value as an `agent_to_renderer` A2UI v1.0 message without throwing.
 */
export function parseAgentMessage(
  input: unknown,
  options?: ParserOptions,
  skipByteCheck = false,
): ParseResult<AgentToRendererMessage> {
  const maxBytes = options?.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
  const maxDepth = options?.maxDepth ?? DEFAULT_MAX_DEPTH;
  const maxComponents = options?.maxComponents ?? DEFAULT_MAX_COMPONENTS;

  if (!skipByteCheck) {
    const serializedSize = safeSerializedBytes(input);
    if (serializedSize === undefined) {
      return {
        ok: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Input payload could not be serialized as JSON',
          path: '/',
        },
      };
    }
    if (serializedSize > maxBytes) {
      return {
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Message size ${serializedSize} bytes exceeds limit of ${maxBytes} bytes`,
          path: '/',
        },
      };
    }
  }

  const depthCheck = measureJsonDepth(input, maxDepth);
  if (!depthCheck.ok) {
    return {
      ok: false,
      error: {
        code: 'MAX_DEPTH_EXCEEDED',
        message: `Payload nesting depth exceeds maximum of ${maxDepth}`,
        path: '/',
      },
    };
  }

  const surfaceId = extractSurfaceId(input);

  if (isPlainRecord(input)) {
    const version = input['version'];
    if (version !== A2UI_PROTOCOL_VERSION) {
      return {
        ok: false,
        error: {
          code: 'UNSUPPORTED_VERSION',
          message: `Unsupported protocol version ${JSON.stringify(version)}; expected "${A2UI_PROTOCOL_VERSION}"`,
          path: '/version',
          ...(surfaceId !== undefined ? { surfaceId } : {}),
        },
      };
    }

    const componentCount = extractComponentCount(input);
    if (componentCount > maxComponents) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_COMPONENTS',
          message: `Component count ${componentCount} exceeds maximum of ${maxComponents}`,
          path: '/',
          ...(surfaceId !== undefined ? { surfaceId } : {}),
        },
      };
    }

    if (
      isPlainRecord(input['createSurface']) &&
      Object.prototype.hasOwnProperty.call(input['createSurface'], 'theme')
    ) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Legacy v0.9 "theme" property is invalid on createSurface in A2UI v1.0',
          path: '/createSurface/theme',
          ...(surfaceId !== undefined ? { surfaceId } : {}),
        },
      };
    }
  }

  const result = AgentToRendererMessageSchema.safeParse(input);
  if (result.success) {
    return { ok: true, message: result.data };
  }

  const firstIssue = result.error.issues[0];
  const issuePath = formatZodPath(firstIssue?.path);
  return {
    ok: false,
    error: {
      code: 'VALIDATION_FAILED',
      message: formatZodIssues(result.error),
      path: issuePath,
      ...(surfaceId !== undefined ? { surfaceId } : {}),
    },
  };
}

/**
 * Safely validates an unknown value as a `renderer_to_agent` A2UI v1.0 message without throwing.
 */
export function parseRendererMessage(input: unknown): ParseResult<RendererToAgentMessage> {
  const result = RendererToAgentMessageSchema.safeParse(input);
  if (result.success) {
    return { ok: true, message: result.data };
  }
  const firstIssue = result.error.issues[0];
  return {
    ok: false,
    error: {
      code: 'VALIDATION_FAILED',
      message: formatZodIssues(result.error),
      path: formatZodPath(firstIssue?.path),
    },
  };
}

function safeSerializedBytes(input: unknown): number | undefined {
  try {
    const serialized = JSON.stringify(input);
    if (serialized === undefined) {
      return undefined;
    }
    return utf8ByteLength(serialized);
  } catch {
    return undefined;
  }
}

function extractSurfaceId(input: unknown): string | undefined {
  if (!isPlainRecord(input)) {
    return undefined;
  }
  for (const op of ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface']) {
    const body = input[op];
    if (
      isPlainRecord(body) &&
      typeof body['surfaceId'] === 'string' &&
      body['surfaceId'].length > 0
    ) {
      return body['surfaceId'];
    }
  }
  return undefined;
}

function extractComponentCount(input: Record<string, unknown>): number {
  const create = input['createSurface'];
  if (isPlainRecord(create) && Array.isArray(create['components'])) {
    return create['components'].length;
  }
  const update = input['updateComponents'];
  if (isPlainRecord(update) && Array.isArray(update['components'])) {
    return update['components'].length;
  }
  return 0;
}

function formatZodPath(segments?: readonly (string | number)[]): string {
  if (!segments || segments.length === 0) {
    return '/';
  }
  return '/' + segments.map((s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1')).join('/');
}

function formatZodIssues(err: z.ZodError): string {
  return err.issues
    .map((issue) => {
      const p = formatZodPath(issue.path);
      return `${p}: ${issue.message}`;
    })
    .join('; ');
}
