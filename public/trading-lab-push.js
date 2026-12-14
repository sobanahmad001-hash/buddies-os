self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Trading Lab · test alert", {
    body:"Your phone received the closed-Lab delivery test. Tap to open Trading Lab.",
    icon:"/icon-192.png", tag:"trading-lab-delivery-test"
  }));
});
self.addEventListener("notificationclick", event => {
  if(event.notification.tag!=="trading-lab-delivery-test")return;
  event.notification.close();
  event.waitUntil(clients.openWindow("/app/trading-lab"));
});
