// Shows a message on the shop owner's phone when a job arrives. It does nothing else: no page, no file and
// no request of the site passes through here.

addEventListener("install", () => skipWaiting());

addEventListener("push", (event) => event.waitUntil(tell()));

async function tell() {
  const lists = await jobLists();
  for (const list of lists) list.postMessage("new job"); // an open list looks at once
  const news = await fetch("/api/push").then((res) => (res.ok ? res.json() : null)).catch(() => null);
  // Always shows something: phones take the permission away from sites that stay silent.
  await registration.showNotification(news?.title ?? "New job", {
    body: news?.body ?? "Open WeDesk to see it.",
    icon: "/icon-192.png",
    tag: "job", // one message that is brought up to date, not ten
    renotify: true,
    silent: lists.some((list) => list.visibilityState === "visible"), // the open list already rings
  });
}

addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(jobLists().then(([list]) => (list ? list.focus() : clients.openWindow("/dashboard"))));
});

const jobLists = async () => (await clients.matchAll({ type: "window", includeUncontrolled: true })).filter((page) => new URL(page.url).pathname === "/dashboard");
