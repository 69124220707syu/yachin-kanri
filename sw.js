// 他のアプリから「共有」で届いたスクショを受け取って、画面に渡す
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'POST' || !u.pathname.endsWith('/share')) return;
  e.respondWith((async () => {
    const form = await e.request.formData();
    const files = form.getAll('images').filter(f => f && f.size);
    const c = await caches.open('yk-share');
    for (const k of await c.keys()) await c.delete(k);
    await Promise.all(files.map((f, i) => c.put(new Request('./shared-' + i), new Response(f, { headers: { 'content-type': f.type || 'image/png' } }))));
    return Response.redirect(new URL('./?shared=' + files.length, self.registration.scope).href, 303);
  })());
});
