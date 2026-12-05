import type { ReactElement } from 'react';

export interface TransportBarProps {
  readonly isPlaying: boolean;
  readonly cursor: number;
  readonly length: number;
  readonly speed: number;
  readonly chaosMode: boolean;
  readonly onPlayPause: () => void;
  readonly onStepBackward: () => void;
  readonly onStepForward: () => void;
  readonly onSeek: (index: number) => void;
  readonly onSpeedChange: (speed: number) => void;
  readonly onToggleChaosMode: () => void;
  readonly onInjectMalformed: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4] as const;

export function TransportBar({
  isPlaying,
  cursor,
  length,
  speed,
  chaosMode,
  onPlayPause,
  onStepBackward,
  onStepForward,
  onSeek,
  onSpeedChange,
  onToggleChaosMode,
  onInjectMalformed,
}: TransportBarProps): ReactElement {
  return (
    <footer
      aria-label="Stream replay transport controls"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onStepBackward}
          disabled={cursor <= 0}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Step Back
        </button>

        <button
          type="button"
          onClick={onPlayPause}
          aria-pressed={isPlaying}
          disabled={!isPlaying && cursor >= length}
          className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPlaying ? 'Pause' : 'Play'}
        </button>

        <button
          type="button"
          onClick={onStepForward}
          disabled={cursor >= length}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Step Forward
        </button>
      </div>

      <div className="flex min-w-56 flex-1 items-center gap-3">
        <label htmlFor="timeline-scrubber" className="sr-only">
          Timeline scrubber
        </label>
        <input
          id="timeline-scrubber"
          type="range"
          min={0}
          max={Math.max(0, length)}
          value={cursor}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="w-full accent-indigo-600"
        />
        <span className="shrink-0 font-mono text-xs text-slate-700 dark:text-slate-300">
          Frame {cursor} / {length}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="playback-speed"
          className="text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          Speed
        </label>
        <select
          id="playback-speed"
          value={speed}
          onChange={(e) => onSpeedChange(Number(e.target.value))}
          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          {SPEED_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}x
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleChaosMode}
          aria-pressed={chaosMode}
          className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaosMode
              ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-700'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          Chaos Mode: {chaosMode ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          onClick={onInjectMalformed}
          className="rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
        >
          Inject Malformed Frame
        </button>
      </div>
    </footer>
  );
}
