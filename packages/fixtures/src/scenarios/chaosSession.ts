import { A2UI_PROTOCOL_VERSION, DEFAULT_CATALOG_ID } from '@speakui/core';
import type { FixtureScenario } from '../types.js';

export const chaosSessionFixture: FixtureScenario = {
  id: 'chaos-session',
  title: 'Chaos & Resilience Recovery Session',
  description:
    'Exercises non-throwing validation and error boundaries against out-of-order updates, legacy v0.9 theme payloads, javascript: URLs, malformed @path bindings, unknown component types, and mid-stream recovery.',
  protocolVersion: A2UI_PROTOCOL_VERSION,
  tags: ['chaos', 'security', 'error-recovery', 'v0.9-rejection'],
  frames: [
    {
      kind: 'textChunk',
      id: 'chaos-intro',
      role: 'assistant',
      text: 'Running resilience test stream with out-of-order, legacy v0.9, and unsafe frames...',
      delayMs: 120,
    },
    {
      kind: 'agentMessage',
      id: 'chaos-out-of-order-data',
      delayMs: 140,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'resilient-surface',
          path: '/status',
          value: 'arrived_before_surface',
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-legacy-theme',
      delayMs: 140,
      message: {
        version: '1.0',
        createSurface: {
          surfaceId: 'legacy-themed-surface',
          theme: { primaryColor: '#ef4444' },
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-valid-surface-init',
      delayMs: 150,
      message: {
        version: '1.0',
        createSurface: {
          surfaceId: 'resilient-surface',
          catalogId: DEFAULT_CATALOG_ID,
          dataModel: {
            status: 'healthy',
            step: 1,
          },
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['status-text'],
            },
            {
              id: 'status-text',
              component: 'Text',
              text: {
                '@call': 'formatString',
                args: { value: 'Surface status: ${/status}' },
              },
              '@accessibility': {
                label: 'Resilient surface status',
                live: 'polite',
              },
            },
          ],
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-unsafe-js-url',
      delayMs: 150,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'resilient-surface',
          components: [
            {
              id: 'evil-link',
              component: 'Link',
              label: 'Click me',
              url: 'javascript:alert("xss")',
            },
          ],
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-malformed-path',
      delayMs: 150,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'resilient-surface',
          components: [
            {
              id: 'bad-binding-text',
              component: 'Text',
              text: { '@path': 'missing-leading-slash' },
            },
          ],
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-unknown-component',
      delayMs: 160,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'resilient-surface',
          components: [
            {
              id: 'unknown-widget',
              component: 'UnregisteredQuantumChart',
              title: 'Experimental widget for error boundary fallback',
            },
            {
              id: 'root',
              component: 'Column',
              children: ['status-text', 'unknown-widget'],
            },
          ],
        },
      },
    },
    {
      kind: 'textChunk',
      id: 'chaos-recovery-note',
      role: 'assistant',
      text: 'Mid-stream recovery: valid updates continue applying without corrupting `resilient-surface`.',
      delayMs: 160,
    },
    {
      kind: 'agentMessage',
      id: 'chaos-recovery-data',
      delayMs: 140,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'resilient-surface',
          path: '/status',
          value: 'recovered',
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'chaos-recovery-components',
      delayMs: 140,
      message: {
        version: '1.0',
        updateComponents: {
          surfaceId: 'resilient-surface',
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['status-text'],
            },
          ],
        },
      },
    },
  ],
};
