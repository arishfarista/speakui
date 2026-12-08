import { A2UI_PROTOCOL_VERSION, DEFAULT_CATALOG_ID } from '@speakui/core';
import type { FixtureScenario } from '../types.js';

export interface MontrealHotel {
  readonly id: string;
  readonly name: string;
  readonly neighborhood: string;
  readonly rate: number;
  readonly rating: number;
  readonly summary: string;
  readonly bookingUrl: string;
  readonly imageUrl: string;
  readonly imageAlt: string;
}

export interface FilteredMontrealHotel extends MontrealHotel {
  readonly totalPrice: number;
}

export const MONTREAL_HOTELS: readonly MontrealHotel[] = [
  {
    id: 'le-petit-plateau',
    name: 'Le Petit Plateau Inn',
    neighborhood: 'Plateau-Mont-Royal',
    rate: 145,
    rating: 4.7,
    summary: 'Sunlit brick townhouse steps from Parc La Fontaine and neighborhood bakeries.',
    bookingUrl: 'https://example.com/montreal/le-petit-plateau-inn',
    imageUrl:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80',
    imageAlt: 'Sunlit courtyard and boutique facade of Le Petit Plateau Inn in Plateau-Mont-Royal',
  },
  {
    id: 'hotel-vieux-port',
    name: 'Hôtel Vieux-Port',
    neighborhood: 'Old Montreal',
    rate: 175,
    rating: 4.8,
    summary: 'Cobblestone waterfront views near Notre-Dame Basilica and the Old Port promenade.',
    bookingUrl: 'https://example.com/montreal/hotel-vieux-port',
    imageUrl:
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
    imageAlt: 'Warm sunlit guest suite inside Hôtel Vieux-Port in Old Montreal',
  },
  {
    id: 'maison-mile-end',
    name: 'Maison Mile End',
    neighborhood: 'Mile End',
    rate: 210,
    rating: 4.9,
    summary:
      'Design-forward suites surrounded by indie coffee shops, bookshops, and Saint-Viateur.',
    bookingUrl: 'https://example.com/montreal/maison-mile-end',
    imageUrl:
      'https://images.unsplash.com/photo-1559638869-39e9ef6a6dc6?auto=format&fit=crop&w=800&q=80',
    imageAlt: 'Modern boutique lounge and lobby at Maison Mile End in Mile End',
  },
  {
    id: 'le-mount-stephen',
    name: 'Le Mount Stephen',
    neighborhood: 'Golden Square Mile',
    rate: 265,
    rating: 4.9,
    summary: 'Heritage limestone mansion with serene spa suites and upscale downtown dining.',
    bookingUrl: 'https://example.com/montreal/le-mount-stephen',
    imageUrl:
      'https://images.unsplash.com/photo-1776361984994-089a9df800f6?auto=format&fit=crop&w=800&q=80',
    imageAlt: 'Grand contemporary architectural lobby at Le Mount Stephen in Golden Square Mile',
  },
];

/**
 * Filters Montreal hotels by max nightly budget and computes total stay pricing and summary copy.
 */
export function computeFilteredMontrealHotels(
  hotels: readonly MontrealHotel[],
  nights: number,
  budget: number,
): {
  readonly filteredHotels: readonly FilteredMontrealHotel[];
  readonly matchSummary: string;
} {
  const safeNights = Number.isFinite(nights) && nights >= 1 ? Math.round(nights) : 1;
  const safeBudget = Number.isFinite(budget) && budget >= 0 ? Math.round(budget) : 0;

  const filteredHotels = hotels
    .filter((hotel) => hotel.rate <= safeBudget)
    .map((hotel) => ({
      ...hotel,
      totalPrice: hotel.rate * safeNights,
    }));

  const count = filteredHotels.length;
  const stayWord = count === 1 ? 'stay' : 'stays';
  const nightWord = safeNights === 1 ? 'night' : 'nights';
  const matchSummary = `Showing ${count} Montreal ${stayWord} under $${safeBudget}/night for ${safeNights} ${nightWord}`;

  return { filteredHotels, matchSummary };
}

const INITIAL_TRIP_NIGHTS = 3;
const INITIAL_TRIP_BUDGET = 220;
const INITIAL_FILTERED = computeFilteredMontrealHotels(
  MONTREAL_HOTELS,
  INITIAL_TRIP_NIGHTS,
  INITIAL_TRIP_BUDGET,
);

export const tripPlannerFixture: FixtureScenario = {
  id: 'trip-planner',
  title: 'Montreal Weekend Trip Planner',
  description:
    'Interactive travel planning session that streams up to the live filterable Montreal hotel carousel/grid and pauses for real-time slider filtering and hotel booking.',
  protocolVersion: A2UI_PROTOCOL_VERSION,
  tags: ['streaming', 'bindings', 'slider', 'template-list', 'accessibility', 'checks', 'action'],
  frames: [
    {
      kind: 'textChunk',
      id: 'trip-user-prompt',
      role: 'user',
      text: 'Plan a 3-night stay in Montreal and let me compare boutique hotels by nightly budget.',
      delayMs: 650,
    },
    {
      kind: 'textChunk',
      id: 'trip-agent-intro',
      role: 'assistant',
      text: 'I have prepared an interactive **Montreal stay planner**. Drag the **Nights** or **Max Nightly Budget** sliders below to filter matching boutique hotels in real time, then click **Book Stay** on your favorite card.',
      delayMs: 900,
    },
    {
      kind: 'agentMessage',
      id: 'trip-create-surface',
      delayMs: 700,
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
      delayMs: 550,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'montreal-trip',
          path: '/trip',
          value: {
            destination: 'Montreal, QC',
            nights: INITIAL_TRIP_NIGHTS,
            budget: INITIAL_TRIP_BUDGET,
            guestEmail: 'traveler@example.com',
            selectedHotelId: null,
            bookingConfirmed: false,
            matchSummary: INITIAL_FILTERED.matchSummary,
            hotels: MONTREAL_HOTELS,
            filteredHotels: INITIAL_FILTERED.filteredHotels,
          },
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'trip-build-ui',
      delayMs: 950,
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
                'match-summary',
                'email-input',
                'hotels-list',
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
              step: 1,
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
              max: 300,
              step: 5,
              value: { '@path': '/trip/budget' },
              '@accessibility': {
                label: 'Max nightly budget',
                description: 'Filter Montreal hotels by maximum nightly rate',
              },
            },
            {
              id: 'match-summary',
              component: 'Text',
              text: { '@path': '/trip/matchSummary' },
              '@accessibility': {
                label: 'Filtered hotel count summary',
                live: 'polite',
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
              layout: 'grid',
              children: {
                componentId: 'hotel-card',
                path: '/trip/filteredHotels',
              },
              '@accessibility': {
                label: 'Matching Montreal hotels',
              },
            },
            {
              id: 'hotel-card',
              component: 'Card',
              child: 'hotel-card-body',
            },
            {
              id: 'hotel-card-body',
              component: 'Column',
              children: [
                'hotel-image',
                'hotel-header-row',
                'hotel-summary',
                'hotel-pricing',
                'hotel-actions-row',
              ],
            },
            {
              id: 'hotel-image',
              component: 'Image',
              url: { '@path': 'imageUrl' },
              alt: { '@path': 'imageAlt' },
            },
            {
              id: 'hotel-header-row',
              component: 'Row',
              children: ['hotel-name', 'hotel-neighborhood'],
            },
            {
              id: 'hotel-name',
              component: 'Text',
              variant: 'h3',
              text: { '@path': 'name' },
            },
            {
              id: 'hotel-neighborhood',
              component: 'Badge',
              text: { '@path': 'neighborhood' },
            },
            {
              id: 'hotel-summary',
              component: 'Text',
              text: { '@path': 'summary' },
            },
            {
              id: 'hotel-pricing',
              component: 'Text',
              text: {
                '@call': 'formatString',
                args: {
                  value: '$${rate}/night · $${totalPrice} for ${/trip/nights} nights',
                },
              },
            },
            {
              id: 'hotel-actions-row',
              component: 'Row',
              children: ['hotel-details-link', 'book-hotel-btn'],
            },
            {
              id: 'hotel-details-link',
              component: 'Link',
              label: 'View details',
              url: { '@path': 'bookingUrl' },
            },
            {
              id: 'book-hotel-btn',
              component: 'Button',
              label: 'Book Stay',
              disabled: { '@path': '/trip/bookingConfirmed' },
              action: {
                name: 'book_hotel',
                context: {
                  hotelId: { '@path': 'id' },
                  hotelName: { '@path': 'name' },
                  nights: { '@path': '/trip/nights' },
                  total: { '@path': 'totalPrice' },
                },
              },
              '@accessibility': {
                label: {
                  '@call': 'formatString',
                  args: {
                    value: 'Book Stay at ${name}',
                  },
                },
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
          text: 'Budget set to **$190/night or less** — highlighting Le Petit Plateau Inn and Hôtel Vieux-Port.',
        },
      ],
    },
    {
      id: 'extended-stay-discount',
      description: 'Adds an extended-stay discount note when user selects 5 or more nights.',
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
