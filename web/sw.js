// Never store private pages or API responses. Only navigations have an offline fallback.
self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const r = event.request;
  if (r.mode !== "navigate" || new URL(r.url).origin !== self.location.origin)
    return;
  event.respondWith(
    fetch(r).catch(
      () =>
        new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>观数</title><main style="font:17px system-ui;text-align:center;padding:20vh 6%;color:#115749"><h1>暂时离线</h1><p>连接恢复后可查看个人数据。</p><a href="/">重新连接</a></main>',
          {
            headers: {
              "Content-Type": "text/html;charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
