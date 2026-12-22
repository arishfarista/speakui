// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { App } from '../src/App.js';
import { StreamInspector } from '../src/components/StreamInspector.js';
import type { ProtocolLogEntry } from '../src/types.js';

describe('@speakui/playground interactive workbench', () => {
  it('renders workbench layout, filters hotels dynamically via slider, books stay, and passes vitest-axe', async () => {
    const { container } = render(<App />);

    expect(screen.getByRole('heading', { name: 'speakUI' })).toBeTruthy();
    expect(screen.getByText('A2UI v1.0')).toBeTruthy();
    const githubLink = screen.getByRole('link', { name: /View speakUI source on GitHub/i });
    expect(githubLink.getAttribute('href')).toBe('https://github.com/arishfarista/speakui');

    const user = userEvent.setup();
    const themeBtn = screen.getByRole('button', { name: /Dark theme/i });
    await user.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await user.click(screen.getByRole('button', { name: /Light theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Scrub to frame 5 (initial paused interactive state with 3 hotel cards)
    const scrubber = screen.getByRole('slider', { name: /Timeline scrubber/i });
    fireEvent.change(scrubber, { target: { value: '5' } });

    expect(screen.getByText(/surface: montreal-trip/i)).toBeTruthy();
    expect(screen.getByText('createSurface')).toBeTruthy();
    expect(screen.getByText('updateComponents')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Le Petit Plateau Inn' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Hôtel Vieux-Port' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Maison Mile End' })).toBeTruthy();

    // Filter Data Model tab
    const filterInput = screen.getByRole('searchbox', {
      name: /Filter data model paths or values/i,
    });
    await user.type(filterInput, 'budget');
    const dataPanel = screen.getByRole('tabpanel', { name: 'Data Model' });
    expect(within(dataPanel).getByText(/"budget": 220/)).toBeTruthy();

    // Drag Max nightly budget slider to $185 -> dynamically filters to 2 cards and logs updateDataModel + filter_hotels
    const budgetSlider = screen.getByRole('slider', { name: /Max nightly budget/i });
    fireEvent.change(budgetSlider, { target: { value: '185' } });
    expect(screen.queryByRole('heading', { name: 'Maison Mile End' })).toBeNull();
    expect(screen.getByText('Showing 2 Montreal stays under $185/night for 3 nights')).toBeTruthy();

    // Increase Nights slider to 5 -> simulated live agent injects A2UI discount-offer card via updateComponents
    const nightsSlider = screen.getByRole('slider', { name: /Number of nights/i });
    fireEvent.change(nightsSlider, { target: { value: '5' } });
    expect(screen.getByText('10% Extended-Stay Offer')).toBeTruthy();
    expect(screen.queryByText(/Conditional branch matches current surface state/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Apply 10% Discount' }));
    expect(screen.getByText('10% Discount Applied')).toBeTruthy();
    expect(
      screen.getByText(
        'Showing 2 Montreal stays under $185/night for 5 nights · 10% extended-stay discount applied',
      ),
    ).toBeTruthy();
    expect(screen.getByText('$175/night · $788 for 5 nights')).toBeTruthy();

    // Simulate user scrolled toward top of long hotel cards before clicking Book Stay
    const feedEl = screen.getByTestId('conversation-feed');
    let feedScrollHeight = 900;
    Object.defineProperty(feedEl, 'clientHeight', {
      configurable: true,
      get: () => 300,
    });
    Object.defineProperty(feedEl, 'scrollHeight', {
      configurable: true,
      get: () => feedScrollHeight,
    });
    feedEl.scrollTop = 0;
    fireEvent.scroll(feedEl);

    // Click Book Stay on Hôtel Vieux-Port -> deletes montreal-trip picker surface, renders montreal-booking-receipt card, scrolls to confirmation message, and logs deleteSurface + createSurface
    feedScrollHeight = 1050;
    await user.click(screen.getByRole('button', { name: 'Book Stay at Hôtel Vieux-Port' }));
    expect(screen.queryByText(/surface: montreal-trip/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book Stay at Le Petit Plateau Inn' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book Stay at Hôtel Vieux-Port' })).toBeNull();
    expect(screen.getByText(/surface: montreal-booking-receipt/i)).toBeTruthy();
    expect(screen.getByText('Booking Confirmed')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Hôtel Vieux-Port — Montreal, QC' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View hotel details' })).toBeTruthy();
    expect(feedEl.scrollTop).toBe(1050);

    const inspectorRegion = screen.getByRole('region', { name: 'Protocol stream inspector' });
    expect(within(inspectorRegion).getAllByText('filter_hotels')).toHaveLength(2);
    expect(within(inspectorRegion).getByText('apply_discount')).toBeTruthy();
    expect(within(inspectorRegion).getByText('book_hotel')).toBeTruthy();
    expect(within(inspectorRegion).getByText('deleteSurface')).toBeTruthy();
    expect(within(inspectorRegion).getByText('montreal-booking-receipt')).toBeTruthy();
    expect(within(inspectorRegion).getAllByText('OUT')).toHaveLength(4);

    // Filter Stream Inspector direction: Outgoing -> only OUT actions; Incoming -> no OUT actions
    await user.click(within(inspectorRegion).getByRole('button', { name: 'Outgoing' }));
    expect(within(inspectorRegion).getAllByText('OUT')).toHaveLength(4);
    expect(within(inspectorRegion).queryByText('createSurface')).toBeNull();
    await user.click(within(inspectorRegion).getByRole('button', { name: 'Incoming' }));
    expect(within(inspectorRegion).queryByText('OUT')).toBeNull();
    expect(within(inspectorRegion).getAllByText('createSurface')).toHaveLength(2);
    expect(within(inspectorRegion).getByText('deleteSurface')).toBeTruthy();
    await user.click(within(inspectorRegion).getByRole('button', { name: 'All' }));

    await user.click(screen.getByRole('tab', { name: /Action Log/i }));
    const actionPanel = screen.getByRole('tabpanel', { name: /Action Log/i });
    expect(within(actionPanel).getAllByText('filter_hotels')).toHaveLength(2);
    expect(within(actionPanel).getByText('apply_discount')).toBeTruthy();
    expect(within(actionPanel).getByText('book_hotel')).toBeTruthy();

    // Switch to chaos-session and scrub to end
    const scenarioSelect = screen.getByRole('combobox', { name: /Scenario/i });
    await user.selectOptions(scenarioSelect, 'chaos-session');
    const chaosScrubber = screen.getByRole('slider', { name: /Timeline scrubber/i });
    fireEvent.change(chaosScrubber, { target: { value: '10' } });

    await user.click(screen.getByRole('tab', { name: /Errors/i }));
    expect(screen.getAllByText('VALIDATION_FAILED').length).toBeGreaterThan(0);

    expect(await axe(container)).toHaveNoViolations();
  });

  it('supports Inject Malformed Frame in Chaos Mode, time-travel Jump, and simulated prompt bar', async () => {
    render(<App />);
    const user = userEvent.setup();

    const scrubber = screen.getByRole('slider', { name: /Timeline scrubber/i });
    fireEvent.change(scrubber, { target: { value: '5' } });

    // Inject malformed frame via Chaos Mode
    await user.click(screen.getByRole('button', { name: /Inject Malformed Frame/i }));
    await user.click(screen.getByRole('tab', { name: /Errors/i }));
    expect(screen.getByText(/Legacy v0.9 "theme" property is invalid/i)).toBeTruthy();

    // Active surface stays healthy
    expect(screen.getByRole('heading', { name: 'Le Petit Plateau Inn' })).toBeTruthy();

    // Time-travel Jump back to frame 3 (createSurface)
    const jumpButtons = screen.getAllByRole('button', { name: 'Jump' });
    const firstJump = jumpButtons[0];
    expect(firstJump).toBeDefined();
    if (firstJump) {
      await user.click(firstJump);
    }
    expect(screen.getByText(/Frame 3 \/ /)).toBeTruthy();

    // Simulated prompt bar works while paused/awaiting interaction and disables while playing
    const promptInput = screen.getByLabelText(/Simulated follow-up prompt/i);
    await user.type(promptInput, 'Check Montreal status');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText(/Active surface\(s\):/)).toBeTruthy();

    // Speed selector exposes 0.25x and updates cleanly
    const speedSelect = screen.getByRole('combobox', { name: /Speed/i }) as HTMLSelectElement;
    expect(Array.from(speedSelect.options).map((o) => o.value)).toEqual([
      '0.25',
      '0.5',
      '1',
      '2',
      '4',
    ]);
    await user.selectOptions(speedSelect, '0.25');
    expect(speedSelect.value).toBe('0.25');

    // Play disables the simulated prompt bar
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect((promptInput as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect((promptInput as HTMLInputElement).disabled).toBe(false);
  });

  it('renders narrative text and A2UI surfaces in exact chronological interleaved order', async () => {
    const { container } = render(<App />);
    const user = userEvent.setup();

    const scenarioSelect = screen.getByRole('combobox', { name: /Scenario/i });
    await user.selectOptions(scenarioSelect, 'expense-report');

    const scrubber = screen.getByRole('slider', { name: /Timeline scrubber/i }) as HTMLInputElement;
    fireEvent.change(scrubber, { target: { value: scrubber.max } });

    const feedContainer = screen.getByTestId('conversation-feed');
    const orderedKinds = Array.from(feedContainer.children).map((el) => ({
      kind: el.getAttribute('data-feed-kind'),
      role: el.getAttribute('data-feed-role'),
      surface: el.getAttribute('data-feed-surface'),
    }));

    expect(orderedKinds).toEqual([
      { kind: 'text', role: 'assistant', surface: null },
      { kind: 'surface', role: null, surface: 'expense-approval' },
      { kind: 'text', role: 'assistant', surface: null },
    ]);

    expect(await axe(container)).toHaveNoViolations();
  });

  it('auto-scrolls StreamInspector to bottom by default and pauses when scrolled up', () => {
    const makeEntry = (index: number): ProtocolLogEntry => ({
      id: `entry-${index}`,
      frameCursor: index,
      operation: 'updateDataModel',
      surfaceId: 'montreal-trip',
      payload: { index },
      ok: true,
      errors: [],
    });

    const initialEntries = [makeEntry(1), makeEntry(2)];
    const { rerender } = render(
      <StreamInspector entries={initialEntries} currentCursor={2} onSeek={vi.fn()} />,
    );

    const region = screen.getByRole('region', { name: 'Protocol stream inspector' });
    const list = within(region).getByRole('list');
    const scrollContainer = list.parentElement as HTMLDivElement;

    let simulatedScrollHeight = 500;
    Object.defineProperty(scrollContainer, 'clientHeight', {
      configurable: true,
      get: () => 200,
    });
    Object.defineProperty(scrollContainer, 'scrollHeight', {
      configurable: true,
      get: () => simulatedScrollHeight,
    });

    // New frame arrives while pinned to bottom -> scrolls to new bottom
    simulatedScrollHeight = 650;
    rerender(
      <StreamInspector
        entries={[...initialEntries, makeEntry(3)]}
        currentCursor={3}
        onSeek={vi.fn()}
      />,
    );
    expect(scrollContainer.scrollTop).toBe(650);

    // User scrolls up away from bottom -> auto-scroll pauses for subsequent entries
    scrollContainer.scrollTop = 100;
    fireEvent.scroll(scrollContainer);

    simulatedScrollHeight = 800;
    rerender(
      <StreamInspector
        entries={[...initialEntries, makeEntry(3), makeEntry(4)]}
        currentCursor={4}
        onSeek={vi.fn()}
      />,
    );
    expect(scrollContainer.scrollTop).toBe(100);

    // User scrolls back near the bottom -> auto-scroll resumes
    scrollContainer.scrollTop = 590;
    fireEvent.scroll(scrollContainer);

    simulatedScrollHeight = 950;
    rerender(
      <StreamInspector
        entries={[...initialEntries, makeEntry(3), makeEntry(4), makeEntry(5)]}
        currentCursor={5}
        onSeek={vi.fn()}
      />,
    );
    expect(scrollContainer.scrollTop).toBe(950);
  });
});
