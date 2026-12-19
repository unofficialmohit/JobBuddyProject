import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { providerEnvName, readProviderKeysFromEnv } from '@core/config';
import { createSecretBox, secretHint } from '@core/security/secrets';

describe('secret box (AES-256-GCM)', () => {
  const box = createSecretBox(crypto.randomBytes(32));

  it('round-trips and uses a fresh IV every time', () => {
    const a = box.encrypt('abcd efgh ijkl mnop');
    const b = box.encrypt('abcd efgh ijkl mnop');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1:/);
    expect(box.decrypt(a)).toBe('abcd efgh ijkl mnop');
    expect(box.decrypt(b)).toBe('abcd efgh ijkl mnop');
  });

  it('fails clearly with the wrong key or a tampered value', () => {
    const stored = box.encrypt('secret');
    const other = createSecretBox(crypto.randomBytes(32));
    expect(() => other.decrypt(stored)).toThrow(/could not be decrypted/);
    const [v, iv, tag, ct] = stored.split(':');
    const tampered = [v, iv, tag, Buffer.from('xxxx').toString('base64') + ct].join(':');
    expect(() => box.decrypt(tampered)).toThrow(/could not be decrypted/);
    expect(() => box.decrypt('plain-text')).toThrow(/unknown format/);
  });

  it('hints show at most the last 4 characters', () => {
    expect(secretHint('abcd efgh ijkl mnop')).toBe('••••mnop');
    expect(secretHint('short')).toBe('••••');
  });
});

describe('provider keys from .env', () => {
  it('maps provider fields to env names', () => {
    expect(providerEnvName('hunter', 'apiKey')).toBe('HUNTER_API_KEY');
    expect(providerEnvName('tomba', 'secret')).toBe('TOMBA_SECRET');
    expect(providerEnvName('snov', 'clientId')).toBe('SNOV_CLIENT_ID');
    expect(providerEnvName('adzuna', 'appKey')).toBe('ADZUNA_APP_KEY');
  });

  it('reads only non-empty values', () => {
    const keys = readProviderKeysFromEnv({
      HUNTER_API_KEY: 'h1',
      TOMBA_API_KEY: ' ',
      GETPROSPECT_API_KEY: 'g1',
      SKRAP_API_KEY: 's1',
      LEADMAGIC_API_KEY: 'l1',
      PROSPEO_API_KEY: 'p1',
      UNRELATED: 'x',
    });
    expect(keys).toEqual({
      hunter: { apiKey: 'h1' },
      getprospect: { apiKey: 'g1' },
      skrap: { apiKey: 's1' },
      leadmagic: { apiKey: 'l1' },
      prospeo: { apiKey: 'p1' },
    });
  });
});
