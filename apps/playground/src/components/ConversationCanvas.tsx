import { useState, type FormEvent, type ReactElement } from 'react';
import type { RendererToAgentMessage, SurfaceStore } from '@speakui/core';
import type { ConditionalBranch, TextChunkFrame } from '@speakui/fixtures';
import { A2UISurface, AgentMarkdownStream } from '@speakui/react';
import type { ExtraNarrativeEntry } from '../types.js';

export interface ConversationCanvasProps {
  readonly store: SurfaceStore;
  readonly surfaceIds: readonly string[];
  readonly narrative: readonly TextChunkFrame[];
  readonly extraNarrative: readonly ExtraNarrativeEntry[];
  readonly isPlaying: boolean;
  readonly cursor: number;
  readonly length: number;
  readonly chaosMode: boolean;
  readonly availableBranches: readonly ConditionalBranch[];
  readonly onApplyBranch: (branchId: string) => void;
  readonly onAction: (envelope: RendererToAgentMessage) => void;
  readonly onError: (envelope: RendererToAgentMessage) => void;
  readonly onSubmitPrompt: (text: string) => void;
  readonly onStepForward: () => void;
  readonly onPlay: () => void;
}

export function ConversationCanvas({
  store,
  surfaceIds,
  narrative,
  extraNarrative,
  isPlaying,
  cursor,
  length,
  chaosMode,
  availableBranches,
  onApplyBranch,
  onAction,
  onError,
  onSubmitPrompt,
  onStepForward,
  onPlay,
}: ConversationCanvasProps): ReactElement {
  const [promptInput, setPromptInput] = useState('');

  const statusText = isPlaying
    ? `Streaming frame ${cursor} of ${length}${chaosMode ? ' (Chaos Mode active)' : ''}`
    : cursor === 0
      ? `Ready to replay (${length} frames). Press Play or Step Forward to begin.`
      : cursor >= length
        ? `Stream complete at frame ${cursor} of ${length}. Interactive controls ready.`
        : `Paused at frame ${cursor} of ${length}. Awaiting user interaction or next step.`;

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmed = promptInput.trim();
    if (trimmed.length === 0 || isPlaying) {
      return;
    }
    onSubmitPrompt(trimmed);
    setPromptInput('');
  };

  return (
    <section
      aria-label="Live preview and conversation canvas"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950"
    >
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white/80 px-4 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300"
      >
        <span>{statusText}</span>
        {chaosMode ? (
          <span className="rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
            Chaos Mode
          </span>
        ) : null}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {cursor === 0 && narrative.length === 0 && surfaceIds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Timeline is at frame 0.
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Replay this A2UI v1.0 stream step-by-step or jump to any frame in the Stream
              Inspector.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={onPlay}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Play Stream
              </button>
              <button
                type="button"
                onClick={onStepForward}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Step Forward
              </button>
            </div>
          </div>
        ) : null}

        {narrative.map((chunk, idx) =>
          chunk.role === 'user' ? (
            <div
              key={chunk.id}
              className="ml-auto max-w-xl rounded-xl bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-xs"
            >
              {chunk.text}
            </div>
          ) : (
            <div
              key={chunk.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <AgentMarkdownStream
                content={chunk.text}
                isStreaming={isPlaying && idx === narrative.length - 1}
                label={`Agent message ${idx + 1}`}
              />
            </div>
          ),
        )}

        {surfaceIds.map((surfaceId) => (
          <div
            key={surfaceId}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                surface: {surfaceId}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Live A2UI Surface</span>
            </div>
            <A2UISurface
              surfaceId={surfaceId}
              store={store}
              onAction={onAction}
              onError={onError}
            />
          </div>
        ))}

        {availableBranches.length > 0 ? (
          <div
            role="region"
            aria-label="Matched conditional branches"
            className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-900 dark:bg-indigo-950/50"
          >
            <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
              Conditional branch matches current surface state:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {availableBranches.map((branch) => (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => onApplyBranch(branch.id)}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Apply {branch.id}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {extraNarrative.map((entry) =>
          entry.role === 'user' ? (
            <div
              key={entry.id}
              className="ml-auto max-w-xl rounded-xl bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-xs"
            >
              {entry.text}
            </div>
          ) : (
            <div
              key={entry.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <AgentMarkdownStream content={entry.text} isStreaming={false} />
            </div>
          ),
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
      >
        <label htmlFor="simulated-prompt" className="sr-only">
          Simulated follow-up prompt
        </label>
        <input
          id="simulated-prompt"
          type="text"
          value={promptInput}
          disabled={isPlaying}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder={
            isPlaying
              ? 'Disabled while agent stream is playing...'
              : 'Send a simulated follow-up prompt (offline)...'
          }
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-900"
        />
        <button
          type="submit"
          disabled={isPlaying || promptInput.trim().length === 0}
          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}
