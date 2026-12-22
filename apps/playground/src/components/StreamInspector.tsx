import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { MessageDirection, MessageOperation, ProtocolLogEntry } from '../types.js';

export interface StreamInspectorProps {
  readonly entries: readonly ProtocolLogEntry[];
  readonly currentCursor: number;
  readonly onSeek: (cursor: number) => void;
}

type DirectionFilter = 'all' | MessageDirection;

const AUTO_SCROLL_THRESHOLD_PX = 24;

const BADGE_CLASSES: Readonly<Record<MessageOperation, string>> = {
  createSurface: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  updateComponents: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  updateDataModel: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  deleteSurface: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  action: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
  invalid: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

const FILTER_OPTIONS: readonly { readonly value: DirectionFilter; readonly label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'incoming', label: 'Incoming' },
  { value: 'outgoing', label: 'Outgoing' },
];

export function StreamInspector({
  entries,
  currentCursor,
  onSeek,
}: StreamInspectorProps): ReactElement {
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isPinnedToBottomRef = useRef(true);

  const visibleEntries =
    directionFilter === 'all'
      ? entries
      : entries.filter((entry) => (entry.direction ?? 'incoming') === directionFilter);

  const handleScroll = (): void => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isPinnedToBottomRef.current = distanceFromBottom <= AUTO_SCROLL_THRESHOLD_PX;
  };

  useEffect(() => {
    if (visibleEntries.length === 0) {
      isPinnedToBottomRef.current = true;
      return;
    }
    const el = scrollContainerRef.current;
    if (!el || !isPinnedToBottomRef.current) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [visibleEntries]);

  const emptyMessage =
    directionFilter === 'outgoing'
      ? 'No outgoing `renderer_to_agent` actions yet. Adjust a slider or click an action button.'
      : directionFilter === 'incoming'
        ? 'No incoming `agent_to_renderer` frames yet. Step forward or play the stream.'
        : 'No protocol messages yet. Step forward, play the stream, or interact with a surface.';

  return (
    <section
      aria-label="Protocol stream inspector"
      className="flex min-h-0 flex-1 flex-col overflow-hidden border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
            Protocol Stream Inspector
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {visibleEntries.length} messages
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter stream direction"
          className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = directionFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => setDirectionFilter(opt.value)}
                className={`px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div ref={scrollContainerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto p-2">
        {visibleEntries.length === 0 ? (
          <p className="p-3 text-xs text-slate-500 dark:text-slate-400">{emptyMessage}</p>
        ) : (
          <ol className="space-y-2">
            {visibleEntries.map((entry, idx) => {
              const direction: MessageDirection = entry.direction ?? 'incoming';
              const isOutgoing = direction === 'outgoing';
              const isCurrent = entry.frameCursor !== null && entry.frameCursor === currentCursor;
              const badgeStyle = entry.ok ? BADGE_CLASSES[entry.operation] : BADGE_CLASSES.invalid;

              return (
                <li
                  key={`${entry.id}:${idx}`}
                  className={`rounded-lg border p-2.5 text-xs ${
                    isCurrent
                      ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : isOutgoing
                        ? 'border-violet-200 bg-violet-50/50 dark:border-violet-900/70 dark:bg-violet-950/20'
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        title={isOutgoing ? 'renderer_to_agent' : 'agent_to_renderer'}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          isOutgoing
                            ? 'bg-violet-600 text-white dark:bg-violet-500'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {isOutgoing ? 'OUT' : 'IN'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.frameCursor !== null ? `#${entry.frameCursor}` : 'LIVE'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${badgeStyle}`}
                      >
                        {entry.operation}
                      </span>
                      {entry.actionName ? (
                        <span className="font-mono text-[11px] font-semibold text-violet-800 dark:text-violet-200">
                          {entry.actionName}
                        </span>
                      ) : null}
                      {entry.surfaceId ? (
                        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {entry.surfaceId}
                        </span>
                      ) : null}
                      {!entry.ok ? (
                        <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          REJECTED
                        </span>
                      ) : null}
                    </div>

                    {entry.frameCursor !== null ? (
                      <button
                        type="button"
                        onClick={() => onSeek(entry.frameCursor as number)}
                        aria-current={isCurrent ? 'step' : undefined}
                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {isCurrent ? 'Current' : 'Jump'}
                      </button>
                    ) : null}
                  </div>

                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200">
                      Payload JSON
                    </summary>
                    <pre className="mt-1.5 max-h-48 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100">
                      {JSON.stringify(entry.payload, null, 2)}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
