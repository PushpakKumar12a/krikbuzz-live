const CACHE_SHELL = "krikbuzz-shell-v1";
const CACHE_STATIC = "krikbuzz-static-v1";
const CACHE_PAGES = "krikbuzz-pages-v1";
const ACTIVE_CACHES = new Set([CACHE_SHELL, CACHE_STATIC, CACHE_PAGES]);

const PRECACHE_URLS = [
  "/offline",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/logo.png",
];

const AUTH_ROUTES = new Set(["/login", "/signup", "/forgot-password", "/reset-password"]);
const SMALL_PUBLIC_IMAGES = /^\/(icons\/|logo\.png$|in\.png$|nz\.png$|au\.png$|za\.png$)/;

function shouldBypass(request, url) {
  if (request.method !== "GET") return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers.has("authorization")) return true;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/ws") || url.pathname.startsWith("/socket.io")) return true;
  if (AUTH_ROUTES.has(url.pathname)) return true;
  return false;
}

function isCacheablePagePath(path) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return false;
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return false;
  if (url.pathname.startsWith("/ws") || url.pathname.startsWith("/socket.io")) return false;
  return !AUTH_ROUTES.has(url.pathname);
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_SHELL).then(cache => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith("krikbuzz-") && !ACTIVE_CACHES.has(key))
            .map(key => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", event => {
  const data = event.data;
  if (!data || data.type !== "CACHE_PAGE") return;

  const tasks = [];
  if (isCacheablePagePath(data.path)) {
    const pathname = new URL(data.path, self.location.origin).pathname;
    tasks.push(
      caches.open(CACHE_PAGES).then(async cache => {
        if (await cache.match(pathname)) return;
        const response = await fetch(pathname, { credentials: "same-origin" });
        const contentType = response.headers.get("content-type") || "";
        if (response.ok && contentType.includes("text/html")) {
          await cache.put(pathname, response);
        }
      }),
    );
  }

  if (Array.isArray(data.assets)) {
    const assetUrls = data.assets
      .filter(raw => typeof raw === "string")
      .map(raw => {
        try {
          return new URL(raw, self.location.origin);
        } catch {
          return null;
        }
      })
      .filter(url => url && url.origin === self.location.origin && url.pathname.startsWith("/_next/static/"))
      .map(url => url.href);
    if (assetUrls.length) {
      tasks.push(
        caches.open(CACHE_STATIC).then(async cache => {
          await Promise.all(
            assetUrls.map(async href => {
              if (await cache.match(href)) return;
              const response = await fetch(href, { credentials: "same-origin" }).catch(() => null);
              if (response && response.ok) await cache.put(href, response);
            }),
          );
        }),
      );
    }
  }

  if (tasks.length) {
    event.waitUntil(Promise.allSettled(tasks));
  }
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (shouldBypass(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const contentType = response.headers.get("content-type") || "";
          if (response.ok && contentType.includes("text/html")) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_PAGES).then(cache => cache.put(url.pathname, copy)));
          }
          return response;
        })
        .catch(async () => {
          const pageCache = await caches.open(CACHE_PAGES);
          const cached = await pageCache.match(url.pathname);
          if (cached) return cached;
          const shellCache = await caches.open(CACHE_SHELL);
          const offline = await shellCache.match("/offline");
          return offline || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
        }),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE_STATIC).then(async cache => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) event.waitUntil(cache.put(request, response.clone()));
        return response;
      }),
    );
    return;
  }

  if (SMALL_PUBLIC_IMAGES.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_SHELL).then(async cache => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then(response => {
            if (response.ok) event.waitUntil(cache.put(request, response.clone()));
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});

function safeNotificationPath(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.startsWith("/") || rawUrl.startsWith("//")) {
    return "/matches/demo";
  }
  return rawUrl;
}

self.addEventListener("push", event => {
  let payload = {
    title: "Krikbuzz Live wicket alert",
    body: "A wicket just fell. Tap to open the live match.",
    url: "/matches/demo",
    tag: "wicket-alert",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
          url: safeNotificationPath(parsed.url),
          tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text.slice(0, 200);
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const targetPath = safeNotificationPath(event.notification.data && event.notification.data.url);
  const targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.navigate(targetUrl).then(() => client.focus()).catch(() => client.focus());
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
