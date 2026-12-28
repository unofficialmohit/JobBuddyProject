import dns from 'node:dns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMxCheck } from '@core/modules/contacts/website';
import { createHttp } from '@core/modules/jobs/http';

describe('mail server check without a DNS server', () => {
  let system: string[];
  beforeEach(() => {
    system = dns.getServers();
    dns.setServers(['127.0.0.1:1']); // nothing listens there: refused at once, as on Android
  });
  afterEach(() => dns.setServers(system));

  it('asks over HTTPS instead, once per domain', async () => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(Response.json(url.includes('name=mail.dev') ? { Answer: [{ type: 15 }] } : { Status: 3 })),
    );
    const hasMx = createMxCheck(createHttp({ fetch }));
    expect(await hasMx('mail.dev')).toBe(true);
    expect(await hasMx('nomail.dev')).toBe(false);
    expect(await hasMx('mail.dev')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
