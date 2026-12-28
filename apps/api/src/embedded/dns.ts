import dns from 'node:dns';

/** Cloudflare and Google */
const PUBLIC_DNS = ['1.1.1.1', '8.8.8.8'];
const isLoopback = (server: string) => /^(127\.|\[?::1\]?(:|$))/.test(server);

/**
 * Android does not tell Node which DNS servers the phone uses. Node then asks 127.0.0.1, where nothing answers, and
 * every dns.resolve*() call fails with ECONNREFUSED (connecting to hosts is not affected: that goes through the
 * system). Without a real server, use public ones. Call it before anything resolves a name.
 */
export function ensureDnsServers(): void {
  if (dns.getServers().every(isLoopback)) dns.setServers(PUBLIC_DNS);
}
