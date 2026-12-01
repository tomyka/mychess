// Chrome on Android offers "Install app" only to a site with a service worker
// that has a fetch handler. This one caches nothing and changes no request: the
// network answers every one, so a deploy is never held back by a stale copy.
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', () => {});
