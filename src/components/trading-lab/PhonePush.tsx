"use client";
import {useState} from "react";

async function api(body?:object){
  const r=await fetch("/api/trading-lab/push",body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});
  const result=await r.json();
  if(!r.ok)throw new Error(result.error??"Phone push is unavailable.");
  return result;
}

export default function PhonePush(){
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  async function act(action:"enable"|"test"|"status"){
    setBusy(true);
    try{
      if(!("Notification" in window && "serviceWorker" in navigator && "PushManager" in window))throw new Error("On iPhone, add Buddies to your Home Screen and open it there. On Android, open the Lab in Chrome.");
      if(action==="enable" && await Notification.requestPermission()!=="granted")throw new Error("Allow notifications for Buddies in your device settings.");
      const registration=await navigator.serviceWorker.getRegistration();
      if(!registration?.active)throw new Error("Reload Trading Lab after installation and retry.");
      let subscription=await registration.pushManager.getSubscription();
      if(!subscription && action==="enable"){
        const {key}=await api();
        const bytes=Uint8Array.from(atob(key.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
        subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
      }
      if(!subscription)throw new Error("Enable this phone first.");
      const result=await api({action,endpoint:subscription.endpoint});
      setMessage(action==="test"?"Test scheduled. Close the Lab now. Your notification should arrive in about 25 seconds.":action==="enable"?"Phone enabled. Tap Send test alert.":"Latest test status: "+result.status);
    }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
  }
  return <details className="rounded-xl border border-line bg-surface p-3 text-sm"><summary>Phone notifications</summary>
    <p className="my-2">Enable this phone, then send a test and close Trading Lab.</p>
    <div className="flex flex-wrap gap-3">{(["enable","test","status"] as const).map((a,i)=><button key={a} type="button" disabled={busy} onClick={()=>void act(a)} className="rounded border border-line px-3 py-2">{["Enable this phone","Send test alert","Check delivery status"][i]}</button>)}</div>
    <p role="status">{message}</p></details>;
}
