import {
  parseAgentMessage,
  parseRendererMessage,
  SurfaceStore,
  toErrorEnvelope,
  type A2UIError,
  type AgentToRendererMessage,
  type RendererToAgentMessage,
  type StoreSnapshot,
} from '@speakui/core';
import { reduceConversationFeed, type ConversationFeedItem } from './feed.js';
import type {
  BranchCondition,
  ConditionalBranch,
  FixtureFrame,
  FixtureScenario,
  TextChunkFrame,
} from './types.js';

export interface ReplayScheduler {
  readonly schedule: (callback: () => void, delayMs: number) => unknown;
  readonly cancel: (handle: unknown) => void;
}

export interface ReplayFrameResult {
  readonly index: number;
  readonly frame: FixtureFrame;
  readonly ok: boolean;
  readonly errors: readonly A2UIError[];
  readonly errorEnvelopes: readonly RendererToAgentMessage[];
}

interface ReplayTimelineEntry {
  readonly cursor: number;
  readonly snapshot: StoreSnapshot;
  readonly feed: readonly ConversationFeedItem[];
  readonly narrative: readonly TextChunkFrame[];
  readonly actions: readonly RendererToAgentMessage[];
  readonly errorEnvelopes: readonly RendererToAgentMessage[];
  readonly result?: ReplayFrameResult;
}

export interface FixturePlayerOptions {
  readonly store?: SurfaceStore;
  readonly scheduler?: ReplayScheduler;
}

export interface LoadFixtureOptions {
  readonly initialCursor?: 'start' | 'end';
}

const EMPTY_SNAPSHOT: StoreSnapshot = {
  surfaces: new Map(),
  globalErrors: [],
};

const DEFAULT_STEP_DELAY_MS = 600;

function createDefaultScheduler(): ReplayScheduler | undefined {
  const setTimer = Reflect.get(globalThis, 'setTimeout') as unknown;
  const clearTimer = Reflect.get(globalThis, 'clearTimeout') as unknown;
  if (typeof setTimer !== 'function' || typeof clearTimer !== 'function') {
    return undefined;
  }
  return {
    schedule: (cb, ms) => (setTimer as (fn: () => void, delay: number) => unknown)(cb, ms),
    cancel: (handle) => {
      (clearTimer as (id: unknown) => void)(handle);
    },
  };
}

/**
 * Deterministic replay transport for A2UI v1.0 fixture scenarios with
 * timeline scrubbing, playback speed control, and conditional branch evaluation.
 */
export class FixturePlayer {
  public readonly store: SurfaceStore;
  private readonly scheduler: ReplayScheduler | undefined;
  private readonly listeners = new Set<() => void>();

  private scenario: FixtureScenario | undefined;
  private timeline: ReplayTimelineEntry[] = [
    {
      cursor: 0,
      snapshot: EMPTY_SNAPSHOT,
      feed: [],
      narrative: [],
      actions: [],
      errorEnvelopes: [],
    },
  ];
  private cursor = 0;
  private playing = false;
  private speed = 1;
  private timerHandle: unknown;

  constructor(options?: FixturePlayerOptions) {
    this.store = options?.store ?? new SurfaceStore();
    this.scheduler = options?.scheduler ?? createDefaultScheduler();
  }

  /**
   * Loads a fixture scenario and precomputes deterministic snapshots for all frames.
   */
  public load(
    scenario: FixtureScenario,
    options?: LoadFixtureOptions,
  ): readonly ReplayFrameResult[] {
    this.pause();
    this.scenario = scenario;

    const scratchStore = new SurfaceStore();
    const entries: ReplayTimelineEntry[] = [
      {
        cursor: 0,
        snapshot: EMPTY_SNAPSHOT,
        feed: [],
        narrative: [],
        actions: [],
        errorEnvelopes: [],
      },
    ];
    const results: ReplayFrameResult[] = [];

    let feed: readonly ConversationFeedItem[] = [];
    let narrative: readonly TextChunkFrame[] = [];
    let actions: readonly RendererToAgentMessage[] = [];
    let errorEnvelopes: readonly RendererToAgentMessage[] = [];

    for (let i = 0; i < scenario.frames.length; i += 1) {
      const frame = scenario.frames[i];
      if (!frame) {
        continue;
      }
      const outcome = this.applyFrameToStore(scratchStore, frame, i);
      results.push(outcome.result);
      feed = advanceFeed(feed, outcome);
      if (outcome.textChunk) {
        narrative = [...narrative, outcome.textChunk];
      }
      if (outcome.action) {
        actions = [...actions, outcome.action];
      }
      if (outcome.result.errorEnvelopes.length > 0) {
        errorEnvelopes = [...errorEnvelopes, ...outcome.result.errorEnvelopes];
      }
      entries.push({
        cursor: i + 1,
        snapshot: scratchStore.getSnapshot(),
        feed,
        narrative,
        actions,
        errorEnvelopes,
        result: outcome.result,
      });
    }

    this.timeline = entries;
    const target = options?.initialCursor === 'end' ? entries.length - 1 : 0;
    this.seekTo(target);
    return results;
  }

  public stepForward(): number {
    return this.seekTo(this.cursor + 1);
  }

  public stepBackward(): number {
    return this.seekTo(this.cursor - 1);
  }

  public seekTo(index: number): number {
    const maxIndex = this.timeline.length - 1;
    const clamped = Number.isFinite(index) ? Math.max(0, Math.min(maxIndex, Math.trunc(index))) : 0;
    const entry = this.timeline[clamped];
    if (!entry) {
      return this.cursor;
    }
    this.cursor = clamped;
    this.store.restoreSnapshot(entry.snapshot);
    if (this.cursor >= maxIndex && this.playing) {
      this.pause();
    } else {
      this.notifyListeners();
    }
    return this.cursor;
  }

  public reset(): number {
    this.pause();
    return this.seekTo(0);
  }

  public play(): void {
    if (this.playing || this.cursor >= this.timeline.length - 1) {
      return;
    }
    this.playing = true;
    this.notifyListeners();
    this.scheduleNextTick();
  }

  public pause(): void {
    if (this.timerHandle !== undefined && this.scheduler) {
      this.scheduler.cancel(this.timerHandle);
      this.timerHandle = undefined;
    }
    if (this.playing) {
      this.playing = false;
      this.notifyListeners();
    }
  }

  public setSpeed(multiplier: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      return;
    }
    this.speed = multiplier;
    if (this.playing) {
      if (this.timerHandle !== undefined && this.scheduler) {
        this.scheduler.cancel(this.timerHandle);
        this.timerHandle = undefined;
      }
      this.scheduleNextTick();
    }
    this.notifyListeners();
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getSpeed(): number {
    return this.speed;
  }

  public getCursor(): number {
    return this.cursor;
  }

  public getLength(): number {
    return this.timeline.length - 1;
  }

  public getScenario(): FixtureScenario | undefined {
    return this.scenario;
  }

  public getFrameResults(): readonly ReplayFrameResult[] {
    const out: ReplayFrameResult[] = [];
    for (let i = 1; i < this.timeline.length; i += 1) {
      const res = this.timeline[i]?.result;
      if (res) {
        out.push(res);
      }
    }
    return out;
  }

  public getFeed(): readonly ConversationFeedItem[] {
    return this.timeline[this.cursor]?.feed ?? [];
  }

  public getNarrative(): readonly TextChunkFrame[] {
    return this.timeline[this.cursor]?.narrative ?? [];
  }

  public getActions(): readonly RendererToAgentMessage[] {
    return this.timeline[this.cursor]?.actions ?? [];
  }

  public getErrorEnvelopes(): readonly RendererToAgentMessage[] {
    return this.timeline[this.cursor]?.errorEnvelopes ?? [];
  }

  /**
   * Evaluates scenario conditional branches against the current surface data models or an action name.
   */
  public evaluateBranches(context?: {
    readonly actionName?: string;
  }): readonly ConditionalBranch[] {
    const branches = this.scenario?.branches ?? [];
    return branches.filter((branch) => this.matchesCondition(branch.when, context?.actionName));
  }

  /**
   * Applies a conditional branch's frames to the live store and appends them to the timeline.
   */
  public applyBranch(branchId: string): boolean {
    const branch = this.scenario?.branches?.find((b) => b.id === branchId);
    if (!branch) {
      return false;
    }

    const currentEntry = this.timeline[this.cursor];
    if (!currentEntry) {
      return false;
    }

    let feed = currentEntry.feed;
    let narrative = currentEntry.narrative;
    let actions = currentEntry.actions;
    let errorEnvelopes = currentEntry.errorEnvelopes;
    const baseTimeline = this.timeline.slice(0, this.cursor + 1);

    for (let i = 0; i < branch.frames.length; i += 1) {
      const frame = branch.frames[i];
      if (!frame) {
        continue;
      }
      const nextIndex = baseTimeline.length - 1;
      const outcome = this.applyFrameToStore(this.store, frame, nextIndex);
      feed = advanceFeed(feed, outcome);
      if (outcome.textChunk) {
        narrative = [...narrative, outcome.textChunk];
      }
      if (outcome.action) {
        actions = [...actions, outcome.action];
      }
      if (outcome.result.errorEnvelopes.length > 0) {
        errorEnvelopes = [...errorEnvelopes, ...outcome.result.errorEnvelopes];
      }
      baseTimeline.push({
        cursor: baseTimeline.length,
        snapshot: this.store.getSnapshot(),
        feed,
        narrative,
        actions,
        errorEnvelopes,
        result: outcome.result,
      });
    }

    this.timeline = baseTimeline;
    this.cursor = baseTimeline.length - 1;
    this.notifyListeners();
    return true;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private scheduleNextTick(): void {
    if (!this.playing || !this.scheduler) {
      return;
    }
    const nextEntry = this.timeline[this.cursor + 1];
    if (!nextEntry) {
      this.pause();
      return;
    }
    const baseDelay = nextEntry.result?.frame.delayMs ?? DEFAULT_STEP_DELAY_MS;
    const scaledDelay = Math.max(1, Math.round(baseDelay / this.speed));
    this.timerHandle = this.scheduler.schedule(() => {
      this.timerHandle = undefined;
      if (!this.playing) {
        return;
      }
      this.stepForward();
      if (this.playing && this.cursor < this.timeline.length - 1) {
        this.scheduleNextTick();
      }
    }, scaledDelay);
  }

  private matchesCondition(when: BranchCondition, actionName?: string): boolean {
    if (when.actionName !== undefined && when.actionName !== actionName) {
      return false;
    }
    if (when.path === undefined) {
      return when.actionName !== undefined;
    }
    const val = this.store.getDataAtPath(when.surfaceId, when.path);
    if (when.equals !== undefined && !Object.is(val, when.equals)) {
      return false;
    }
    if (when.min !== undefined && (typeof val !== 'number' || val < when.min)) {
      return false;
    }
    if (when.max !== undefined && (typeof val !== 'number' || val > when.max)) {
      return false;
    }
    return true;
  }

  private applyFrameToStore(
    targetStore: SurfaceStore,
    frame: FixtureFrame,
    index: number,
  ): {
    readonly result: ReplayFrameResult;
    readonly textChunk?: TextChunkFrame;
    readonly appliedMessage?: AgentToRendererMessage;
    readonly action?: RendererToAgentMessage;
  } {
    if (frame.kind === 'textChunk') {
      return {
        textChunk: frame,
        result: {
          index,
          frame,
          ok: true,
          errors: [],
          errorEnvelopes: [],
        },
      };
    }

    if (frame.kind === 'localDataUpdate') {
      const updated = targetStore.setDataAtPath(frame.surfaceId, frame.path, frame.value);
      if (!updated) {
        const err: A2UIError = {
          code: 'SURFACE_NOT_FOUND',
          surfaceId: frame.surfaceId,
          path: frame.path,
          message: `Cannot apply localDataUpdate to unknown or invalid path "${frame.path}" on surface "${frame.surfaceId}"`,
        };
        targetStore.recordError(err);
        return {
          result: {
            index,
            frame,
            ok: false,
            errors: [err],
            errorEnvelopes: [toErrorEnvelope(err)],
          },
        };
      }
      return {
        result: {
          index,
          frame,
          ok: true,
          errors: [],
          errorEnvelopes: [],
        },
      };
    }

    if (frame.kind === 'clientAction') {
      const parsedAction = parseRendererMessage(frame.action);
      if (!parsedAction.ok) {
        targetStore.recordError(parsedAction.error);
        return {
          result: {
            index,
            frame,
            ok: false,
            errors: [parsedAction.error],
            errorEnvelopes: [toErrorEnvelope(parsedAction.error)],
          },
        };
      }
      return {
        action: parsedAction.message,
        result: {
          index,
          frame,
          ok: true,
          errors: [],
          errorEnvelopes: [],
        },
      };
    }

    // frame.kind === 'agentMessage'
    const parsed = parseAgentMessage(frame.message);
    if (!parsed.ok) {
      targetStore.recordError(parsed.error);
      return {
        result: {
          index,
          frame,
          ok: false,
          errors: [parsed.error],
          errorEnvelopes: [toErrorEnvelope(parsed.error)],
        },
      };
    }

    const applyErrors = targetStore.applyAgentMessage(parsed.message);
    if (applyErrors.length > 0) {
      return {
        result: {
          index,
          frame,
          ok: false,
          errors: applyErrors,
          errorEnvelopes: applyErrors.map(toErrorEnvelope),
        },
      };
    }

    return {
      appliedMessage: parsed.message,
      result: {
        index,
        frame,
        ok: true,
        errors: [],
        errorEnvelopes: [],
      },
    };
  }

  private notifyListeners(): void {
    for (const listener of Array.from(this.listeners)) {
      listener();
    }
  }
}

function advanceFeed(
  feed: readonly ConversationFeedItem[],
  outcome: {
    readonly result: ReplayFrameResult;
    readonly textChunk?: TextChunkFrame;
    readonly appliedMessage?: AgentToRendererMessage;
  },
): readonly ConversationFeedItem[] {
  if (outcome.textChunk) {
    return reduceConversationFeed(feed, {
      kind: 'textChunk',
      id: outcome.textChunk.id,
      role: outcome.textChunk.role,
      text: outcome.textChunk.text,
      append: outcome.textChunk.append,
    });
  }
  if (outcome.result.ok && outcome.appliedMessage) {
    return reduceConversationFeed(feed, {
      kind: 'agentMessage',
      message: outcome.appliedMessage,
      id: `surface:${outcome.result.frame.id}`,
    });
  }
  return feed;
}
