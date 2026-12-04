import { describe, expect, it } from 'vitest';
import {
  A2UI_PROTOCOL_VERSION,
  parseAgentMessage,
  parseAgentMessageJson,
  parseRendererMessage,
  toErrorEnvelope,
} from '../src/index.js';

describe('A2UI v1.0 Zod schemas & safe parser', () => {
  it('accepts single-message createSurface with embedded components and dataModel', () => {
    const result = parseAgentMessage({
      version: A2UI_PROTOCOL_VERSION,
      createSurface: {
        surfaceId: 'trip-card',
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        dataModel: {
          trip: { city: 'Kyoto', nights: 4 },
        },
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['title', 'link'],
          },
          {
            id: 'title',
            component: 'Text',
            text: { '@path': '/trip/city' },
            '@accessibility': {
              label: 'Destination city',
              live: 'polite',
            },
            '@metadata': { source: 'planner' },
          },
          {
            id: 'link',
            component: 'Button',
            url: 'https://example.com/kyoto',
            '@catalogId': 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
            '@checks': [
              {
                condition: {
                  '@call': 'regex',
                  args: { value: { '@path': '/trip/city' }, pattern: '^[A-Za-z]+$' },
                },
                message: 'City must be alphabetic',
              },
            ],
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('createSurface' in result.message).toBe(true);
    }
  });

  it('accepts ChildList list-template objects using plain path', () => {
    const result = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 'list-surface',
        components: [
          {
            id: 'root',
            component: 'List',
            children: {
              componentId: 'row-template',
              path: '/items',
            },
          },
          {
            id: 'row-template',
            component: 'Text',
            text: { '@call': 'formatString', args: { value: 'Row ${@index(offset: 1)}' } },
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
  });

  it('rejects legacy v0.9 theme property on createSurface', () => {
    const result = parseAgentMessage({
      version: '1.0',
      createSurface: {
        surfaceId: 'legacy-surface',
        theme: { primaryColor: '#ff0000' },
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('VALIDATION_FAILED');
      expect(result.error.message).toContain('theme');
      expect(result.error.surfaceId).toBe('legacy-surface');
    }
  });

  it('rejects non-v1.0 protocol versions', () => {
    const result = parseAgentMessage({
      version: '0.9',
      deleteSurface: { surfaceId: 's1' },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('UNSUPPORTED_VERSION');
    }
  });

  it('rejects legacy unprefixed { path }, { call }, and checks keys', () => {
    const pathResult = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'Text', text: { path: '/user/name' } }],
      },
    });
    expect(pathResult.ok).toBe(false);

    const callResult = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'Text', text: { call: 'formatString' } }],
      },
    });
    expect(callResult.ok).toBe(false);

    const checksResult = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'TextField', checks: [{ condition: true }] }],
      },
    });
    expect(checksResult.ok).toBe(false);
  });

  it('enforces https:/mailto: URL allowlist and rejects unsafe schemes', () => {
    const safeHttps = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'Image', url: 'https://cdn.example.com/a.png' }],
      },
    });
    expect(safeHttps.ok).toBe(true);

    const safeMailto = parseAgentMessage({
      version: '1.0',
      updateComponents: {
        surfaceId: 's1',
        components: [{ id: 'root', component: 'Link', href: 'mailto:support@example.com' }],
      },
    });
    expect(safeMailto.ok).toBe(true);

    for (const badUrl of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://insecure.example.com',
      '//protocol-relative.example.com',
    ]) {
      const bad = parseAgentMessage({
        version: '1.0',
        updateComponents: {
          surfaceId: 's1',
          components: [{ id: 'root', component: 'Link', url: badUrl }],
        },
      });
      expect(bad.ok, `Expected ${badUrl} to be rejected`).toBe(false);
    }
  });

  it('enforces payload size, nesting depth, and component count limits without throwing', () => {
    const oversized = parseAgentMessageJson('{"version":"1.0"}', {
      maxMessageBytes: 8,
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.error.code).toBe('PAYLOAD_TOO_LARGE');
    }

    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 40; i += 1) {
      deep = { nested: deep };
    }
    const tooDeep = parseAgentMessage(
      {
        version: '1.0',
        updateDataModel: { surfaceId: 's1', path: '/', value: deep },
      },
      { maxDepth: 10 },
    );
    expect(tooDeep.ok).toBe(false);
    if (!tooDeep.ok) {
      expect(tooDeep.error.code).toBe('MAX_DEPTH_EXCEEDED');
    }

    const tooMany = parseAgentMessage(
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 's1',
          components: [
            { id: 'a', component: 'Text' },
            { id: 'b', component: 'Text' },
            { id: 'c', component: 'Text' },
          ],
        },
      },
      { maxComponents: 2 },
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.error.code).toBe('TOO_MANY_COMPONENTS');
    }
  });

  it('returns structured error envelopes for malformed JSON without throwing', () => {
    const badJson = parseAgentMessageJson('{not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error.code).toBe('INVALID_JSON');
      const envelope = toErrorEnvelope(badJson.error);
      const parsedEnvelope = parseRendererMessage(envelope);
      expect(parsedEnvelope.ok).toBe(true);
    }
  });

  it('validates renderer_to_agent action and error envelopes per v1.0 spec', () => {
    const validAction = parseRendererMessage({
      version: '1.0',
      action: {
        surfaceId: 'trip-card',
        sourceComponentId: 'book-btn',
        name: 'confirm_booking',
        context: { nights: 4 },
        timestamp: '2026-12-03T17:30:00Z',
      },
    });
    expect(validAction.ok).toBe(true);

    const invalidMutualExclusion = parseRendererMessage({
      version: '1.0',
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Both IDs cannot coexist',
        surfaceId: 's1',
        functionCallId: 'fn-1',
      },
    });
    expect(invalidMutualExclusion.ok).toBe(false);
  });
});
