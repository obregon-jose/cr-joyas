/* Service worker del panel: recibe las notificaciones push aunque el sitio esté cerrado. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (_) {
    d = { title: "Nuevo pedido", body: event.data ? event.data.text() : "" };
  }
  const title = d.title || "Nuevo pedido";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || "",
      icon: d.icon || "/icon-192.png",
      tag: d.tag || "pedido",
      renotify: true, // vuelve a sonar/vibrar aunque ya haya otra del mismo tipo
      requireInteraction: true, // en escritorio se queda hasta que la cierres
      vibrate: [250, 120, 250, 120, 500],
      data: { url: d.url || "/dashboard/admin?tab=orders" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/dashboard/admin?tab=orders";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.indexOf(self.location.origin) === 0 && "focus" in c) {
          if ("navigate" in c) c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});