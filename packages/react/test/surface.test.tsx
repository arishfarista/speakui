// @vitest-environment jsdom
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SurfaceStore, type RendererToAgentMessage } from '@speakui/core';
import {
  chaosSessionFixture,
  expenseReportFixture,
  FixturePlayer,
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
  it('renders trip-planner surface, validates @checks, emits action, and passes vitest-axe', async () => {
    const player = new FixturePlayer();
    player.load(tripPlannerFixture);
    player.seekTo(5);

    const onAction = vi.fn<(envelope: RendererToAgentMessage) => void>();
    const { container } = render(
      <A2UISurface surfaceId="montreal-trip" store={player.store} onAction={onAction} />,
    );

    const heading = screen.getByRole('heading', { name: 'Trip summary heading' });
    expect(heading.textContent).toContain('Montreal, QC — 2 nights (up to $280/night)');
    expect(screen.getByText('Option #1')).toBeTruthy();
    expect(screen.getByText('Option #2')).toBeTruthy();
    expect(screen.getByText('Option #3')).toBeTruthy();

    // Update bound email input to invalid string -> triggers @checks and disables submit button
    const emailInput = screen.getByRole('textbox', { name: /Confirmation email/i });
    const user = userEvent.setup();
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');

    expect(screen.getByText('Enter a valid email address for booking confirmation.')).toBeTruthy();

    const submitBtn = screen.getByRole('button', { name: /Submit Montreal booking/i });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    // Fix email -> button re-enables and clicking emits A2UI v1.0 action envelope
    await user.clear(emailInput);
    await user.type(emailInput, 'ada@example.com');
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    await user.click(submitBtn);
    expect(onAction).toHaveBeenCalledTimes(1);
    const envelope = onAction.mock.calls[0]?.[0];
    expect(envelope && 'action' in envelope ? envelope.action.name : undefined).toBe(
      'submit_booking',
    );
    expect(envelope && 'action' in envelope ? envelope.action.sourceComponentId : undefined).toBe(
      'submit-booking-btn',
    );
    expect(envelope && 'action' in envelope ? envelope.action.context : undefined).toEqual({
      destination: 'Montreal, QC',
      nights: 2,
      budget: 280,
      guestEmail: 'ada@example.com',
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
});
