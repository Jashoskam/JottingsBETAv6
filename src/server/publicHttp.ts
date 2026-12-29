import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns/promises';
import { Readable, Transform } from 'node:stream';

type Address = { address: string; family: number };
type Resolver = (hostname: string) => Promise<Address[]>;

export function isPublicIpv4(address: string): boolean {
  if (!net.isIPv4(address)) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export function parsePublicUrl(raw: string | URL, allowHttp = false): URL {
  if (String(raw).length > 2048) throw new Error('Invalid or oversized URL.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) throw new Error('Unsupported protocol.');
  if (url.username || url.password || url.hash) throw new Error('Invalid URL credentials or fragment.');
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || !host.includes('.') ||
      ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'].some(s => host.endsWith(s))) {
    throw new Error('Blocked internal hostname.');
  }
  if (net.isIP(host) && !isPublicIpv4(host)) throw new Error('Blocked non-public IP address.');
  if (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80')) throw new Error('Blocked non-standard public port.');
  return url;
}

export async function resolvePublicEndpoint(raw: string | URL, options: {
  allowHttp?: boolean; signal?: AbortSignal; resolver?: Resolver;
} = {}): Promise<{ url: URL; addresses: string[] }> {
  const url = parsePublicUrl(raw, options.allowHttp);
  const host = url.hostname.replace(/\.$/, '');
  if (net.isIPv4(host)) return { url, addresses: [host] };
  const resolver = options.resolver ?? ((hostname) => dns.lookup(hostname, { all: true, family: 4 }));
  const timeout = AbortSignal.timeout(4000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  try {
    const records = await Promise.race([
      resolver(host),
      new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error('DNS lookup timed out or cancelled.'));
        signal.addEventListener('abort', onAbort, { once: true });
      }),
    ]);
    if (!records.length || records.some(r => r.family !== 4 || !isPublicIpv4(r.address))) throw new Error('Blocked private or unresolved DNS target.');
    return { url, addresses: records.map(r => r.address) };
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

export interface PublicRequestOptions {
  method: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  redirect?: 'error' | 'manual';
  allowHttp?: boolean;
  maxBytes?: number;
}

/** Pins the actual socket to an approved address. TLS still verifies the original hostname. */
export async function fetchPinnedPublicUrl(raw: string | URL, options: PublicRequestOptions): Promise<Response> {
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(30000);
  const { url, addresses } = await resolvePublicEndpoint(raw, { allowHttp: options.allowHttp, signal });
  const selected = addresses[0];
  const maxBytes = options.maxBytes ?? 12 * 1024 * 1024;
  const headers = Object.fromEntries(Object.entries(options.headers || {}).filter(([key]) =>
    !['host', 'connection', 'proxy-authorization', 'transfer-encoding', 'content-length', 'accept-encoding'].includes(key.toLowerCase())));
  headers['Accept-Encoding'] = 'identity';
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request(url, {
      method: options.method, headers, family: 4, agent: false, signal,
      lookup: (_hostname, _options, callback) => callback(null, selected, 4),
    }, incoming => {
      const status = incoming.statusCode || 502;
      if (status >= 300 && status < 400 && options.redirect !== 'manual') {
        incoming.destroy();
        return reject(new Error('Upstream redirects are not permitted.'));
      }
      const responseHeaders = new Headers();
      try {
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (Array.isArray(value)) value.forEach(item => responseHeaders.append(key, item));
          else if (value !== undefined) responseHeaders.set(key, value);
        }
        if (options.method === 'HEAD' || [204, 205, 304].includes(status)) {
          incoming.destroy();
          return resolve(new Response(null, { status, headers: responseHeaders }));
        }
        if (Number(incoming.headers['content-length'] || 0) > maxBytes) {
          incoming.destroy();
          return reject(new Error('Upstream response exceeds size limit.'));
        }
        let bytes = 0;
        const bounded = new Transform({
          transform(chunk, _encoding, callback) {
            bytes += chunk.length;
            if (bytes > maxBytes) callback(new Error('Upstream response exceeds size limit.'));
            else callback(null, chunk);
          }
        });
        incoming.on('error', err => bounded.destroy(err));
        bounded.on('close', () => incoming.destroy());
        incoming.pipe(bounded);
        resolve(new Response(Readable.toWeb(bounded) as unknown as BodyInit, { status, headers: responseHeaders }));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    });
    request.on('upgrade', (_res, socket) => { socket.destroy(); reject(new Error('Protocol upgrades are blocked.')); });
    request.on('error', reject);
    request.end(options.body);
  });
}

/** A configured secret is only usable on its official provider origin. */
export function selectProviderKey(endpoint: string, officialOrigin: string, userKey?: string, serverKey?: string): string {
  const supplied = (userKey || '').trim();
  if (supplied) return supplied;
  return new URL(endpoint).origin === officialOrigin ? (serverKey || '').trim() : '';
}
