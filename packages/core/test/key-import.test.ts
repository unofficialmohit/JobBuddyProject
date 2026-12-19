import { describe, expect, it } from 'vitest';
import { keyImportTemplate, parseKeyImport, PROVIDER_KEYS, type ProviderName } from '@jobbuddy/shared';

const SOURCES: ProviderName[] = ['adzuna', 'jooble', 'findwork'];
const FINDERS: ProviderName[] = ['hunter', 'tomba', 'snov', 'apollo', 'getprospect', 'skrap', 'leadmagic', 'prospeo'];

describe('key import', () => {
  it('builds the template from PROVIDER_KEYS with empty values', () => {
    expect(JSON.parse(keyImportTemplate(SOURCES))).toEqual({
      adzuna_app_id: '',
      adzuna_app_key: '',
      jooble_api_key: '',
      findwork_api_key: '',
    });
    const finders = Object.keys(JSON.parse(keyImportTemplate(FINDERS)) as object);
    expect(finders).toEqual([
      'hunter_api_key',
      'tomba_api_key',
      'tomba_secret',
      'snov_client_id',
      'snov_client_secret',
      'apollo_api_key',
      'getprospect_api_key',
      'skrap_api_key',
      'leadmagic_api_key',
      'prospeo_api_key',
    ]);
    expect(finders).toHaveLength(FINDERS.reduce((n, p) => n + PROVIDER_KEYS[p].length, 0));
  });

  it('the untouched template imports nothing', () => {
    expect(parseKeyImport(keyImportTemplate(FINDERS), FINDERS)).toEqual({ ok: true, values: {}, count: 0 });
  });

  it('reads strict JSON, ignoring empty values', () => {
    const r = parseKeyImport('{"adzuna_app_id":" abc ","adzuna_app_key":"","jooble_api_key":"k1"}', SOURCES);
    expect(r).toEqual({ ok: true, count: 2, values: { adzuna: { appId: 'abc' }, jooble: { apiKey: 'k1' } } });
  });

  it('tolerates unquoted keys, single quotes, trailing commas and comments', () => {
    const text = `{
      // my keys
      adzuna_app_id: "id1",
      'findwork_api_key': 'fw',
      jooble_api_key: 12345, /* number */
    }`;
    expect(parseKeyImport(text, SOURCES)).toEqual({
      ok: true,
      count: 3,
      values: { adzuna: { appId: 'id1' }, findwork: { apiKey: 'fw' }, jooble: { apiKey: '12345' } },
    });
  });

  it('rejects unknown names (including another group) and lists only the names', () => {
    const r = parseKeyImport('{ hunter_api_key: "secret-value", jooble_api_key: "x", nope: "y" }', SOURCES);
    expect(r).toEqual({ ok: false, error: 'unknown', unknown: ['hunter_api_key', 'nope'] });
    expect(JSON.stringify(r)).not.toContain('secret-value');
  });

  it('reports broken syntax', () => {
    for (const bad of [
      '',
      'not json',
      '{ a: ',
      '{ "a" "b" }',
      '[1,2]',
      '{ jooble_api_key: "x" } trailing',
      '{ jooble_api_key: "x }',
    ])
      expect(parseKeyImport(bad, SOURCES)).toMatchObject({ ok: false, error: 'syntax' });
  });
});
