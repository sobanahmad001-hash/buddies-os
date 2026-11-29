"use client";
import { useEffect, useState } from "react";

import type { MarkupTrack } from "@/lib/trading-lab/xm-markup-tracker";
const xmTime = (t:number) => new Date(t*1000).toISOString().slice(0,16).replace("T"," ");
type Snapshot = {tracker?:MarkupTrack|null;receivedAt:string|null; current?:{volume:number;time:number}; lastClosed?:{time:string;volume:number}; analysis?:string};
export default function XmVolume({onClose}:{onClose:(time:string)=>void}) {
  const [feed,setFeed]=useState<Snapshot|null>(null);
  const [error,setError]=useState("");
  const [token,setToken]=useState("");
  useEffect(()=>{
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response=await fetch("/api/trading-lab/mt5",{cache:"no-store"});
        if(!response.ok) throw Error("XM feed unavailable");
        const body=await response.json();
        if(active){setFeed(body);setError("");if(body.lastClosed)onClose(body.lastClosed.time);}
      } catch {if(active)setError("XM feed unavailable");}
      if(active)timer=setTimeout(refresh,10000);
    }
    void refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[onClose]);
  async function pair() {
    try {
      const res=await fetch("/api/trading-lab/mt5",{method:"POST"});
      if(!res.ok)throw Error();
      setToken((await res.json()).token);
    } catch {setError("Could not pair desktop");}
  }
  return <section className="rounded-xl border border-line bg-surface p-4">
    <h2 className="font-bold">XM GOLD · hourly tick volume</h2>
    {feed?.receivedAt && <><p>Latest bar · {feed.current?.volume.toLocaleString()} ticks · {new Date(feed.current!.time*1000).toISOString().slice(0,16).replace("T"," ")} XM time</p>
    <p>Last confirmed close · {feed.lastClosed?.volume.toLocaleString()} ticks · {feed.lastClosed?.time.replace("T"," ")} XM time</p>
    <p>{feed.analysis}</p><p>{Date.now()-Date.parse(feed.receivedAt)>45000?"Desktop feed stale":"Desktop connected"} · received {new Date(feed.receivedAt).toLocaleTimeString()}</p></>}
    {feed?.tracker && <section className="my-3 border-t border-line pt-3"><h3 className="font-bold">Hourly markup tracker · {feed.tracker.stage}</h3><p>{feed.tracker.reason}</p><p>Resistance {feed.tracker.resistance} · Support {feed.tracker.support}</p><p className="text-xs text-muted">Candidate {xmTime(feed.tracker.anchor)} · Status since {xmTime(feed.tracker.changed)} · Last evaluated bar {xmTime(feed.tracker.checked)} XM time</p></section>}
    {error && <p role="status">{error}</p>}
    <details><summary>Pair desktop sender</summary><p>Creating a new sender key replaces the previous key.</p>
    <button onClick={pair}>Create sender key</button>{token && <input aria-label="Sender key" readOnly value={token} onFocus={e=>e.target.select()}/>}</details>
  </section>;
}
