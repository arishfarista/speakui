import { describe, expect, it, vi } from 'vitest';
import { StreamProcessor, SurfaceStore } from '../src/index.js';

describe('SurfaceStore granular path subscriptions & two-way updates', () => {
  it('notifies only subscribers on paths overlapping the mutated path', () => {
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'booking',
        dataModel: {
          trip: { nights: 2, destination: 'Tokyo' },
          user: { name: 'Ada' },
        },
      },
    });

    const nightsListener = vi.fn();
    const tripListener = vi.fn();
    const rootListener = vi.fn();
    const destinationListener = vi.fn();
    const userListener = vi.fn();

    const unsubNights = store.subscribePath('booking', '/trip/nights', nightsListener);
    store.subscribePath('booking', '/trip', tripListener);
    store.subscribePath('booking', '/', rootListener);
    store.subscribePath('booking', '/trip/destination', destinationListener);
    store.subscribePath('booking', '/user/name', userListener);

    expect(store.setDataAtPath('booking', '/trip/nights', 5)).toBe(true);
    expect(store.getDataAtPath('booking', '/trip/nights')).toBe(5);

    expect(nightsListener).toHaveBeenCalledTimes(1);
    expect(tripListener).toHaveBeenCalledTimes(1);
    expect(rootListener).toHaveBeenCalledTimes(1);
    expect(destinationListener).toHaveBeenCalledTimes(0);
    expect(userListener).toHaveBeenCalledTimes(0);

    unsubNights();
    store.setDataAtPath('booking', '/trip/nights', 6);
    expect(nightsListener).toHaveBeenCalledTimes(1);
    expect(tripListener).toHaveBeenCalledTimes(2);
  });

  it('supports component adjacency-list upserts and deletes surfaces cleanly', () => {
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'Column', children: ['t1'] }],
      },
    });
    store.applyAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 't1', component: 'Text', text: 'Hello' }],
      },
    });

    const surface = store.getSurface('s1');
    expect(surface?.components.size).toBe(2);
    expect(surface?.components.get('t1')?.component).toBe('Text');

    store.applyAgentMessage({
      version: '1.0',
      deleteSurface: { surfaceId: 's1' },
    });
    expect(store.getSurface('s1')).toBeUndefined();
  });
});

describe('StreamProcessor deterministic replay & non-throwing error recovery', () => {
  it('processes streams deterministically and supports forward/backward/seek scrubbing', () => {
    const processor = new StreamProcessor();
    const nightsChanges = vi.fn();
    processor.store.subscribePath('trip', '/trip/nights', nightsChanges);

    const stream = [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'trip',
          sendDataModel: true,
          dataModel: { trip: { city: 'Lisbon', nights: 2 } },
          components: [{ id: 'root', component: 'Text', text: { '@path': '/trip/city' } }],
        },
      },
      {
        // Bad chunk in the middle of the stream: must not throw and must preserve valid surface state
        version: '1.0',
        createSurface: {
          surfaceId: 'bad',
          theme: { primary: '#000' },
        },
      },
      {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'trip',
          path: '/trip/nights',
          value: 7,
        },
      },
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 'trip',
          components: [{ id: 'cta', component: 'Button', label: 'Book' }],
        },
      },
    ];

    const results = processor.loadStream(stream);
    expect(results.map((r) => r.ok)).toEqual([true, false, true, true]);
    expect(processor.getCursor()).toBe(0);
    expect(processor.getLength()).toBe(4);
    expect(processor.store.getSurface('trip')).toBeUndefined();

    expect(processor.stepForward()).toBe(1);
    expect(processor.store.getDataAtPath('trip', '/trip/nights')).toBe(2);
    expect(nightsChanges).toHaveBeenCalledTimes(1);

    expect(processor.stepForward()).toBe(2);
    expect(processor.getEmittedErrors()).toHaveLength(1);
    expect(processor.store.getDataAtPath('trip', '/trip/nights')).toBe(2);

    expect(processor.stepForward()).toBe(3);
    expect(processor.store.getDataAtPath('trip', '/trip/nights')).toBe(7);

    // Build an outbound action envelope from the active surface state
    const action = processor.buildActionMessage({
      surfaceId: 'trip',
      sourceComponentId: 'cta',
      name: 'book_trip',
      context: { nights: { '@path': '/trip/nights' } },
      timestamp: '2026-12-03T17:35:00Z',
    });
    expect(action.ok).toBe(true);
    if (action.ok && 'action' in action.message) {
      expect(action.message.action.context).toEqual({ nights: 7 });
      expect(action.message.action.sourceComponentId).toBe('cta');
      expect(action.message.action.metadata).toEqual({
        dataModel: { trip: { city: 'Lisbon', nights: 7 } },
      });
    }

    // Scrub backward deterministically
    expect(processor.stepBackward()).toBe(2);
    expect(processor.store.getDataAtPath('trip', '/trip/nights')).toBe(2);

    // Seek directly to frame 4 and then reset to 0
    expect(processor.seekTo(4)).toBe(4);
    expect(processor.store.getSurface('trip')?.components.has('cta')).toBe(true);

    expect(processor.reset()).toBe(0);
    expect(processor.store.getSurface('trip')).toBeUndefined();
  });
});
