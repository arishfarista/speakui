import type { ReactElement } from 'react';
import { A2UI_PROTOCOL_VERSION } from '@speakui/core';
import type { FixtureScenario } from '@speakui/fixtures';

export interface TopNavProps {
  readonly scenarios: readonly FixtureScenario[];
  readonly selectedScenarioId: string;
  readonly onSelectScenario: (id: string) => void;
  readonly theme: 'light' | 'dark';
  readonly onToggleTheme: () => void;
  readonly onReset: () => void;
}

export function TopNav({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  theme,
  onToggleTheme,
  onReset,
}: TopNavProps): ReactElement {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
          speakUI
        </h1>
        <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
          A2UI v{A2UI_PROTOCOL_VERSION}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label
            htmlFor="scenario-select"
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Scenario
          </label>
          <select
            id="scenario-select"
            value={selectedScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {scenarios.map((scenario) => (
              <option key={scenario.id} value={scenario.id}>
                {scenario.title} ({scenario.id})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-pressed={theme === 'dark'}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>

        <button
          type="button"
          onClick={onReset}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Reset
        </button>
      </div>
    </header>
  );
}
