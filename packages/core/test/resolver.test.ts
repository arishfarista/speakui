import { describe, expect, it } from 'vitest';
import {
  evaluateChecks,
  evaluateFunctionCall,
  getAtPointer,
  isValidBindingPath,
  resolveContextObject,
  resolveDynamicNumber,
  resolveDynamicString,
  resolveSafeUrl,
  resolveScopedPath,
  setAtPointer,
} from '../src/index.js';

describe('JSON Pointer & dynamic binding resolver', () => {
  it('reads and writes nested JSON Pointer paths immutably without mutating prior root', () => {
    const initial = { trip: { city: 'Kyoto', nights: 3 } };
    const updated = setAtPointer(initial, '/trip/nights', 5);
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(getAtPointer(updated.nextRoot, '/trip/nights')).toBe(5);
      expect(getAtPointer(updated.nextRoot, '/trip/city')).toBe('Kyoto');
      expect(getAtPointer(initial, '/trip/nights')).toBe(3);
    }
  });

  it('creates missing intermediate objects and deletes on null when deleteOnNull is enabled', () => {
    const res = setAtPointer({}, '/user/profile/name', 'Ada');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(getAtPointer(res.nextRoot, '/user/profile/name')).toBe('Ada');

    const deleted = setAtPointer(res.nextRoot, '/user/profile/name', null, {
      deleteOnNull: true,
    });
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      expect(getAtPointer(deleted.nextRoot, '/user/profile/name')).toBeUndefined();
    }
  });

  it('blocks prototype-polluting pointer segments', () => {
    const res = setAtPointer({}, '/__proto__/polluted', true);
    expect(res.ok).toBe(false);
  });

  it('resolves @path bindings and built-in formatString, regex, and @index functions', () => {
    const ctx = {
      dataModel: {
        trip: { city: 'Osaka', nights: 4 },
        contact: { phone: '4155551234' },
      },
      index: 2,
    };

    expect(resolveDynamicString({ '@path': '/trip/city' }, ctx)).toBe('Osaka');
    expect(resolveDynamicNumber({ '@path': '/trip/nights' }, ctx)).toBe(4);

    const formatted = resolveDynamicString(
      {
        '@call': 'formatString',
        args: { value: 'Item #${@index(offset: 1)}: ${/trip/city} (${/trip/nights} nights)' },
      },
      ctx,
    );
    expect(formatted).toBe('Item #3: Osaka (4 nights)');

    expect(
      evaluateFunctionCall(
        {
          '@call': 'regex',
          args: { value: { '@path': '/contact/phone' }, pattern: '^\\d{10}$' },
        },
        ctx,
      ),
    ).toBe(true);

    expect(evaluateFunctionCall({ '@call': '@index', args: { offset: 1 } }, ctx)).toBe(3);
  });

  it('never throws on invalid regex patterns and rejects data-bound unsafe URLs', () => {
    const ctx = {
      dataModel: {
        badUrl: 'javascript:alert(1)',
        goodUrl: 'https://speakui.dev/docs',
      },
    };

    expect(
      evaluateFunctionCall({ '@call': 'regex', args: { value: 'abc', pattern: '[unclosed' } }, ctx),
    ).toBe(false);

    expect(resolveSafeUrl({ '@path': '/badUrl' }, ctx)).toBeUndefined();
    expect(resolveSafeUrl({ '@path': '/goodUrl' }, ctx)).toBe('https://speakui.dev/docs');
  });

  it('evaluates @checks rules and resolves action context bindings', () => {
    const ctx = {
      dataModel: {
        form: { email: 'ada@example.com', agreed: false },
      },
    };

    const checks = evaluateChecks(
      [
        {
          condition: {
            '@call': 'regex',
            args: { value: { '@path': '/form/email' }, pattern: '^[^@]+@[^@]+\\.[^@]+$' },
          },
          message: 'Invalid email',
        },
        {
          condition: { '@path': '/form/agreed' },
          message: 'Must accept terms',
        },
      ],
      ctx,
    );

    expect(checks.valid).toBe(false);
    expect(checks.messages).toEqual(['Must accept terms']);

    const resolvedCtx = resolveContextObject(
      {
        email: { '@path': '/form/email' },
        summary: { '@call': 'formatString', args: { value: 'Submitted by ${/form/email}' } },
      },
      ctx,
    );
    expect(resolvedCtx).toEqual({
      email: 'ada@example.com',
      summary: 'Submitted by ada@example.com',
    });
  });

  it('resolves template-scoped relative paths alongside root JSON pointers', () => {
    expect(isValidBindingPath('name')).toBe(true);
    expect(isValidBindingPath('details/rate')).toBe(true);
    expect(isValidBindingPath('/trip/~2bad')).toBe(false);
    expect(isValidBindingPath('  ')).toBe(false);
    expect(resolveScopedPath('/trip/filteredHotels/1', 'name')).toBe('/trip/filteredHotels/1/name');
    expect(resolveScopedPath('/trip/filteredHotels/1', '/trip/nights')).toBe('/trip/nights');

    const ctx = {
      dataModel: {
        trip: {
          nights: 3,
          filteredHotels: [
            { name: 'Le Petit Plateau Inn', rate: 145, totalPrice: 435 },
            { name: 'Hôtel Vieux-Port', rate: 175, totalPrice: 525 },
          ],
        },
      },
      index: 1,
      scopePath: '/trip/filteredHotels/1',
    };

    expect(resolveDynamicString({ '@path': 'name' }, ctx)).toBe('Hôtel Vieux-Port');
    expect(
      resolveDynamicString(
        {
          '@call': 'formatString',
          args: { value: '${name}: $${rate}/night · $${totalPrice} for ${/trip/nights} nights' },
        },
        ctx,
      ),
    ).toBe('Hôtel Vieux-Port: $175/night · $525 for 3 nights');
  });
});
