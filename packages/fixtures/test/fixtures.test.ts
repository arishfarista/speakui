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
  computeFilteredMontrealHotels,
  expenseReportFixture,
  FIXTURE_SCENARIOS,
  FixturePlayer,
  getFixtureById,
  MONTREAL_HOTELS,
  projectConversationFeed,
  reduceConversationFeed,
  tripPlannerFixture,
  type FixtureScenario,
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
  it('streams up to the interactive checkpoint with 3 filtered Montreal hotels and pauses for user input', () => {
    const player = new FixturePlayer();
    const results = player.load(tripPlannerFixture, { initialCursor: 'end' });

    expect(results.every((r) => r.ok)).toBe(true);
    expect(player.getErrorEnvelopes()).toHaveLength(0);
    expect(player.getNarrative()).toHaveLength(2);
    expect(player.getActions()).toHaveLength(0);

    const surface = player.store.getSurface('montreal-trip');
    expect(surface).toBeDefined();
    expect(player.store.getDataAtPath('montreal-trip', '/trip/nights')).toBe(3);
    expect(player.store.getDataAtPath('montreal-trip', '/trip/budget')).toBe(220);
    expect(player.store.getDataAtPath('montreal-trip', '/trip/bookingConfirmed')).toBe(false);
    expect(player.store.getDataAtPath('montreal-trip', '/trip/selectedHotelId')).toBeNull();
    expect(player.store.getDataAtPath('montreal-trip', '/trip/matchSummary')).toBe(
      'Showing 3 Montreal stays under $220/night for 3 nights',
    );

    const allHotels = player.store.getDataAtPath('montreal-trip', '/trip/hotels') as unknown[];
    const filteredHotels = player.store.getDataAtPath(
      'montreal-trip',
      '/trip/filteredHotels',
    ) as Array<{ name: string; totalPrice: number; imageUrl: string }>;
    expect(allHotels).toHaveLength(4);
    expect(filteredHotels).toHaveLength(3);
    expect(filteredHotels.map((h) => h.name)).toEqual([
      'Le Petit Plateau Inn',
      'Hôtel Vieux-Port',
      'Maison Mile End',
    ]);
    expect(filteredHotels.map((h) => h.totalPrice)).toEqual([435, 525, 630]);
    for (const hotel of filteredHotels) {
      expect(hotel.imageUrl.startsWith('https://')).toBe(true);
    }
  });

  it('recomputes filteredHotels, totalPrice, and matchSummary dynamically as budget/nights change', () => {
    const under190 = computeFilteredMontrealHotels(MONTREAL_HOTELS, 4, 190);
    expect(under190.filteredHotels.map((h) => h.name)).toEqual([
      'Le Petit Plateau Inn',
      'Hôtel Vieux-Port',
    ]);
    expect(under190.filteredHotels.map((h) => h.totalPrice)).toEqual([580, 700]);
    expect(under190.matchSummary).toBe('Showing 2 Montreal stays under $190/night for 4 nights');

    const under280 = computeFilteredMontrealHotels(MONTREAL_HOTELS, 2, 280);
    expect(under280.filteredHotels).toHaveLength(4);
  });

  it('triggers budget-value-tier conditional branch when user drops budget slider to <= 190', () => {
    const player = new FixturePlayer();
    player.load(tripPlannerFixture);

    player.seekTo(5);
    player.store.setDataAtPath('montreal-trip', '/trip/budget', 185);

    const matched = player.evaluateBranches();
    expect(matched.map((b) => b.id)).toContain('budget-value-tier');
    expect(player.applyBranch('budget-value-tier')).toBe(true);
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
    player.setSpeed(0.25);
    player.play();
    expect(scheduled[0]?.delayMs).toBe(2800);

    player.setSpeed(2);
    expect(player.isPlaying()).toBe(true);
    expect(scheduled.length).toBe(2);
    expect(scheduled[1]?.delayMs).toBe(350);

    scheduled[1]?.callback();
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
    expect(player.getFeed()).toEqual([]);
  });
});

describe('ConversationFeedItem chronological projection', () => {
  it('preserves interleaved text -> surface -> text arrival order and merges text deltas', () => {
    const feed = projectConversationFeed([
      { kind: 'textChunk', id: 'delta-1', role: 'assistant', text: 'Hello ' },
      { kind: 'textChunk', id: 'delta-1', role: 'assistant', text: 'Montreal!', append: true },
      {
        kind: 'agentMessage',
        message: {
          version: '1.0',
          createSurface: { surfaceId: 's-interleaved' },
        },
      },
      {
        kind: 'agentMessage',
        message: {
          version: '1.0',
          updateComponents: {
            surfaceId: 's-interleaved',
            components: [{ id: 'root', component: 'Text', text: 'Hi' }],
          },
        },
      },
      { kind: 'textChunk', id: 'follow-up', role: 'assistant', text: 'After surface text.' },
    ]);

    expect(feed).toEqual([
      { kind: 'text', id: 'delta-1', role: 'assistant', text: 'Hello Montreal!' },
      { kind: 'surface', id: 'surface:s-interleaved', surfaceId: 's-interleaved' },
      { kind: 'text', id: 'follow-up', role: 'assistant', text: 'After surface text.' },
    ]);
  });

  it('supports surface-first order and removes deleted surfaces without stale slots', () => {
    let feed = projectConversationFeed([
      {
        kind: 'agentMessage',
        message: { version: '1.0', createSurface: { surfaceId: 'first-surface' } },
      },
      { kind: 'textChunk', id: 'after-1', role: 'assistant', text: 'Rendered below surface.' },
      {
        kind: 'agentMessage',
        message: { version: '1.0', createSurface: { surfaceId: 'second-surface' } },
      },
    ]);

    expect(feed.map((item) => item.kind)).toEqual(['surface', 'text', 'surface']);

    feed = reduceConversationFeed(feed, {
      kind: 'agentMessage',
      message: { version: '1.0', deleteSurface: { surfaceId: 'first-surface' } },
    });

    expect(feed).toEqual([
      { kind: 'text', id: 'after-1', role: 'assistant', text: 'Rendered below surface.' },
      { kind: 'surface', id: 'surface:second-surface', surfaceId: 'second-surface' },
    ]);
  });

  it('updates FixturePlayer.getFeed() deterministically across seekTo and deleteSurface', () => {
    const scenario: FixtureScenario = {
      id: 'feed-order-test',
      title: 'Feed Order Test',
      description: 'Tests surface-first ordering and seekTo feed restoration',
      protocolVersion: '1.0',
      tags: ['test'],
      frames: [
        {
          kind: 'agentMessage',
          id: 'create-1',
          message: { version: '1.0', createSurface: { surfaceId: 'alpha' } },
        },
        {
          kind: 'textChunk',
          id: 'mid-text',
          role: 'assistant',
          text: 'Between surfaces',
        },
        {
          kind: 'agentMessage',
          id: 'delete-1',
          message: { version: '1.0', deleteSurface: { surfaceId: 'alpha' } },
        },
      ],
    };

    const player = new FixturePlayer();
    player.load(scenario);

    expect(player.getFeed()).toEqual([]);

    player.seekTo(2);
    expect(player.getFeed()).toEqual([
      { kind: 'surface', id: 'surface:create-1', surfaceId: 'alpha' },
      { kind: 'text', id: 'mid-text', role: 'assistant', text: 'Between surfaces' },
    ]);

    player.seekTo(3);
    expect(player.getFeed()).toEqual([
      { kind: 'text', id: 'mid-text', role: 'assistant', text: 'Between surfaces' },
    ]);

    player.seekTo(1);
    expect(player.getFeed()).toEqual([
      { kind: 'surface', id: 'surface:create-1', surfaceId: 'alpha' },
    ]);
  });
});
