// Web Push opt-in. On iPhone this only works after "Add to Home Screen" (iOS 16.4+), and the
// permission prompt must come from a user tap — call enablePush() from a button handler.
import { supabase } from './supabase.ts';

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** True when running as an installed Home Screen app (required for push on iOS). */
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function enablePush(): Promise<'enabled' | 'denied' | 'unsupported' | 'install-first'> {
  if (!pushSupported()) return isStandalone() ? 'unsupported' : 'install-first';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(import.meta.env.VITE_VAPID_PUBLIC_KEY),
    }));
  const json = sub.toJSON();
  const { data: user } = await supabase.auth.getUser();
  await supabase.from('push_subscriptions').upsert(
    {
      user_id: user.user!.id,
      endpoint: json.endpoint!,
      p256dh: json.keys!.p256dh,
      auth: json.keys!.auth,
      user_agent: navigator.userAgent,
    },
    { onConflict: 'endpoint' },
  );
  return 'enabled';
}
