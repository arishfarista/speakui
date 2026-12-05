// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { App } from '../src/App.js';

describe('@speakui/playground interactive workbench', () => {
  it('renders workbench layout, toggles dark theme, switches scenarios, and passes vitest-axe', async () => {
    const { container } = render(<App />);

    expect(screen.getByRole('heading', { name: 'speakUI' })).toBeTruthy();
    expect(screen.getByText('A2UI v1.0')).toBeTruthy();

    const user = userEvent.setup();
    const themeBtn = screen.getByRole('button', { name: /Dark theme/i });
    await user.click(themeBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await user.click(screen.getByRole('button', { name: /Light theme/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Scrub to frame 5 in trip-planner and verify live surface + stream inspector
    const scrubber = screen.getByRole('slider', { name: /Timeline scrubber/i });
    fireEvent.change(scrubber, { target: { value: '5' } });

    expect(screen.getByText(/surface: montreal-trip/i)).toBeTruthy();
    expect(screen.getByText('createSurface')).toBeTruthy();
    expect(screen.getByText('updateComponents')).toBeTruthy();

    // Filter Data Model tab
    const filterInput = screen.getByRole('searchbox', {
      name: /Filter data model paths or values/i,
    });
    await user.type(filterInput, 'budget');
    const dataPanel = screen.getByRole('tabpanel', { name: 'Data Model' });
    expect(within(dataPanel).getByText(/"budget": 280/)).toBeTruthy();

    // Click live action button and verify Action Log tab updates
    await user.click(screen.getByRole('button', { name: /Submit Montreal booking/i }));
    await user.click(screen.getByRole('tab', { name: /Action Log/i }));
    expect(screen.getByText('submit_booking')).toBeTruthy();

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
    expect(screen.getByText('Option #1')).toBeTruthy();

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

    const scrubber = screen.getByRole('slider', { name: /Timeline scrubber/i });
    fireEvent.change(scrubber, { target: { value: '12' } });

    const feedContainer = screen.getByTestId('conversation-feed');
    const orderedKinds = Array.from(feedContainer.children).map((el) => ({
      kind: el.getAttribute('data-feed-kind'),
      role: el.getAttribute('data-feed-role'),
      surface: el.getAttribute('data-feed-surface'),
    }));

    expect(orderedKinds).toEqual([
      { kind: 'text', role: 'user', surface: null },
      { kind: 'text', role: 'assistant', surface: null },
      { kind: 'surface', role: null, surface: 'montreal-trip' },
      { kind: 'text', role: 'assistant', surface: null },
      { kind: 'text', role: 'assistant', surface: null },
    ]);

    expect(await axe(container)).toHaveNoViolations();
  });
});
