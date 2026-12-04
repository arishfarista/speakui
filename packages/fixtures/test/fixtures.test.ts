import { describe, expect, it } from 'vitest';
import {
  A2UI_PROTOCOL_VERSION,
  evaluateChecks,
  parseAgentMessage,
  parseRendererMessage,
  resolveDynamicString,
  StreamProcessor,
} from '@speakui/core';
import {
  chaosSessionFixture,
  expenseReportFixture,
  FIXTURE_SCENARIOS,
  FixturePlayer,
  getFixtureById,
  tripPlannerFixture,
  type ReplayScheduler,
} from '../src/index.js';

describe('Recorded A2UI v1.0 fixture catalog', () => {
  it('exposes trip-planner, expense-report, and chaos-session with v1.0 metadata', () => {
    expect(FIXTURE_SCENARIOS.map((s) => s.id)).toEqual([
      'trip-planner',
      'expense-report',
      'chaos-session',
    ]);
    for (const scenario of FIXTURE_SCENARIOS) {
      expect(scenario.protocolVersion).toBe(A2UI_PROTOCOL_VERSION);
      expect(scenario.title.length).toBeGreaterThan(0);
      expect(scenario.description.length).toBeGreaterThan(0);
      expect(scenario.tags.length).toBeGreaterThan(0);
      expect(getFixtureById(scenario.id)).toBe(scenario);
    }
  });

  it('validates all frames and branches in trip-planner and expense-report against @speakui/core schemas', () => {
    for (const scenario of [tripPlannerFixture, expenseReportFixture]) {
      const allFrames = [...scenario.frames, ...(scenario.branches ?? []).flatMap((b) => b.frames)];
      for (const frame of allFrames) {
        if (frame.kind === 'agentMessage') {
          const res = parseAgentMessage(frame.message);
          expect(res.ok, `${scenario.id}:${frame.id} failed schema validation`).toBe(true);
        } else if (frame.kind === 'clientAction') {
          const res = parseRendererMessage(frame.action);
          expect(res.ok, `${scenario.id}:${frame.id} failed action validation`).toBe(true);
        }
      }
    }
  });
});

describe('trip-planner end-to-end replay', () => {
  it('replays markdown, bindings, slider updates, hotel filtering, and booking confirmation', () => {
    const player = new FixturePlayer();
    const results = player.load(tripPlannerFixture, { initialCursor: 'end' });

    expect(results.every((r) => r.ok)).toBe(true);
    expect(player.getErrorEnvelopes()).toHaveLength(0);
    expect(player.getNarrative().length).toBeGreaterThanOrEqual(4);

    const surface = player.store.getSurface('montreal-trip');
    expect(surface).toBeDefined();
    expect(player.store.getDataAtPath('montreal-trip', '/trip/nights')).toBe(4);
    expect(player.store.getDataAtPath('montreal-trip', '/trip/budget')).toBe(220);
    expect(player.store.getDataAtPath('montreal-trip', '/trip/bookingConfirmed')).toBe(true);
    expect(surface?.components.has('receipt-card')).toBe(true);

    const actions = player.getActions();
    expect(actions).toHaveLength(1);
    const firstAction = actions[0];
    expect(firstAction && 'action' in firstAction ? firstAction.action.name : undefined).toBe(
      'submit_booking',
    );
  });

  it('triggers budget-value-tier conditional branch when user drops budget slider to <= 190', () => {
    const player = new FixturePlayer();
    player.load(tripPlannerFixture);

    // Advance past build UI frame (index 5)
    player.seekTo(5);
    player.store.setDataAtPath('montreal-trip', '/trip/budget', 185);

    const matched = player.evaluateBranches();
    expect(matched.map((b) => b.id)).toContain('budget-value-tier');

    expect(player.applyBranch('budget-value-tier')).toBe(true);
    const hotels = player.store.getDataAtPath('montreal-trip', '/trip/hotels') as unknown[];
    expect(hotels).toHaveLength(1);
  });
});

describe('expense-report end-to-end replay', () => {
  it('instantiates single-message surface, passes @checks, and approves expenses', () => {
    const player = new FixturePlayer();
    const results = player.load(expenseReportFixture);
    expect(results.every((r) => r.ok)).toBe(true);

    // Step 1: textChunk, Step 2: single-message createSurface
    player.seekTo(2);
    const initialSurface = player.store.getSurface('expense-approval');
    expect(initialSurface).toBeDefined();
    expect(initialSurface?.components.size).toBeGreaterThan(5);

    // Seek to end after category, amount, attestation, and approve_expenses
    player.seekTo(player.getLength());
    const finalSurface = player.store.getSurface('expense-approval');
    expect(player.store.getDataAtPath('expense-approval', '/report/status')).toBe('approved');

    const approveBtn = finalSurface?.components.get('approve-btn');
    const checks = evaluateChecks(approveBtn?.['@checks'] ?? [], {
      dataModel: finalSurface?.dataModel ?? {},
    });
    expect(checks.valid).toBe(true);

    const headerNode = finalSurface?.components.get('expense-heading');
    const headerText = resolveDynamicString(headerNode?.['text'] as string, {
      dataModel: finalSurface?.dataModel ?? {},
    });
    expect(headerText).toBe('Report EXP-2041 — Maya Lin ($425.50)');

    const branches = player.evaluateBranches({ actionName: 'approve_expenses' });
    expect(branches.map((b) => b.id)).toContain('approval-receipt-banner');
    expect(player.applyBranch('approval-receipt-banner')).toBe(true);
    expect(player.store.getSurface('expense-approval')?.components.has('approval-banner')).toBe(
      true,
    );
  });
});

describe('chaos-session resilience & StreamProcessor parity', () => {
  it('records structured errors for invalid frames and recovers mid-stream without throwing', () => {
    const player = new FixturePlayer();
    const results = player.load(chaosSessionFixture, { initialCursor: 'end' });

    const failedIds = results.filter((r) => !r.ok).map((r) => r.frame.id);
    expect(failedIds).toEqual([
      'chaos-out-of-order-data',
      'chaos-legacy-theme',
      'chaos-unsafe-js-url',
      'chaos-malformed-path',
    ]);

    const errorCodes = results.flatMap((r) => r.errors.map((e) => e.code));
    expect(errorCodes).toEqual([
      'SURFACE_NOT_FOUND',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
      'VALIDATION_FAILED',
    ]);

    // Verify StreamProcessor from @speakui/core also processes agentMessage frames without throwing
    const processor = new StreamProcessor();
    const agentMessages = chaosSessionFixture.frames
      .filter((f) => f.kind === 'agentMessage')
      .map((f) => f.message);
    const procResults = processor.loadStream(agentMessages, { initialCursor: 'end' });
    expect(procResults.filter((r) => !r.ok)).toHaveLength(4);

    // Valid surface remains intact and recovered
    const surface = player.store.getSurface('resilient-surface');
    expect(surface).toBeDefined();
    expect(player.store.getDataAtPath('resilient-surface', '/status')).toBe('recovered');
    expect(processor.store.getDataAtPath('resilient-surface', '/status')).toBe('recovered');
    expect(player.store.getSurface('legacy-themed-surface')).toBeUndefined();
  });

  it('supports play, pause, setSpeed, stepBackward, and reset deterministically', () => {
    const scheduled: Array<{ callback: () => void; delayMs: number }> = [];
    const scheduler: ReplayScheduler = {
      schedule: (callback, delayMs) => {
        const task = { callback, delayMs };
        scheduled.push(task);
        return task;
      },
      cancel: () => {},
    };

    const player = new FixturePlayer({ scheduler });
    player.load(expenseReportFixture);
    player.setSpeed(2);
    player.play();

    expect(player.isPlaying()).toBe(true);
    expect(scheduled.length).toBe(1);
    expect(scheduled[0]?.delayMs).toBe(70);

    scheduled[0]?.callback();
    expect(player.getCursor()).toBe(1);

    player.pause();
    expect(player.isPlaying()).toBe(false);

    player.stepForward();
    expect(player.getCursor()).toBe(2);
    expect(player.store.getSurface('expense-approval')).toBeDefined();

    player.stepBackward();
    expect(player.getCursor()).toBe(1);
    expect(player.store.getSurface('expense-approval')).toBeUndefined();

    player.reset();
    expect(player.getCursor()).toBe(0);
  });
});
