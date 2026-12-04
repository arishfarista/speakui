import { resolveContextObject } from './resolver.js';
import {
  A2UI_PROTOCOL_VERSION,
  parseAgentMessage,
  parseAgentMessageJson,
  parseRendererMessage,
  toErrorEnvelope,
  type A2UIError,
  type AgentToRendererMessage,
  type ParserOptions,
  type RendererToAgentMessage,
} from './schemas.js';
import { SurfaceStore, type StoreSnapshot } from './store.js';

export interface ProcessStepResult {
  readonly index: number;
  readonly ok: boolean;
  readonly message?: AgentToRendererMessage;
  readonly errors: readonly A2UIError[];
  readonly errorEnvelopes: readonly RendererToAgentMessage[];
}

export interface TimelineFrame {
  readonly cursor: number;
  readonly snapshot: StoreSnapshot;
  readonly result?: ProcessStepResult;
}

export interface StreamProcessorOptions {
  readonly store?: SurfaceStore;
  readonly parserOptions?: ParserOptions;
}

export interface LoadStreamOptions {
  readonly initialCursor?: 'start' | 'end';
}

export interface BuildActionParams {
  readonly surfaceId: string;
  readonly sourceComponentId: string;
  readonly name: string;
  readonly context?: Record<string, unknown>;
  readonly timestamp?: string;
  readonly userMessage?: string;
  readonly metadata?: Record<string, unknown>;
}

const EMPTY_SNAPSHOT: StoreSnapshot = {
  surfaces: new Map(),
  globalErrors: [],
};

/**
 * Deterministic, non-throwing A2UI v1.0 stream processor with timeline snapshot scrubbing.
 */
export class StreamProcessor {
  public readonly store: SurfaceStore;
  private readonly parserOptions: ParserOptions | undefined;
  private frames: TimelineFrame[] = [{ cursor: 0, snapshot: EMPTY_SNAPSHOT }];
  private cursor = 0;

  constructor(options?: StreamProcessorOptions) {
    this.store = options?.store ?? new SurfaceStore();
    this.parserOptions = options?.parserOptions;
  }

  /**
   * Processes a single incoming chunk (raw JSON string or parsed object) without throwing.
   */
  public processChunk(rawChunk: unknown): ProcessStepResult {
    if (this.cursor < this.frames.length - 1) {
      this.frames = this.frames.slice(0, this.cursor + 1);
    }

    const index = this.frames.length - 1;
    const result = this.applyChunkToStore(this.store, rawChunk, index);
    const nextCursor = this.frames.length;

    this.frames.push({
      cursor: nextCursor,
      snapshot: this.store.getSnapshot(),
      result,
    });
    this.cursor = nextCursor;
    return result;
  }

  /**
   * Loads an ordered stream of chunks, precomputing deterministic snapshots for timeline scrubbing
   * without emitting intermediate notifications to live store subscribers.
   */
  public loadStream(
    chunks: readonly unknown[],
    options?: LoadStreamOptions,
  ): readonly ProcessStepResult[] {
    const scratchStore = new SurfaceStore();
    const nextFrames: TimelineFrame[] = [{ cursor: 0, snapshot: EMPTY_SNAPSHOT }];
    const results: ProcessStepResult[] = [];

    for (let i = 0; i < chunks.length; i += 1) {
      const result = this.applyChunkToStore(scratchStore, chunks[i], i);
      results.push(result);
      nextFrames.push({
        cursor: i + 1,
        snapshot: scratchStore.getSnapshot(),
        result,
      });
    }

    this.frames = nextFrames;
    const target = options?.initialCursor === 'end' ? nextFrames.length - 1 : 0;
    this.seekTo(target);
    return results;
  }

  /**
   * Advances one frame forward in the timeline and returns the resulting cursor index.
   */
  public stepForward(): number {
    return this.seekTo(this.cursor + 1);
  }

  /**
   * Moves one frame backward in the timeline and returns the resulting cursor index.
   */
  public stepBackward(): number {
    return this.seekTo(this.cursor - 1);
  }

  /**
   * Restores the deterministic store snapshot at `index` (clamped to `[0, length]`).
   */
  public seekTo(index: number): number {
    const maxIndex = this.frames.length - 1;
    const clamped = Number.isFinite(index) ? Math.max(0, Math.min(maxIndex, Math.trunc(index))) : 0;
    const frame = this.frames[clamped];
    if (!frame) {
      return this.cursor;
    }
    this.cursor = clamped;
    this.store.restoreSnapshot(frame.snapshot);
    return this.cursor;
  }

  /**
   * Resets the store to frame 0 (initial empty state before any messages).
   */
  public reset(): number {
    return this.seekTo(0);
  }

  /**
   * Returns the current timeline cursor (`0..getLength()`).
   */
  public getCursor(): number {
    return this.cursor;
  }

  /**
   * Returns the number of processed message frames in the timeline.
   */
  public getLength(): number {
    return this.frames.length - 1;
  }

  /**
   * Returns the processing result for message index `index` (0-based).
   */
  public getStepResult(index: number): ProcessStepResult | undefined {
    return this.frames[index + 1]?.result;
  }

  /**
   * Returns all `renderer_to_agent` error envelopes emitted up to the current cursor.
   */
  public getEmittedErrors(): readonly RendererToAgentMessage[] {
    const envelopes: RendererToAgentMessage[] = [];
    for (let i = 1; i <= this.cursor; i += 1) {
      const frame = this.frames[i];
      if (frame?.result) {
        envelopes.push(...frame.result.errorEnvelopes);
      }
    }
    return envelopes;
  }

  /**
   * Builds and validates an outbound A2UI v1.0 `action` envelope by resolving context bindings.
   */
  public buildActionMessage(
    params: BuildActionParams,
  ):
    | { readonly ok: true; readonly message: RendererToAgentMessage }
    | { readonly ok: false; readonly error: A2UIError } {
    const surface = this.store.getSurface(params.surfaceId);
    if (!surface) {
      return {
        ok: false,
        error: {
          code: 'SURFACE_NOT_FOUND',
          surfaceId: params.surfaceId,
          path: '/action/surfaceId',
          message: `Cannot emit action for unknown surface "${params.surfaceId}"`,
        },
      };
    }

    const resolvedContext = resolveContextObject(params.context ?? {}, {
      dataModel: surface.dataModel,
    });

    const baseMetadata = params.metadata ? { ...params.metadata } : undefined;
    const metadata = surface.sendDataModel
      ? { ...(baseMetadata ?? {}), dataModel: surface.dataModel }
      : baseMetadata;

    const candidate: RendererToAgentMessage = {
      version: A2UI_PROTOCOL_VERSION,
      action: {
        surfaceId: params.surfaceId,
        sourceComponentId: params.sourceComponentId,
        name: params.name,
        context: resolvedContext,
        timestamp: params.timestamp ?? new Date().toISOString(),
        ...(params.userMessage !== undefined ? { userMessage: params.userMessage } : {}),
        ...(metadata !== undefined ? { metadata } : {}),
      },
    };

    const validated = parseRendererMessage(candidate);
    if (!validated.ok) {
      return validated;
    }
    return { ok: true, message: validated.message };
  }

  private applyChunkToStore(
    targetStore: SurfaceStore,
    rawChunk: unknown,
    index: number,
  ): ProcessStepResult {
    const parsed =
      typeof rawChunk === 'string'
        ? parseAgentMessageJson(rawChunk, this.parserOptions)
        : parseAgentMessage(rawChunk, this.parserOptions);

    if (!parsed.ok) {
      targetStore.recordError(parsed.error);
      return {
        index,
        ok: false,
        errors: [parsed.error],
        errorEnvelopes: [toErrorEnvelope(parsed.error)],
      };
    }

    const applyErrors = targetStore.applyAgentMessage(parsed.message);
    if (applyErrors.length > 0) {
      return {
        index,
        ok: false,
        message: parsed.message,
        errors: applyErrors,
        errorEnvelopes: applyErrors.map(toErrorEnvelope),
      };
    }

    return {
      index,
      ok: true,
      message: parsed.message,
      errors: [],
      errorEnvelopes: [],
    };
  }
}
