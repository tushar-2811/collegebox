// Web push uses a VAPID key pair (set in the environment). Without it, notifications are simply off: the app hides
// the prompts and sends nothing.
export function pushPublicKey() {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  return key && process.env.VAPID_PRIVATE_KEY?.trim() ? key : null;
}

// Push subscriptions must point at a real browser push service, never an arbitrary address (the server makes a
// request to it for every notification).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

export function isPushServiceEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}
