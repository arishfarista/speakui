// @vitest-environment jsdom
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SurfaceStore, type RendererToAgentMessage } from '@speakui/core';
import {
  chaosSessionFixture,
  computeFilteredMontrealHotels,
  expenseReportFixture,
  FixturePlayer,
  MONTREAL_HOTELS,
  tripPlannerFixture,
} from '@speakui/fixtures';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import {
  A2UISurface,
  AgentMarkdownStream,
  BASIC_CATALOG,
  resolveMarkdownAnimateOptions,
  type CatalogComponentProps,
} from '../src/index.js';

describe('A2UISurface & trusted basic catalog', () => {
  it('renders trip-planner 3 hotel cards with https images, filters to 2 cards, handles Image fallback, emits book_hotel, and passes vitest-axe', async () => {
    const player = new FixturePlayer();
    player.load(tripPlannerFixture);
    player.seekTo(5);

    const onAction = vi.fn<(envelope: RendererToAgentMessage) => void>();
    const { container } = render(
      <A2UISurface surfaceId="montreal-trip" store={player.store} onAction={onAction} />,
    );

    const heading = screen.getByRole('heading', { name: 'Trip summary heading' });
    expect(heading.textContent).toContain('Montreal, QC — 3 nights (up to $220/night)');
    expect(screen.getByText('Showing 3 Montreal stays under $220/night for 3 nights')).toBeTruthy();

    // All 3 hotel cards render with scoped bindings and https:// images
    expect(screen.getByRole('heading', { name: 'Le Petit Plateau Inn' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Hôtel Vieux-Port' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Maison Mile End' })).toBeTruthy();
    expect(screen.getByText('$145/night · $435 for 3 nights')).toBeTruthy();

    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(3);
    for (const img of Array.from(images)) {
      expect(img.getAttribute('src')?.startsWith('https://')).toBe(true);
      expect((img.getAttribute('alt') ?? '').length).toBeGreaterThan(0);
    }

    // Trigger Image onError fallback on the first hotel card and verify accessible fallback renders
    const firstImg = images[0];
    expect(firstImg).toBeDefined();
    if (firstImg) {
      fireEvent.error(firstImg);
    }
    expect(screen.getByText('Image preview unavailable offline')).toBeTruthy();

    // Dynamically filter budget to $185 -> 2 hotel cards remain
    const filtered = computeFilteredMontrealHotels(MONTREAL_HOTELS, 3, 185);
    act(() => {
      player.store.setDataAtPath('montreal-trip', '/trip/budget', 185);
      player.store.setDataAtPath('montreal-trip', '/trip/filteredHotels', filtered.filteredHotels);
      player.store.setDataAtPath('montreal-trip', '/trip/matchSummary', filtered.matchSummary);
    });
    expect(screen.queryByRole('heading', { name: 'Maison Mile End' })).toBeNull();
    expect(screen.getByText('Showing 2 Montreal stays under $185/night for 3 nights')).toBeTruthy();

    // Update bound email input to invalid string -> triggers @checks and disables Book Stay buttons
    const emailInput = screen.getByRole('textbox', { name: /Confirmation email/i });
    const user = userEvent.setup();
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');

    expect(screen.getByText('Enter a valid email address for booking confirmation.')).toBeTruthy();

    const bookVieuxPort = screen.getByRole('button', { name: 'Book Stay at Hôtel Vieux-Port' });
    expect((bookVieuxPort as HTMLButtonElement).disabled).toBe(true);

    // Fix email -> button re-enables and clicking emits book_hotel action envelope
    await user.clear(emailInput);
    await user.type(emailInput, 'ada@example.com');
    expect((bookVieuxPort as HTMLButtonElement).disabled).toBe(false);

    await user.click(bookVieuxPort);
    expect(onAction).toHaveBeenCalledTimes(1);
    const envelope = onAction.mock.calls[0]?.[0];
    expect(envelope && 'action' in envelope ? envelope.action.name : undefined).toBe('book_hotel');
    expect(envelope && 'action' in envelope ? envelope.action.sourceComponentId : undefined).toBe(
      'book-hotel-btn',
    );
    expect(envelope && 'action' in envelope ? envelope.action.context : undefined).toEqual({
      hotelId: 'hotel-vieux-port',
      hotelName: 'Hôtel Vieux-Port',
      nights: 3,
      total: 525,
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('renders expense-report single-message surface, updates Checkbox two-way, and passes vitest-axe', async () => {
    const player = new FixturePlayer();
    player.load(expenseReportFixture);
    player.seekTo(2);

    const onAction = vi.fn<(envelope: RendererToAgentMessage) => void>();
    const { container } = render(
      <A2UISurface surfaceId="expense-approval" store={player.store} onAction={onAction} />,
    );

    const approveBtn = screen.getByRole('button', { name: /Approve expense report EXP-2041/i });
    expect((approveBtn as HTMLButtonElement).disabled).toBe(true);

    const checkbox = screen.getByRole('checkbox', { name: /Policy attestation checkbox/i });
    const user = userEvent.setup();
    await user.click(checkbox);
    expect(player.store.getDataAtPath('expense-approval', '/report/approved')).toBe(true);
    expect((approveBtn as HTMLButtonElement).disabled).toBe(false);

    await user.click(approveBtn);
    expect(onAction).toHaveBeenCalledTimes(1);
    const envelope = onAction.mock.calls[0]?.[0];
    expect(envelope && 'action' in envelope ? envelope.action.name : undefined).toBe(
      'approve_expenses',
    );

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('isolates leaf re-renders to only components bound to the mutated @path', () => {
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'perf-surface',
        dataModel: { left: 'alpha', right: 'beta', count: 10 },
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['left-text', 'right-text', 'count-slider', 'count-number'],
          },
          { id: 'left-text', component: 'TrackedText', text: { '@path': '/left' } },
          { id: 'right-text', component: 'TrackedText', text: { '@path': '/right' } },
          {
            id: 'count-slider',
            component: 'Slider',
            label: 'Count slider',
            min: 0,
            max: 20,
            value: { '@path': '/count' },
          },
          {
            id: 'count-number',
            component: 'NumberField',
            label: 'Count number',
            min: 0,
            max: 20,
            value: { '@path': '/count' },
          },
        ],
      },
    });

    const renderCounts: Record<string, number> = {};
    const TrackedText = (props: CatalogComponentProps): ReactElement | null => {
      renderCounts[props.node.id] = (renderCounts[props.node.id] ?? 0) + 1;
      const TextComp = BASIC_CATALOG['Text'];
      // Invoke directly so TrackedText hosts the leaf hook subscription and counts leaf re-renders
      return TextComp ? (TextComp(props) as ReactElement | null) : null;
    };

    render(<A2UISurface surfaceId="perf-surface" store={store} catalog={{ TrackedText }} />);

    expect(renderCounts['left-text']).toBe(1);
    expect(renderCounts['right-text']).toBe(1);

    act(() => {
      store.setDataAtPath('perf-surface', '/left', 'alpha-updated');
    });

    expect(renderCounts['left-text']).toBe(2);
    expect(renderCounts['right-text']).toBe(1);

    // Interactive NumberField + Slider two-way binding
    const slider = screen.getByRole('slider', { name: /Count slider/i });
    fireEvent.change(slider, { target: { value: '15' } });
    expect(store.getDataAtPath('perf-surface', '/count')).toBe(15);

    const incrementBtn = screen.getByRole('button', { name: /Increase Count number/i });
    fireEvent.click(incrementBtn);
    expect(store.getDataAtPath('perf-surface', '/count')).toBe(16);
  });

  it('isolates unknown and throwing components with ErrorBoundary while keeping siblings intact', async () => {
    const player = new FixturePlayer();
    player.load(chaosSessionFixture);
    player.seekTo(7);

    const onError = vi.fn<(envelope: RendererToAgentMessage) => void>();
    const { container } = render(
      <A2UISurface surfaceId="resilient-surface" store={player.store} onError={onError} />,
    );

    expect(screen.getByText('Surface status: healthy')).toBeTruthy();
    expect(screen.getByText('UnregisteredQuantumChart')).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();

    // Test React ErrorBoundary isolation for runtime component errors
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'faulty',
        components: [
          { id: 'root', component: 'Column', children: ['healthy-text', 'exploding-node'] },
          { id: 'healthy-text', component: 'Text', text: 'Sibling still renders' },
          { id: 'exploding-node', component: 'ExplodingWidget' },
        ],
      },
    });

    const ExplodingWidget = (): ReactElement => {
      throw new Error('Boom inside widget');
    };

    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <A2UISurface
        surfaceId="faulty"
        store={store}
        catalog={{ ExplodingWidget }}
        onError={onError}
      />,
    );
    spy.mockRestore();

    expect(screen.getByText('Sibling still renders')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Boom inside widget');
    expect(onError).toHaveBeenCalledTimes(1);
    const errEnv = onError.mock.calls[0]?.[0];
    expect(errEnv && 'error' in errEnv ? errEnv.error.code : undefined).toBe(
      'COMPONENT_RENDER_ERROR',
    );
  });

  it('renders AgentMarkdownStream, Badge, Divider, and blocks unsafe data-bound URLs', async () => {
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'media',
        dataModel: {
          badUrl: 'javascript:alert(1)',
          goodImg: 'https://example.com/photo.png',
        },
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['badge', 'divider', 'safe-img', 'bad-img', 'md'],
          },
          { id: 'badge', component: 'Badge', text: 'A2UI v1.0' },
          { id: 'divider', component: 'Divider' },
          {
            id: 'safe-img',
            component: 'Image',
            url: { '@path': '/goodImg' },
            alt: 'Montreal skyline',
          },
          { id: 'bad-img', component: 'Image', url: { '@path': '/badUrl' }, alt: 'Unsafe image' },
          { id: 'md', component: 'MarkdownText', text: 'Confirmed **Montreal** trip.' },
        ],
      },
    });

    const { container } = render(<A2UISurface surfaceId="media" store={store} />);
    expect(screen.getByText('A2UI v1.0')).toBeTruthy();
    expect(screen.getByAltText('Montreal skyline')).toBeTruthy();
    expect(screen.getByText(/Blocked unsafe image URL/)).toBeTruthy();
    expect(screen.getByText('Montreal')).toBeTruthy();

    const { container: mdContainer } = render(
      <AgentMarkdownStream
        content={'Hello **world** [safe](https://example.com) [xss](javascript:alert(1))'}
        isStreaming={true}
        animated={true}
        speed={0.25}
      />,
    );
    const anchors = Array.from(mdContainer.querySelectorAll('a'));
    expect(anchors.some((a) => a.getAttribute('href')?.startsWith('javascript:'))).toBe(false);

    expect(resolveMarkdownAnimateOptions(1)).toEqual({
      animation: 'blurIn',
      duration: 450,
      stagger: 45,
      maxBacklogMs: 3000,
    });
    expect(resolveMarkdownAnimateOptions(0.25)).toEqual({
      animation: 'blurIn',
      duration: 1800,
      stagger: 180,
      maxBacklogMs: 12000,
    });
    expect(resolveMarkdownAnimateOptions(2, { animation: 'fadeIn', duration: 200 })).toEqual({
      animation: 'fadeIn',
      duration: 100,
      stagger: 23,
      maxBacklogMs: 1500,
    });

    expect(await axe(container)).toHaveNoViolations();
    expect(await axe(mdContainer)).toHaveNoViolations();
  });

  it('commits Slider data model updates once on pointer release while previewing during drag', () => {
    const store = new SurfaceStore();
    store.applyAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'slider-surface',
        dataModel: { val: 50 },
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['budget-slider'],
          },
          {
            id: 'budget-slider',
            component: 'Slider',
            label: 'Budget',
            min: 0,
            max: 100,
            step: 5,
            value: { '@path': '/val' },
          },
        ],
      },
    });

    const onDataChange = vi.fn<(surfaceId: string, path: string, value: unknown) => void>();
    const { container } = render(
      <A2UISurface surfaceId="slider-surface" store={store} onDataChange={onDataChange} />,
    );

    const slider = screen.getByRole('slider', { name: /Budget/i }) as HTMLInputElement;
    const track = container.querySelector('[class*="cursor-pointer"]') as HTMLElement;
    const thumb = container.querySelector('.h-4.w-4') as HTMLElement;
    expect(track).toBeTruthy();
    expect(thumb).toBeTruthy();

    vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 200,
      bottom: 24,
      width: 200,
      height: 24,
      toJSON: () => ({}),
    });

    const dispatchPointerWithPage = (
      target: EventTarget,
      type: 'pointerdown' | 'pointermove' | 'pointerup',
      x: number,
    ): void => {
      const evt = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: 12,
      });
      Object.defineProperty(evt, 'pageX', { value: x });
      Object.defineProperty(evt, 'pageY', { value: 12 });
      fireEvent(target, evt);
    };

    // Begin dragging thumb and move across multiple steps
    dispatchPointerWithPage(thumb, 'pointerdown', 100);
    dispatchPointerWithPage(window, 'pointermove', 120);
    dispatchPointerWithPage(window, 'pointermove', 150);

    // UI output previews the dragged value while store and onDataChange remain uncommitted
    expect(slider.value).toBe('75');
    expect(store.getDataAtPath('slider-surface', '/val')).toBe(50);
    expect(onDataChange).toHaveBeenCalledTimes(0);

    // Release commits once with final value
    dispatchPointerWithPage(window, 'pointerup', 150);
    expect(store.getDataAtPath('slider-surface', '/val')).toBe(75);
    expect(onDataChange).toHaveBeenCalledTimes(1);
    expect(onDataChange).toHaveBeenCalledWith('slider-surface', '/val', 75);

    // PageUp commits once without duplicate calls
    fireEvent.keyDown(thumb, { key: 'PageUp' });
    expect(store.getDataAtPath('slider-surface', '/val')).toBe(85);
    expect(onDataChange).toHaveBeenCalledTimes(2);
    expect(onDataChange).toHaveBeenLastCalledWith('slider-surface', '/val', 85);
  });
});
