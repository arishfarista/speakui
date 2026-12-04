import { A2UI_PROTOCOL_VERSION, DEFAULT_CATALOG_ID } from '@speakui/core';
import type { FixtureScenario } from '../types.js';

export const tripPlannerFixture: FixtureScenario = {
  id: 'trip-planner',
  title: 'Montreal Weekend Trip Planner',
  description:
    'Interactive travel planning session with streaming markdown, dynamic @path bindings, @accessibility metadata, @checks validation, slider adjustments, hotel filtering, and booking confirmation.',
  protocolVersion: A2UI_PROTOCOL_VERSION,
  tags: ['streaming', 'bindings', 'slider', 'accessibility', 'checks', 'action'],
  frames: [
    {
      kind: 'textChunk',
      id: 'trip-user-prompt',
      role: 'user',
      text: 'Plan a weekend stay in Montreal with flexible hotel options.',
      delayMs: 120,
    },
    {
      kind: 'textChunk',
      id: 'trip-agent-intro',
      role: 'assistant',
      text: 'I am setting up a **Montreal trip planner** where you can tune your nights and nightly budget in real time.',
      delayMs: 180,
    },
    {
      kind: 'agentMessage',
      id: 'trip-create-surface',
      delayMs: 150,
      message: {
        version: '1.0',
        createSurface: {
          surfaceId: 'montreal-trip',
          catalogId: DEFAULT_CATALOG_ID,
          sendDataModel: true,
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'trip-init-data',
      delayMs: 120,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip',
          value: {
            destination: 'Montreal, QC',
            nights: 2,
            budget: 280,
            guestEmail: 'traveler@example.com',
            selectedHotelId: 'hotel-mile-end',
            bookingConfirmed: false,
            hotels: [
              {
                id: 'hotel-old-port',
                name: 'Auberge du Vieux-Port',
                rate: 265,
                neighborhood: 'Old Montreal',
                bookingUrl: 'https://example.com/montreal/auberge-vieux-port',
              },
              {
                id: 'hotel-mile-end',
                name: 'Maison Mile End',
                rate: 210,
                neighborhood: 'Mile End',
                bookingUrl: 'https://example.com/montreal/maison-mile-end',
              },
              {
                id: 'hotel-plateau',
                name: 'Le Plateau Boutique Inn',
                rate: 185,
                neighborhood: 'Plateau-Mont-Royal',
                bookingUrl: 'https://example.com/montreal/plateau-inn',
              },
            ],
          },
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'trip-build-ui',
      delayMs: 220,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'montreal-trip',
          components: [
            {
              id: 'root',
              component: 'Column',
              children: [
                'trip-header',
                'controls-card',
                'email-input',
                'hotels-list',
                'submit-booking-btn',
              ],
            },
            {
              id: 'trip-header',
              component: 'Text',
              variant: 'h2',
              text: {
                '@call': 'formatString',
                args: {
                  value:
                    '${/trip/destination} — ${/trip/nights} nights (up to $${/trip/budget}/night)',
                },
              },
              '@accessibility': {
                label: 'Trip summary heading',
                live: 'polite',
              },
            },
            {
              id: 'controls-card',
              component: 'Card',
              child: 'controls-row',
            },
            {
              id: 'controls-row',
              component: 'Row',
              children: ['nights-slider', 'budget-slider'],
            },
            {
              id: 'nights-slider',
              component: 'Slider',
              label: 'Nights',
              min: 1,
              max: 7,
              value: { '@path': '/trip/nights' },
              '@accessibility': {
                label: 'Number of nights',
                description: 'Adjust stay duration between 1 and 7 nights',
              },
            },
            {
              id: 'budget-slider',
              component: 'Slider',
              label: 'Max nightly budget (USD)',
              min: 120,
              max: 450,
              value: { '@path': '/trip/budget' },
              '@accessibility': {
                label: 'Nightly hotel budget',
                description: 'Filter Montreal hotels by maximum nightly rate',
              },
            },
            {
              id: 'email-input',
              component: 'TextField',
              label: 'Confirmation email',
              value: { '@path': '/trip/guestEmail' },
              '@accessibility': {
                label: 'Guest confirmation email',
                description: 'Required to receive your Montreal booking receipt',
              },
              '@checks': [
                {
                  condition: {
                    '@call': 'regex',
                    args: {
                      value: { '@path': '/trip/guestEmail' },
                      pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
                    },
                  },
                  message: 'Enter a valid email address for booking confirmation.',
                },
              ],
            },
            {
              id: 'hotels-list',
              component: 'List',
              children: {
                componentId: 'hotel-card-template',
                path: '/trip/hotels',
              },
            },
            {
              id: 'hotel-card-template',
              component: 'Card',
              child: 'hotel-row',
            },
            {
              id: 'hotel-row',
              component: 'Row',
              children: ['hotel-title', 'hotel-link'],
            },
            {
              id: 'hotel-title',
              component: 'Text',
              text: {
                '@call': 'formatString',
                args: {
                  value: 'Option #${@index(offset: 1)}',
                },
              },
            },
            {
              id: 'hotel-link',
              component: 'Link',
              label: 'View hotel details',
              url: 'https://example.com/montreal/stays',
            },
            {
              id: 'submit-booking-btn',
              component: 'Button',
              label: 'Confirm Montreal Stay',
              action: {
                name: 'submit_booking',
                context: {
                  destination: { '@path': '/trip/destination' },
                  nights: { '@path': '/trip/nights' },
                  budget: { '@path': '/trip/budget' },
                  guestEmail: { '@path': '/trip/guestEmail' },
                },
              },
              '@accessibility': {
                label: 'Submit Montreal booking',
              },
              '@checks': [
                {
                  condition: {
                    '@call': 'regex',
                    args: {
                      value: { '@path': '/trip/guestEmail' },
                      pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
                    },
                  },
                  message: 'Valid guest email is required before booking.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      kind: 'localDataUpdate',
      id: 'trip-adjust-nights',
      surfaceId: 'montreal-trip',
      path: '/trip/nights',
      value: 4,
      label: 'User adjusts stay duration slider to 4 nights',
      delayMs: 250,
    },
    {
      kind: 'localDataUpdate',
      id: 'trip-adjust-budget',
      surfaceId: 'montreal-trip',
      path: '/trip/budget',
      value: 220,
      label: 'User lowers budget slider to $220/night',
      delayMs: 250,
    },
    {
      kind: 'textChunk',
      id: 'trip-filter-note',
      role: 'assistant',
      text: 'Updated your Montreal search to **4 nights** at **$220/night or less** — showing 2 matching boutique hotels.',
      delayMs: 180,
    },
    {
      kind: 'agentMessage',
      id: 'trip-filter-hotels-data',
      delayMs: 150,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip/hotels',
          value: [
            {
              id: 'hotel-mile-end',
              name: 'Maison Mile End',
              rate: 210,
              neighborhood: 'Mile End',
              bookingUrl: 'https://example.com/montreal/maison-mile-end',
            },
            {
              id: 'hotel-plateau',
              name: 'Le Plateau Boutique Inn',
              rate: 185,
              neighborhood: 'Plateau-Mont-Royal',
              bookingUrl: 'https://example.com/montreal/plateau-inn',
            },
          ],
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'trip-update-filtered-banner',
      delayMs: 160,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'montreal-trip',
          components: [
            {
              id: 'filter-status',
              component: 'Text',
              text: 'Showing 2 Montreal stays under $220/night for 4 nights.',
              '@accessibility': {
                label: 'Hotel filter status',
                live: 'polite',
              },
            },
            {
              id: 'root',
              component: 'Column',
              children: [
                'trip-header',
                'filter-status',
                'controls-card',
                'email-input',
                'hotels-list',
                'submit-booking-btn',
              ],
            },
          ],
        },
      },
    },
    {
      kind: 'clientAction',
      id: 'trip-submit-booking',
      delayMs: 260,
      action: {
        version: '1.0',
        action: {
          surfaceId: 'montreal-trip',
          sourceComponentId: 'submit-booking-btn',
          name: 'submit_booking',
          context: {
            destination: 'Montreal, QC',
            nights: 4,
            budget: 220,
            guestEmail: 'traveler@example.com',
          },
          timestamp: '2026-12-03T17:45:00Z',
          userMessage: 'Confirm Montreal stay for 4 nights under $220/night',
        },
      },
    },
    {
      kind: 'textChunk',
      id: 'trip-confirmed-markdown',
      role: 'assistant',
      text: 'Your Montreal reservation is **confirmed**! Confirmation receipt generated below.',
      delayMs: 160,
    },
    {
      kind: 'agentMessage',
      id: 'trip-confirm-data',
      delayMs: 120,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip/bookingConfirmed',
          value: true,
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'trip-confirm-receipt',
      delayMs: 160,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'montreal-trip',
          components: [
            {
              id: 'receipt-card',
              component: 'Card',
              child: 'receipt-column',
            },
            {
              id: 'receipt-column',
              component: 'Column',
              children: ['receipt-title', 'receipt-details', 'support-link'],
            },
            {
              id: 'receipt-title',
              component: 'Text',
              variant: 'h2',
              text: 'Booking Confirmed: Montreal, QC',
              '@accessibility': {
                label: 'Booking confirmation',
                live: 'assertive',
              },
            },
            {
              id: 'receipt-details',
              component: 'Text',
              text: {
                '@call': 'formatString',
                args: {
                  value:
                    'Reserved ${/trip/nights} nights for ${/trip/guestEmail} (max $${/trip/budget}/night).',
                },
              },
            },
            {
              id: 'support-link',
              component: 'Link',
              label: 'Contact concierge',
              url: 'mailto:concierge@example.com',
            },
            {
              id: 'root',
              component: 'Column',
              children: ['receipt-card'],
            },
          ],
        },
      },
    },
  ],
  branches: [
    {
      id: 'budget-value-tier',
      description:
        'Switches hotel suggestions to value stays when nightly budget drops to $190 or below.',
      when: {
        surfaceId: 'montreal-trip',
        path: '/trip/budget',
        max: 190,
      },
      frames: [
        {
          kind: 'textChunk',
          id: 'branch-value-note',
          role: 'assistant',
          text: 'Budget set to **$190/night or less** — highlighting Le Plateau value stays.',
        },
        {
          kind: 'agentMessage',
          id: 'branch-value-hotels',
          message: {
            version: '1.0',
            updateDataModel: {
              surfaceId: 'montreal-trip',
              path: '/trip/hotels',
              value: [
                {
                  id: 'hotel-plateau',
                  name: 'Le Plateau Boutique Inn',
                  rate: 185,
                  neighborhood: 'Plateau-Mont-Royal',
                  bookingUrl: 'https://example.com/montreal/plateau-inn',
                },
              ],
            },
          },
        },
      ],
    },
    {
      id: 'extended-stay-discount',
      description: 'Adds an extended-stay discount banner when user selects 5 or more nights.',
      when: {
        surfaceId: 'montreal-trip',
        path: '/trip/nights',
        min: 5,
      },
      frames: [
        {
          kind: 'textChunk',
          id: 'branch-extended-note',
          role: 'assistant',
          text: 'Stays of **5+ nights** qualify for a 10% Montreal extended-stay discount.',
        },
      ],
    },
  ],
};
