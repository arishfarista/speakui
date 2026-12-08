import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  A2UI_PROTOCOL_VERSION,
  parseAgentMessage,
  toErrorEnvelope,
  type AgentToRendererMessage,
  type RendererToAgentMessage,
} from '@speakui/core';
import {
  computeFilteredMontrealHotels,
  FIXTURE_SCENARIOS,
  FixturePlayer,
  getFixtureById,
  MONTREAL_HOTELS,
  reduceConversationFeed,
  type ConversationFeedItem,
  type MontrealHotel,
} from '@speakui/fixtures';
import { ConversationCanvas } from './components/ConversationCanvas.js';
import { DebuggerDrawer } from './components/DebuggerDrawer.js';
import { StreamInspector } from './components/StreamInspector.js';
import { TopNav } from './components/TopNav.js';
import { TransportBar } from './components/TransportBar.js';
import {
  classifyAgentPayload,
  toProtocolLogEntry,
  type ActionLogEntry,
  type DebuggerTab,
  type ProtocolLogEntry,
} from './types.js';

const CHAOS_PROBES: readonly Record<string, unknown>[] = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'chaos-injected-themed',
      theme: { primaryColor: '#ef4444' },
    },
  },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: 'montreal-trip',
      components: [
        {
          id: 'injected-bad-link',
          component: 'Link',
          label: 'Malicious link',
          url: 'javascript:alert(1)',
        },
      ],
    },
  },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: 'montreal-trip',
      components: [
        {
          id: 'injected-bad-path',
          component: 'Text',
          text: { '@path': 'missing-leading-slash' },
        },
      ],
    },
  },
  {
    version: '1.0',
    updateDataModel: {
      surfaceId: 'non-existent-surface',
      path: '/ping',
      value: true,
    },
  },
];

export function App(): ReactElement {
  const [player] = useState<FixturePlayer>(() => {
    const instance = new FixturePlayer();
    const initial = FIXTURE_SCENARIOS[0];
    if (initial) {
      instance.load(initial);
    }
    return instance;
  });

  const [, setRevision] = useState(0);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    () => FIXTURE_SCENARIOS[0]?.id ?? 'trip-planner',
  );
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeTab, setActiveTab] = useState<DebuggerTab>('data');
  const [chaosMode, setChaosMode] = useState(false);
  const [chaosProbeIndex, setChaosProbeIndex] = useState(0);

  const [liveActions, setLiveActions] = useState<readonly ActionLogEntry[]>([]);
  const [liveBoundaryErrors, setLiveBoundaryErrors] = useState<readonly RendererToAgentMessage[]>(
    [],
  );
  const [injectedLogs, setInjectedLogs] = useState<readonly ProtocolLogEntry[]>([]);
  const [injectedErrors, setInjectedErrors] = useState<readonly RendererToAgentMessage[]>([]);
  const [extraFeed, setExtraFeed] = useState<readonly ConversationFeedItem[]>([]);
  const [appliedBranches, setAppliedBranches] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const bump = (): void => {
      setRevision((r) => r + 1);
    };
    const unsubPlayer = player.subscribe(bump);
    const unsubStore = player.store.subscribe(bump);
    return () => {
      unsubPlayer();
      unsubStore();
    };
  }, [player]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const resetTransientLogs = useCallback(() => {
    setLiveActions([]);
    setLiveBoundaryErrors([]);
    setInjectedLogs([]);
    setInjectedErrors([]);
    setExtraFeed([]);
    setAppliedBranches(new Set());
  }, []);

  const handleSelectScenario = useCallback(
    (scenarioId: string) => {
      const scenario = getFixtureById(scenarioId);
      if (!scenario) {
        return;
      }
      setSelectedScenarioId(scenarioId);
      resetTransientLogs();
      player.load(scenario);
    },
    [player, resetTransientLogs],
  );

  const handleReset = useCallback(() => {
    const scenario = getFixtureById(selectedScenarioId);
    resetTransientLogs();
    if (scenario) {
      player.load(scenario);
    } else {
      player.reset();
    }
  }, [player, resetTransientLogs, selectedScenarioId]);

  const handleApplyBranch = useCallback(
    (branchId: string) => {
      if (appliedBranches.has(branchId)) {
        return;
      }
      const ok = player.applyBranch(branchId);
      if (ok) {
        setAppliedBranches((prev) => new Set(prev).add(branchId));
      }
    },
    [appliedBranches, player],
  );

  const handleAction = useCallback(
    (envelope: RendererToAgentMessage) => {
      const actionName = 'action' in envelope ? envelope.action.name : 'action';
      setLiveActions((prev) => [
        ...prev,
        {
          id: `live-action-${prev.length}-${Date.now()}`,
          source: 'live',
          envelope,
        },
      ]);

      if ('action' in envelope && actionName === 'book_hotel') {
        if (player.store.getDataAtPath('montreal-trip', '/trip/bookingConfirmed') === true) {
          return;
        }
        const ctx = envelope.action.context;
        const hotelId = typeof ctx['hotelId'] === 'string' ? ctx['hotelId'] : null;
        const hotelName =
          typeof ctx['hotelName'] === 'string' ? ctx['hotelName'] : 'Selected Hotel';
        const nights = typeof ctx['nights'] === 'number' ? ctx['nights'] : 3;
        const total = typeof ctx['total'] === 'number' ? ctx['total'] : 0;

        const confirmMessages: readonly AgentToRendererMessage[] = [
          {
            version: A2UI_PROTOCOL_VERSION,
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/selectedHotelId',
              value: hotelId,
            },
          },
          {
            version: A2UI_PROTOCOL_VERSION,
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/bookingConfirmed',
              value: true,
            },
          },
          {
            version: A2UI_PROTOCOL_VERSION,
            updateComponents: {
              surfaceId: 'montreal-trip',
              components: [
                {
                  id: 'booking-receipt',
                  component: 'Card',
                  child: 'booking-receipt-body',
                  '@accessibility': {
                    label: 'Booking confirmation receipt',
                    live: 'assertive',
                  },
                },
                {
                  id: 'booking-receipt-body',
                  component: 'Column',
                  children: [
                    'booking-receipt-badge',
                    'booking-receipt-title',
                    'booking-receipt-summary',
                  ],
                },
                {
                  id: 'booking-receipt-badge',
                  component: 'Badge',
                  text: 'Booking Confirmed',
                },
                {
                  id: 'booking-receipt-title',
                  component: 'Text',
                  variant: 'h3',
                  text: `${hotelName} — Montreal, QC`,
                },
                {
                  id: 'booking-receipt-summary',
                  component: 'Text',
                  text: `Reserved for ${nights} nights · Total $${total}. Confirmation details sent to your email.`,
                },
                {
                  id: 'root',
                  component: 'Column',
                  children: [
                    'booking-receipt',
                    'trip-header',
                    'controls-card',
                    'match-summary',
                    'email-input',
                    'hotels-list',
                  ],
                },
              ],
            },
          },
        ];

        const logsToAdd: ProtocolLogEntry[] = [];
        for (let i = 0; i < confirmMessages.length; i += 1) {
          const msg = confirmMessages[i];
          if (!msg) continue;
          player.store.applyAgentMessage(msg);
          const info = classifyAgentPayload(msg);
          logsToAdd.push({
            id: `sim-booking-${Date.now()}-${i}`,
            frameCursor: null,
            operation: info.operation,
            surfaceId: info.surfaceId,
            payload: msg,
            ok: true,
            errors: [],
            injected: true,
          });
        }
        setInjectedLogs((prev) => [...prev, ...logsToAdd]);
        setExtraFeed((prev) =>
          reduceConversationFeed(prev, {
            kind: 'textChunk',
            id: `booking-confirm-${Date.now()}`,
            role: 'assistant',
            text: `Booking confirmed for **${hotelName}** (${nights} nights, **$${total}** total)! Your confirmation banner is now displayed on the surface.`,
          }),
        );
      }

      const matched = player
        .evaluateBranches({ actionName })
        .filter((b) => b.when.actionName === actionName && !appliedBranches.has(b.id));
      for (const branch of matched) {
        player.applyBranch(branch.id);
        setAppliedBranches((prev) => new Set(prev).add(branch.id));
      }
    },
    [appliedBranches, player],
  );

  const handleDataChange = useCallback(
    (surfaceId: string, path: string, value: unknown) => {
      if (surfaceId !== 'montreal-trip') {
        return;
      }
      if (path !== '/trip/budget' && path !== '/trip/nights') {
        return;
      }

      const rawHotels = player.store.getDataAtPath('montreal-trip', '/trip/hotels');
      const hotels = Array.isArray(rawHotels)
        ? (rawHotels as readonly MontrealHotel[])
        : MONTREAL_HOTELS;

      const rawNights =
        path === '/trip/nights'
          ? value
          : player.store.getDataAtPath('montreal-trip', '/trip/nights');
      const rawBudget =
        path === '/trip/budget'
          ? value
          : player.store.getDataAtPath('montreal-trip', '/trip/budget');

      const nights = typeof rawNights === 'number' ? rawNights : 3;
      const budget = typeof rawBudget === 'number' ? rawBudget : 220;
      const { filteredHotels, matchSummary } = computeFilteredMontrealHotels(
        hotels,
        nights,
        budget,
      );

      const filterMsg: AgentToRendererMessage = {
        version: A2UI_PROTOCOL_VERSION,
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip/filteredHotels',
          value: filteredHotels,
        },
      };
      const summaryMsg: AgentToRendererMessage = {
        version: A2UI_PROTOCOL_VERSION,
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip/matchSummary',
          value: matchSummary,
        },
      };

      player.store.applyAgentMessage(filterMsg);
      player.store.applyAgentMessage(summaryMsg);

      const logTimestamp = Date.now();
      setInjectedLogs((prev) => [
        ...prev,
        {
          id: `sim-filter-${prev.length + 1}-${logTimestamp}`,
          frameCursor: null,
          operation: 'updateDataModel',
          surfaceId: 'montreal-trip',
          payload: filterMsg,
          ok: true,
          errors: [],
          injected: true,
        },
      ]);

      const filterActionEnvelope: RendererToAgentMessage = {
        version: A2UI_PROTOCOL_VERSION,
        action: {
          surfaceId: 'montreal-trip',
          sourceComponentId: path === '/trip/budget' ? 'budget-slider' : 'nights-slider',
          name: 'filter_hotels',
          context: {
            budget,
            nights,
            matchCount: filteredHotels.length,
          },
          timestamp: new Date().toISOString(),
        },
      };
      setLiveActions((prev) => [
        ...prev,
        {
          id: `sim-filter-action-${prev.length + 1}-${logTimestamp}`,
          source: 'live',
          envelope: filterActionEnvelope,
        },
      ]);
    },
    [player],
  );

  const handleError = useCallback((envelope: RendererToAgentMessage) => {
    setLiveBoundaryErrors((prev) => [...prev, envelope]);
  }, []);

  const handleInjectMalformed = useCallback(() => {
    const probe = CHAOS_PROBES[chaosProbeIndex % CHAOS_PROBES.length];
    setChaosProbeIndex((i) => i + 1);
    if (!probe) {
      return;
    }

    const parsed = parseAgentMessage(probe);
    const info = classifyAgentPayload(probe);
    if (!parsed.ok) {
      player.store.recordError(parsed.error);
      const env = toErrorEnvelope(parsed.error);
      setInjectedErrors((prev) => [...prev, env]);
      setInjectedLogs((prev) => [
        ...prev,
        {
          id: `chaos-probe-${prev.length + 1}`,
          frameCursor: null,
          operation: info.operation,
          surfaceId: info.surfaceId,
          payload: probe,
          ok: false,
          errors: [parsed.error],
          injected: true,
        },
      ]);
      return;
    }

    const applyErrors = player.store.applyAgentMessage(parsed.message);
    if (applyErrors.length > 0) {
      const envs = applyErrors.map(toErrorEnvelope);
      setInjectedErrors((prev) => [...prev, ...envs]);
      setInjectedLogs((prev) => [
        ...prev,
        {
          id: `chaos-probe-${prev.length + 1}`,
          frameCursor: null,
          operation: info.operation,
          surfaceId: info.surfaceId,
          payload: probe,
          ok: false,
          errors: applyErrors,
          injected: true,
        },
      ]);
    }
  }, [chaosProbeIndex, player]);

  const handleToggleChaosMode = useCallback(() => {
    setChaosMode((prev) => {
      const next = !prev;
      if (next && injectedErrors.length === 0) {
        handleInjectMalformed();
      }
      return next;
    });
  }, [handleInjectMalformed, injectedErrors.length]);

  const handleSubmitPrompt = useCallback(
    (promptText: string) => {
      const userId = `prompt-user-${extraFeed.length + 1}`;
      const surfacesList = Array.from(player.store.getSurfaces().values());
      const activeIds = surfacesList.map((s) => s.surfaceId);
      const matchedBranches = player.evaluateBranches().filter((b) => !appliedBranches.has(b.id));

      let replyText =
        activeIds.length > 0
          ? `Offline workbench received **"${promptText}"**. Active surface(s): \`${activeIds.join(', ')}\`. Adjust controls above or inspect the Data Model tab.`
          : `Offline workbench received **"${promptText}"**. Step forward or play the stream to initialize a surface.`;

      if (matchedBranches.length > 0) {
        const firstBranch = matchedBranches[0];
        if (firstBranch) {
          player.applyBranch(firstBranch.id);
          setAppliedBranches((prev) => new Set(prev).add(firstBranch.id));
          replyText = `Applied matching branch **\`${firstBranch.id}\`**: ${firstBranch.description}`;
        }
      }

      setExtraFeed((prev) => {
        let next = reduceConversationFeed(prev, {
          kind: 'textChunk',
          id: userId,
          role: 'user',
          text: promptText,
        });
        next = reduceConversationFeed(next, {
          kind: 'textChunk',
          id: `${userId}-reply`,
          role: 'assistant',
          text: replyText,
        });
        return next;
      });
    },
    [appliedBranches, extraFeed.length, player],
  );

  const cursor = player.getCursor();
  const length = player.getLength();
  const isPlaying = player.isPlaying();
  const speed = player.getSpeed();
  const feed: readonly ConversationFeedItem[] = [...player.getFeed(), ...extraFeed];
  const surfaces = Array.from(player.store.getSurfaces().values());

  const protocolEntries = useMemo(() => {
    const results = player.getFrameResults();
    const visible: ProtocolLogEntry[] = [];
    for (let i = 0; i < cursor && i < results.length; i += 1) {
      const res = results[i];
      if (res && res.frame.kind === 'agentMessage') {
        visible.push(toProtocolLogEntry(res.frame, i + 1, res.ok, res.errors));
      }
    }
    return [...visible, ...injectedLogs];
  }, [cursor, injectedLogs, player]);

  const allActions: readonly ActionLogEntry[] = [
    ...player.getActions().map((envelope, idx) => ({
      id: `recorded-action-${idx}`,
      source: 'recorded' as const,
      envelope,
    })),
    ...liveActions,
  ];

  const allErrors: readonly RendererToAgentMessage[] = [
    ...player.getErrorEnvelopes(),
    ...injectedErrors,
    ...liveBoundaryErrors,
  ];

  const availableBranches = player
    .evaluateBranches()
    .filter((b) => b.when.path !== undefined && !appliedBranches.has(b.id));

  return (
    <div className="flex h-screen flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopNav
        scenarios={FIXTURE_SCENARIOS}
        selectedScenarioId={selectedScenarioId}
        onSelectScenario={handleSelectScenario}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onReset={handleReset}
      />

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <div className="flex min-h-0 flex-col border-b border-slate-200 lg:col-span-7 lg:border-b-0 lg:border-r dark:border-slate-800">
          <ConversationCanvas
            store={player.store}
            feed={feed}
            isPlaying={isPlaying}
            speed={speed}
            cursor={cursor}
            length={length}
            chaosMode={chaosMode}
            availableBranches={availableBranches}
            onApplyBranch={handleApplyBranch}
            onAction={handleAction}
            onError={handleError}
            onDataChange={handleDataChange}
            onSubmitPrompt={handleSubmitPrompt}
            onStepForward={() => player.stepForward()}
            onPlay={() => player.play()}
          />
        </div>

        <aside
          aria-label="Protocol and state inspectors"
          className="flex min-h-0 flex-col lg:col-span-5"
        >
          <StreamInspector
            entries={protocolEntries}
            currentCursor={cursor}
            onSeek={(target) => player.seekTo(target)}
          />
          <DebuggerDrawer
            activeTab={activeTab}
            onTabChange={setActiveTab}
            surfaces={surfaces}
            actions={allActions}
            errors={allErrors}
          />
        </aside>
      </main>

      <TransportBar
        isPlaying={isPlaying}
        cursor={cursor}
        length={length}
        speed={speed}
        chaosMode={chaosMode}
        onPlayPause={() => (isPlaying ? player.pause() : player.play())}
        onStepBackward={() => player.stepBackward()}
        onStepForward={() => player.stepForward()}
        onSeek={(target) => player.seekTo(target)}
        onSpeedChange={(nextSpeed) => player.setSpeed(nextSpeed)}
        onToggleChaosMode={handleToggleChaosMode}
        onInjectMalformed={handleInjectMalformed}
      />
    </div>
  );
}
