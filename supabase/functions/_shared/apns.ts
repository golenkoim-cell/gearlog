// Apple Push Notification service sender (token-based auth, .p8 key). Deno edge runtime.
// Secrets: APNS_KEY_P8 (contents of AuthKey_XXXX.p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID.
// Verify in M4: Deno's fetch must negotiate HTTP/2 with api.push.apple.com (APNs requires it).

const HOSTS = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' } as const;

let cached: { jwt: string; at: number } | null = null;

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function providerToken(): Promise<string> {
  // Apple accepts a token for up to 60 min and rejects refreshing more than every 20 min: reuse for 50.
  if (cached && Date.now() - cached.at < 50 * 60_000) return cached.jwt;
  const pem = Deno.env.get('APNS_KEY_P8')!;
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: Deno.env.get('APNS_KEY_ID') }));
  const claims = b64url(JSON.stringify({ iss: Deno.env.get('APNS_TEAM_ID'), iat: Math.floor(Date.now() / 1000) }));
  // WebCrypto returns the raw r||s signature, which is what JWS ES256 expects.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${header}.${claims}`));
  cached = { jwt: `${header}.${claims}.${b64url(sig)}`, at: Date.now() };
  return cached.jwt;
}

export interface ApnsAlert {
  title: string;
  body: string;
  /** UNNotificationCategory identifier registered by the app (actions). */
  category?: string;
  threadId?: string;
  data?: Record<string, unknown>;
}

/** Returns 'ok', 'gone' (token invalid → delete it) or 'error'. */
export async function sendApns(token: string, env: 'sandbox' | 'production', alert: ApnsAlert): Promise<'ok' | 'gone' | 'error'> {
  const res = await fetch(`${HOSTS[env]}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await providerToken()}`,
      'apns-topic': Deno.env.get('APNS_BUNDLE_ID')!,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      aps: {
        alert: { title: alert.title, body: alert.body },
        sound: 'default',
        ...(alert.category ? { category: alert.category } : {}),
        ...(alert.threadId ? { 'thread-id': alert.threadId } : {}),
      },
      ...alert.data,
    }),
  });
  if (res.ok) return 'ok';
  if (res.status === 410) return 'gone';
  const reason = await res.json().then((j) => j.reason).catch(() => '');
  return reason === 'BadDeviceToken' || reason === 'Unregistered' ? 'gone' : 'error';
}
