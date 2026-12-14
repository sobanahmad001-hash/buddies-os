"use client";
import XmPerformance from "./XmPerformance";
import type { XmFill as Fill } from "@/lib/trading-lab/xm-outcomes";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";

type Summary={change:number;ticks:number};
type EventRow={name:string;utc:string;source:"BEA"|"BLS"|"Fed"|"MetaQuotes"|"FXStreet";kind?:string;url?:string;values?:{actual:string;forecast:string;previous:string;surprise?:string};symbol:string;status:string;before:Summary|null;after:Summary|null;reaction:string};
type Calendar={asOf:string;offsetHours:number|null;unavailable?:string[];events:EventRow[]};
const sources={Fed:"https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",FXStreet:"https://www.fxstreet.com/news",MetaQuotes:"https://www.mql5.com/en/economic-calendar",BEA:"https://www.bea.gov/news/schedule",BLS:"https://www.bls.gov/schedule/"};
const clock=(ms:number)=>new Date(ms).toISOString().slice(0,16).replace("T"," ");
const number=(v:number)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:4});

export default function XmRecords({view}:{view:"calendar"|"journal"}) {
  const [symbol,setSymbol]=useState("GOLD"),[fills,setFills]=useState<Fill[]>([]),[calendar,setCalendar]=useState<Calendar|null>(null);
  const [message,setMessage]=useState("Loading XM records…");
  useEffect(()=>{
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    const db=createClient();
    async function read(){
      try{
        if(view==="calendar"){
          const {data,error}=await db.from("trading_xm_calendar").select("snapshot").maybeSingle();
          if(error)throw error;
          if(active)setCalendar(data?.snapshot??null);
        }else{
          const records:Fill[]=[];
          for(let start=0;;start+=500){
            const {data,error}=await db.from("trading_xm_fills").select("ticket,position_id,symbol,time_msc,side,lots,price,commission,fee,swap,profit,currency,entry_kind").eq("symbol",symbol).order("time_msc",{ascending:false}).order("ticket").range(start,start+499);
            if(error)throw error;
            records.push(...(data??[]));
            if(!active||!data||data.length<500)break;
          }
          if(active)setFills(records);
        }
        if(active)setMessage("");
      }catch{if(active)setMessage("XM records could not be loaded.");}
      if(active)timer=setTimeout(read,60000);
    }
    void read();return ()=>{active=false;clearTimeout(timer);};
  },[view,symbol]);
  const grouped=new Map<string,Fill[]>();
  for(const fill of fills.filter(f=>f.symbol===symbol)){
    if(!grouped.has(fill.position_id))grouped.set(fill.position_id,[]);
    grouped.get(fill.position_id)!.push(fill);
  }
  const events=(calendar?.events??[]).filter(e=>e.symbol===symbol);
  const latest=events.filter(e=>Date.parse(e.utc)<=Date.now()).sort((a,b)=>b.utc.localeCompare(a.utc));
  const upcoming=events.filter(e=>Date.parse(e.utc)>Date.now()).sort((a,b)=>a.utc.localeCompare(b.utc));
  const windows=new Map<string,EventRow[]>();
  for(const event of latest){
    const group=windows.get(event.utc)??[];
    group.push(event);
    windows.set(event.utc,group);
  }
  return <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{view==="journal"?"XM trading history":"Economic releases and market reactions"}</h2><select aria-label="XM instrument" className="rounded border border-line bg-canvas p-2" value={symbol} onChange={e=>setSymbol(e.target.value)}><option>GOLD</option><option>ETHUSD</option></select></div>
    {message&&<p role="status">{message}</p>}
    {view==="journal"?<>{!message && <XmPerformance groups={grouped}/>}<p className="text-sm">{grouped.size} positions · {fills.filter(f=>f.symbol===symbol).length} imported fills · XM broker time</p>
    {Array.from(grouped,([id,rows])=><details key={id} className="border-t border-line py-2"><summary>{clock(rows[0].time_msc)} · Position {id} · {rows.length} fills</summary>{rows.map(f=><p key={f.ticket} className="my-2 text-sm">{clock(f.time_msc)} · {f.side} {number(f.lots)} lots at {number(f.price)} · {["entry","exit","reversal","close by"][f.entry_kind]} · Deal {f.ticket}<br/>Profit {number(f.profit)} · Commission {number(f.commission)} · Swap {number(f.swap)} · Fee {number(f.fee)} {f.currency}</p>)}</details>)}</>:
    <><p className="text-sm">XM one-minute bars show price and tick activity for 15 minutes on each side. Headlines use publication time. For a mid-minute headline, the partial minute is excluded.</p>
    <p className="text-sm">Partial calendar coverage. An empty window can still contain untracked events.</p>
    {calendar&&<p className="text-xs text-muted">Updated {clock(Date.parse(calendar.asOf))} UTC · XM clock {calendar.offsetHours===null?"unverified":`UTC+${calendar.offsetHours}`}</p>}
    {!!calendar?.unavailable?.length && <p role="status">Source refresh unavailable: {calendar.unavailable.join(", ")}</p>}
    {upcoming.length>0&&<details><summary>Upcoming releases ({upcoming.length})</summary>{upcoming.map(e=><p key={e.source+e.name+e.utc}>{clock(Date.parse(e.utc))} UTC · {e.name}</p>)}</details>}
    {Array.from(windows,([utc,group],i)=>{
      const e=group[0];
      const overlaps=latest.some(other=>other.utc!==utc && Math.abs(Date.parse(other.utc)-Date.parse(utc))<1800000);
      return <details key={utc} open={i===0} className="border-t border-line py-2"><summary>{clock(Date.parse(utc))} UTC · {group.length===1?e.name:group.length+" reports in one window"} · {e.reaction||e.status}</summary>
        {group.map(row=><div key={row.source+row.name} className="my-2"><a className="underline" href={row.url??sources[row.source]}>{row.name}</a> · {row.source} · {row.kind??"Scheduled release"}
          {row.values&&<p className="text-sm">Actual {row.values.actual||"unavailable"} · MetaQuotes forecast {row.values.forecast||"unavailable"} · Previous {row.values.previous||"unavailable"}{row.values.surprise?" · Actual minus forecast "+row.values.surprise:""}</p>}</div>)}
        {e.before&&e.after&&<p className="my-2 text-sm">Before: {number(e.before.change)} points · {number(e.before.ticks)} ticks<br/>After: {number(e.after.change)} points · {number(e.after.ticks)} ticks</p>}
        <p className="text-xs text-muted">{e.status}{group.length>1?" · These reports share the same observed move.":""}{overlaps?" · Another tracked window overlaps this one.":""}</p>
      </details>;
    })}</>}
  </section>;
}
