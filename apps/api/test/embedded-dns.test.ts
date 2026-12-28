import dns from 'node:dns';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureDnsServers } from '@api/embedded/dns';

describe('DNS servers of the embedded server', () => {
  let system: string[];
  beforeEach(() => {
    system = dns.getServers();
  });
  afterEach(() => dns.setServers(system));

  it('uses public servers when Node only knows the loopback address (Android)', () => {
    for (const none of [['127.0.0.1'], ['127.0.0.1', '::1'], ['[::1]:5353']]) {
      dns.setServers(none);
      ensureDnsServers();
      expect(dns.getServers()).toEqual(['1.1.1.1', '8.8.8.8']);
    }
  });

  it("keeps the phone's own servers when Node knows them", () => {
    dns.setServers(['192.168.1.1', '127.0.0.1']);
    ensureDnsServers();
    expect(dns.getServers()).toEqual(['192.168.1.1', '127.0.0.1']);
  });
});
