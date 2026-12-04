import { useMemo, useState, type KeyboardEvent, type ReactElement } from 'react';
import { isPlainRecord, type RendererToAgentMessage, type SurfaceState } from '@speakui/core';
import type { ActionLogEntry, DebuggerTab } from '../types.js';

export interface DebuggerDrawerProps {
  readonly activeTab: DebuggerTab;
  readonly onTabChange: (tab: DebuggerTab) => void;
  readonly surfaces: readonly SurfaceState[];
  readonly actions: readonly ActionLogEntry[];
  readonly errors: readonly RendererToAgentMessage[];
}

function filterDataByQuery(value: unknown, query: string, currentPath: string): unknown {
  if (query.length === 0) {
    return value;
  }
  const lowerQuery = query.toLowerCase();
  if (currentPath.toLowerCase().includes(lowerQuery)) {
    return value;
  }
  if (Array.isArray(value)) {
    const matched = value
      .map((item, idx) => filterDataByQuery(item, query, `${currentPath}/${idx}`))
      .filter((item) => item !== undefined);
    return matched.length > 0 ? matched : undefined;
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    let hasMatch = false;
    for (const key of Object.keys(value)) {
      const childPath = currentPath === '/' ? `/${key}` : `${currentPath}/${key}`;
      const childMatch = filterDataByQuery(value[key], query, childPath);
      if (childMatch !== undefined) {
        out[key] = childMatch;
        hasMatch = true;
      }
    }
    return hasMatch ? out : undefined;
  }
  if (String(value).toLowerCase().includes(lowerQuery)) {
    return value;
  }
  return undefined;
}

const TABS: readonly { readonly id: DebuggerTab; readonly label: string }[] = [
  { id: 'data', label: 'Data Model' },
  { id: 'actions', label: 'Action Log' },
  { id: 'errors', label: 'Errors' },
];

export function DebuggerDrawer({
  activeTab,
  onTabChange,
  surfaces,
  actions,
  errors,
}: DebuggerDrawerProps): ReactElement {
  const [selectedSurfaceId, setSelectedSurfaceId] = useState<string>('');
  const [filterQuery, setFilterQuery] = useState('');

  const activeSurface = useMemo(() => {
    if (surfaces.length === 0) {
      return undefined;
    }
    return surfaces.find((s) => s.surfaceId === selectedSurfaceId) ?? surfaces[0];
  }, [surfaces, selectedSurfaceId]);

  const filteredDataModel = useMemo(() => {
    if (!activeSurface) {
      return undefined;
    }
    return filterDataByQuery(activeSurface.dataModel, filterQuery.trim(), '/');
  }, [activeSurface, filterQuery]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.key === 'ArrowRight') {
      const next = TABS[(index + 1) % TABS.length];
      if (next) onTabChange(next.id);
    } else if (event.key === 'ArrowLeft') {
      const prev = TABS[(index - 1 + TABS.length) % TABS.length];
      if (prev) onTabChange(prev.id);
    }
  };

  return (
    <section
      aria-label="Debugger drawer"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-900"
    >
      <div
        role="tablist"
        aria-label="Debugger views"
        className="flex items-center gap-1 border-b border-slate-200 px-3 pt-2 dark:border-slate-800"
      >
        {TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          const badgeCount =
            tab.id === 'actions' ? actions.length : tab.id === 'errors' ? errors.length : null;

          return (
            <button
              key={tab.id}
              id={`debugger-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`debugger-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-1.5 text-xs font-semibold transition ${
                isSelected
                  ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {badgeCount !== null ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    tab.id === 'errors' && badgeCount > 0
                      ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
                      : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {badgeCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeTab === 'data' ? (
        <div
          id="debugger-panel-data"
          role="tabpanel"
          aria-labelledby="debugger-tab-data"
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {surfaces.length > 1 ? (
              <>
                <label htmlFor="data-surface-select" className="sr-only">
                  Inspect surface data model
                </label>
                <select
                  id="data-surface-select"
                  value={activeSurface?.surfaceId ?? ''}
                  onChange={(e) => setSelectedSurfaceId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {surfaces.map((s) => (
                    <option key={s.surfaceId} value={s.surfaceId}>
                      {s.surfaceId}
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            <label htmlFor="data-model-filter" className="sr-only">
              Filter data model paths or values
            </label>
            <input
              id="data-model-filter"
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter paths or values (e.g. nights, budget)..."
              className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex-1 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
            {!activeSurface ? (
              <p className="text-slate-400">No active surface initialized.</p>
            ) : filteredDataModel === undefined ? (
              <p className="text-slate-400">No keys matched &ldquo;{filterQuery}&rdquo;.</p>
            ) : (
              <pre className="m-0">{JSON.stringify(filteredDataModel, null, 2)}</pre>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === 'actions' ? (
        <div
          id="debugger-panel-actions"
          role="tabpanel"
          aria-labelledby="debugger-tab-actions"
          className="flex-1 overflow-y-auto p-3"
        >
          {actions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No `renderer_to_agent` actions emitted yet. Interact with a surface button or replay a
              client action step.
            </p>
          ) : (
            <ol className="space-y-2">
              {actions.map((entry) => {
                const payload = 'action' in entry.envelope ? entry.envelope.action : undefined;
                return (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200">
                          {payload?.name ?? 'action'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {payload?.sourceComponentId}
                        </span>
                      </div>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {entry.source}
                      </span>
                    </div>
                    <pre className="mt-2 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100">
                      {JSON.stringify(entry.envelope, null, 2)}
                    </pre>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}

      {activeTab === 'errors' ? (
        <div
          id="debugger-panel-errors"
          role="tabpanel"
          aria-labelledby="debugger-tab-errors"
          className="flex-1 overflow-y-auto p-3"
        >
          {errors.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No validation or component boundary errors recorded.
            </p>
          ) : (
            <ol className="space-y-2">
              {errors.map((envelope, idx) => {
                const err = 'error' in envelope ? envelope.error : undefined;
                return (
                  <li
                    key={`${err?.code ?? 'err'}:${idx}`}
                    className="rounded-lg border border-red-200 bg-red-50/70 p-2.5 text-xs text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {err?.code ?? 'ERROR'}
                      </span>
                      {err?.surfaceId ? (
                        <span className="font-mono text-[11px]">surface: {err.surfaceId}</span>
                      ) : null}
                      {err?.path ? (
                        <span className="font-mono text-[11px] opacity-80">{err.path}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 font-medium">{err?.message}</p>
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-[11px] opacity-80">
                        Error envelope JSON
                      </summary>
                      <pre className="mt-1 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100">
                        {JSON.stringify(envelope, null, 2)}
                      </pre>
                    </details>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}
    </section>
  );
}
