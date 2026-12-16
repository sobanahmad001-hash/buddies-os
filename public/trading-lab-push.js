self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Trading Lab · Gold", {
    body:"Open the alert inbox to check current conditions or verify your phone test.",
    icon:"/icon-192.png",tag:"trading-lab-gold"
  }));
});
self.addEventListener("notificationclick",event=>{
 if(!["trading-lab-gold","trading-lab-delivery-test"].includes(event.notification.tag))return;
 event.notification.close();
 event.waitUntil(clients.openWindow("/app/trading-lab?view=alerts"));
});
