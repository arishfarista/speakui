import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  A2UI_PROTOCOL_VERSION,
  DEFAULT_CATALOG_ID,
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
  type FilteredMontrealHotel,
  type MontrealHotel,
} from '@speakui/fixtures';
import { ConversationCanvas } from './components/ConversationCanvas.js';
import { DebuggerDrawer } from './components/DebuggerDrawer.js';
import { StreamInspector } from './components/StreamInspector.js';
import { TopNav } from './components/TopNav.js';
import { TransportBar } from './components/TransportBar.js';
import {
  classifyAgentPayload,
  toActionProtocolLogEntry,
  toProtocolLogEntry,
  type ActionLogEntry,
  type DebuggerTab,
  type ProtocolLogEntry,
} from './types.js';

function applyExtendedStayDiscount(
  filteredHotels: readonly FilteredMontrealHotel[],
  matchSummary: string,
  discountApplied: boolean,
  nights: number,
): {
  readonly filteredHotels: readonly FilteredMontrealHotel[];
  readonly matchSummary: string;
} {
  if (!discountApplied || nights < 5) {
    return { filteredHotels, matchSummary };
  }
  return {
    filteredHotels: filteredHotels.map((hotel) => ({
      ...hotel,
      totalPrice: Math.round(hotel.rate * nights * 0.9),
    })),
    matchSummary: `${matchSummary} · 10% extended-stay discount applied`,
  };
}

function buildDiscountOfferUpdate(
  nights: number,
  discountApplied: boolean,
): AgentToRendererMessage {
  if (nights < 5) {
    return {
      version: A2UI_PROTOCOL_VERSION,
      updateComponents: {
        surfaceId: 'montreal-trip',
        components: [
          {
            id: 'root',
            component: 'Column',
            children: [
              'trip-header',
              'controls-card',
              'match-summary',
              'email-input',
              'hotels-list',
            ],
          },
        ],
      },
    };
  }

  return {
    version: A2UI_PROTOCOL_VERSION,
    updateComponents: {
      surfaceId: 'montreal-trip',
      components: [
        {
          id: 'discount-offer',
          component: 'Card',
          child: 'discount-offer-body',
          '@accessibility': {
            label: 'Extended-stay discount offer',
            live: 'polite',
          },
        },
        {
          id: 'discount-offer-body',
          component: 'Row',
          children: discountApplied
            ? ['discount-offer-badge', 'discount-offer-text']
            : ['discount-offer-badge', 'discount-offer-text', 'apply-discount-btn'],
        },
        {
          id: 'discount-offer-badge',
          component: 'Badge',
          text: discountApplied ? '10% Discount Applied' : '10% Extended-Stay Offer',
        },
        {
          id: 'discount-offer-text',
          component: 'Text',
          text: discountApplied
            ? 'Your 10% extended-stay discount is applied to all stay totals below.'
            : 'Stays of 5+ nights qualify for 10% off your Montreal stay.',
        },
        ...(discountApplied
          ? []
          : [
              {
                id: 'apply-discount-btn',
                component: 'Button',
                label: 'Apply 10% Discount',
                action: {
                  name: 'apply_discount',
                  context: {
                    nights,
                    percent: 10,
                  },
                },
              },
            ]),
        {
          id: 'root',
          component: 'Column',
          children: [
            'trip-header',
            'controls-card',
            'discount-offer',
            'match-summary',
            'email-input',
            'hotels-list',
          ],
        },
      ],
    },
  };
}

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
  const [deletedSurfaceIds, setDeletedSurfaceIds] = useState<ReadonlySet<string>>(() => new Set());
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
    setDeletedSurfaceIds(new Set());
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

  const handleAction = useCallback(
    (envelope: RendererToAgentMessage) => {
      const actionName = 'action' in envelope ? envelope.action.name : 'action';
      if (
        'action' in envelope &&
        actionName === 'book_hotel' &&
        !player.store.getSurface('montreal-trip')
      ) {
        return;
      }

      const timestampMs = Date.now();
      setLiveActions((prev) => [
        ...prev,
        {
          id: `live-action-${prev.length}-${timestampMs}`,
          source: 'live',
          envelope,
        },
      ]);

      const outgoingLog = toActionProtocolLogEntry(`out-action-${timestampMs}`, envelope);

      if ('action' in envelope && actionName === 'book_hotel') {
        const ctx = envelope.action.context;
        const hotelId = typeof ctx['hotelId'] === 'string' ? ctx['hotelId'] : null;
        const hotelName =
          typeof ctx['hotelName'] === 'string' ? ctx['hotelName'] : 'Selected Hotel';
        const nights = typeof ctx['nights'] === 'number' ? ctx['nights'] : 3;
        const total = typeof ctx['total'] === 'number' ? ctx['total'] : 0;

        const rawGuestEmail = player.store.getDataAtPath('montreal-trip', '/trip/guestEmail');
        const guestEmail =
          typeof rawGuestEmail === 'string' && rawGuestEmail.length > 0
            ? rawGuestEmail
            : 'traveler@example.com';

        const rawHotels = player.store.getDataAtPath('montreal-trip', '/trip/hotels');
        const hotels = Array.isArray(rawHotels)
          ? (rawHotels as readonly MontrealHotel[])
          : MONTREAL_HOTELS;
        const matchedHotel =
          hotelId !== null ? hotels.find((hotel) => hotel.id === hotelId) : undefined;

        const deleteTripMsg: AgentToRendererMessage = {
          version: A2UI_PROTOCOL_VERSION,
          deleteSurface: {
            surfaceId: 'montreal-trip',
          },
        };

        const receiptComponents: Record<string, unknown>[] = [
          {
            id: 'root',
            component: 'Card',
            child: 'receipt-body',
            '@accessibility': {
              label: 'Booking confirmation receipt',
              live: 'assertive',
            },
          },
          {
            id: 'receipt-body',
            component: 'Column',
            children: [
              'receipt-badges',
              ...(matchedHotel ? ['receipt-image'] : []),
              'receipt-title',
              'receipt-summary',
              'receipt-email',
              ...(matchedHotel ? ['receipt-link'] : []),
            ],
          },
          {
            id: 'receipt-badges',
            component: 'Row',
            children: matchedHotel
              ? ['receipt-confirmed-badge', 'receipt-neighborhood']
              : ['receipt-confirmed-badge'],
          },
          {
            id: 'receipt-confirmed-badge',
            component: 'Badge',
            text: 'Booking Confirmed',
          },
          ...(matchedHotel
            ? [
                {
                  id: 'receipt-neighborhood',
                  component: 'Badge',
                  text: matchedHotel.neighborhood,
                },
                {
                  id: 'receipt-image',
                  component: 'Image',
                  url: matchedHotel.imageUrl,
                  alt: matchedHotel.imageAlt,
                },
              ]
            : []),
          {
            id: 'receipt-title',
            component: 'Text',
            variant: 'h3',
            text: `${hotelName} — Montreal, QC`,
          },
          {
            id: 'receipt-summary',
            component: 'Text',
            text: `Reserved for ${nights} ${nights === 1 ? 'night' : 'nights'} · Total $${total}.`,
          },
          {
            id: 'receipt-email',
            component: 'Text',
            text: `Confirmation details sent to ${guestEmail}.`,
          },
          ...(matchedHotel
            ? [
                {
                  id: 'receipt-link',
                  component: 'Link',
                  label: 'View hotel details',
                  url: matchedHotel.bookingUrl,
                },
              ]
            : []),
        ];

        const createReceiptMsg: AgentToRendererMessage = {
          version: A2UI_PROTOCOL_VERSION,
          createSurface: {
            surfaceId: 'montreal-booking-receipt',
            catalogId: DEFAULT_CATALOG_ID,
            dataModel: {
              booking: {
                hotelId,
                hotelName,
                nights,
                total,
                guestEmail,
                confirmed: true,
              },
            },
            components: receiptComponents as Extract<
              AgentToRendererMessage,
              { createSurface: unknown }
            >['createSurface']['components'],
          },
        };

        const confirmMessages: readonly AgentToRendererMessage[] = [
          deleteTripMsg,
          createReceiptMsg,
        ];

        const logsToAdd: ProtocolLogEntry[] = [];
        for (let i = 0; i < confirmMessages.length; i += 1) {
          const msg = confirmMessages[i];
          if (!msg) continue;
          player.store.applyAgentMessage(msg);
          const info = classifyAgentPayload(msg);
          logsToAdd.push({
            id: `sim-booking-${timestampMs}-${i}`,
            frameCursor: null,
            direction: 'incoming',
            operation: info.operation,
            surfaceId: info.surfaceId,
            payload: msg,
            ok: true,
            errors: [],
            injected: true,
          });
        }
        setDeletedSurfaceIds((prev) => new Set(prev).add('montreal-trip'));
        setInjectedLogs((prev) => [...prev, outgoingLog, ...logsToAdd]);
        setExtraFeed((prev) => {
          let next = reduceConversationFeed(prev, {
            kind: 'agentMessage',
            id: `surface:montreal-booking-receipt:${timestampMs}`,
            message: createReceiptMsg,
          });
          next = reduceConversationFeed(next, {
            kind: 'textChunk',
            id: `booking-confirm-${timestampMs}`,
            role: 'assistant',
            text: `Booking confirmed for **${hotelName}** (${nights} ${nights === 1 ? 'night' : 'nights'}, **$${total}** total)! The hotel picker surface was closed with \`deleteSurface\`.`,
          });
          return next;
        });
      } else if ('action' in envelope && actionName === 'apply_discount') {
        const rawHotels = player.store.getDataAtPath('montreal-trip', '/trip/hotels');
        const hotels = Array.isArray(rawHotels)
          ? (rawHotels as readonly MontrealHotel[])
          : MONTREAL_HOTELS;
        const rawNights = player.store.getDataAtPath('montreal-trip', '/trip/nights');
        const rawBudget = player.store.getDataAtPath('montreal-trip', '/trip/budget');
        const nights = typeof rawNights === 'number' ? rawNights : 5;
        const budget = typeof rawBudget === 'number' ? rawBudget : 220;

        const base = computeFilteredMontrealHotels(hotels, nights, budget);
        const discounted = applyExtendedStayDiscount(
          base.filteredHotels,
          base.matchSummary,
          true,
          nights,
        );

        const discountMessages: readonly AgentToRendererMessage[] = [
          {
            version: A2UI_PROTOCOL_VERSION,
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/discountApplied',
              value: true,
            },
          },
          {
            version: A2UI_PROTOCOL_VERSION,
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/filteredHotels',
              value: discounted.filteredHotels,
            },
          },
          {
            version: A2UI_PROTOCOL_VERSION,
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/matchSummary',
              value: discounted.matchSummary,
            },
          },
          buildDiscountOfferUpdate(nights, true),
        ];

        const logsToAdd: ProtocolLogEntry[] = [];
        for (let i = 0; i < discountMessages.length; i += 1) {
          const msg = discountMessages[i];
          if (!msg) continue;
          player.store.applyAgentMessage(msg);
          const info = classifyAgentPayload(msg);
          logsToAdd.push({
            id: `sim-discount-${timestampMs}-${i}`,
            frameCursor: null,
            direction: 'incoming',
            operation: info.operation,
            surfaceId: info.surfaceId,
            payload: msg,
            ok: true,
            errors: [],
            injected: true,
          });
        }
        setInjectedLogs((prev) => [...prev, outgoingLog, ...logsToAdd]);
        setExtraFeed((prev) =>
          reduceConversationFeed(prev, {
            kind: 'textChunk',
            id: `discount-applied-${timestampMs}`,
            role: 'assistant',
            text: 'Applied the **10% extended-stay discount** to all matching Montreal stays.',
          }),
        );
      } else {
        setInjectedLogs((prev) => [...prev, outgoingLog]);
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
      const prevDiscountApplied =
        player.store.getDataAtPath('montreal-trip', '/trip/discountApplied') === true;
      const nextDiscountApplied = nights >= 5 ? prevDiscountApplied : false;

      const base = computeFilteredMontrealHotels(hotels, nights, budget);
      const { filteredHotels, matchSummary } = applyExtendedStayDiscount(
        base.filteredHotels,
        base.matchSummary,
        nextDiscountApplied,
        nights,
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

      const discountResetMsg: AgentToRendererMessage | undefined =
        prevDiscountApplied && !nextDiscountApplied
          ? {
              version: A2UI_PROTOCOL_VERSION,
              updateDataModel: {
                surfaceId: 'montreal-trip',
                path: '/trip/discountApplied',
                value: false,
              },
            }
          : undefined;

      const tripSurface = player.store.getSurface('montreal-trip');
      const hasDiscountOffer = tripSurface?.components.has('discount-offer') ?? false;
      const rootNode = tripSurface?.components.get('root');
      const rootHasDiscountOffer =
        Array.isArray(rootNode?.['children']) && rootNode['children'].includes('discount-offer');
      const shouldShowDiscountOffer = nights >= 5 && (!hasDiscountOffer || !rootHasDiscountOffer);
      const shouldHideDiscountOffer = nights < 5 && rootHasDiscountOffer;
      const discountOfferMsg =
        shouldShowDiscountOffer || shouldHideDiscountOffer
          ? buildDiscountOfferUpdate(nights, nextDiscountApplied)
          : undefined;

      if (discountResetMsg) {
        player.store.applyAgentMessage(discountResetMsg);
      }
      player.store.applyAgentMessage(filterMsg);
      player.store.applyAgentMessage(summaryMsg);
      if (discountOfferMsg) {
        player.store.applyAgentMessage(discountOfferMsg);
      }

      const logTimestamp = Date.now();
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
      setInjectedLogs((prev) => [
        ...prev,
        toActionProtocolLogEntry(
          `sim-filter-out-${prev.length + 1}-${logTimestamp}`,
          filterActionEnvelope,
        ),
        {
          id: `sim-filter-${prev.length + 1}-${logTimestamp}`,
          frameCursor: null,
          direction: 'incoming',
          operation: 'updateDataModel',
          surfaceId: 'montreal-trip',
          payload: filterMsg,
          ok: true,
          errors: [],
          injected: true,
        },
        ...(discountOfferMsg
          ? [
              {
                id: `sim-discount-offer-${prev.length + 1}-${logTimestamp}`,
                frameCursor: null,
                direction: 'incoming' as const,
                operation: 'updateComponents' as const,
                surfaceId: 'montreal-trip',
                payload: discountOfferMsg,
                ok: true,
                errors: [],
                injected: true,
              },
            ]
          : []),
      ]);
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
  const feed: readonly ConversationFeedItem[] = [
    ...player
      .getFeed()
      .filter((item) => !(item.kind === 'surface' && deletedSurfaceIds.has(item.surfaceId))),
    ...extraFeed,
  ];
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
