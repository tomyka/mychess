// Chrome on Android offers "Install app" only to a site with a service worker
// that has a fetch handler. This one caches nothing and changes no request:
// the network answers every one, so a deploy is never held back by a stale
// copy. It is a route, not a file in public/, so it is built and checked
// like the rest of the app.
const SERVICE_WORKER = `self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', () => undefined);
`;

export const dynamic = 'force-static';

export function GET(): Response {
  return new Response(SERVICE_WORKER, {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      // A browser rechecks its worker on every start: never serve a stale one.
      'cache-control': 'no-cache',
    },
  });
}
