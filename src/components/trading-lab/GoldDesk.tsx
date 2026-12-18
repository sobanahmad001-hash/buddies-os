"use client";
import {useState,useEffect,useRef,useMemo} from "react";
import {Activity,ArrowUpRight,RefreshCw} from "lucide-react";
import {calendarState,rangeReading,context,periods,rules,type Frames} from "@/lib/trading-lab/gold";
import ResearchReview from "./ResearchReview";
import {isCurrent} from "@/lib/trading-lab/research-review";
import MarketChart from "./MarketChart";
import PhonePush from "./PhonePush";

const pages=["Today","Intelligence","Chart","Strategies","Research","Monitors","Alerts","Journal","Review"];
const card="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6";
const button="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-surface-subtle disabled:opacity-50";
const input="w-full rounded-lg border border-line bg-canvas p-3 text-sm";
const stamp=(n:string|number)=>new Date(n).toLocaleString("en-GB",{timeZone:"Asia/Karachi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+" PKT";
const money=(n:number)=>n.toFixed(2);
function Row({label,value,detail}:{label:string;value:string;detail?:string}){
 return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-4 text-sm"><div className="min-w-0 flex-1"><b>{label}</b><p className="mt-1 text-xs leading-5 text-muted">{detail}</p></div><span className="rounded-lg bg-surface-subtle px-2 py-1 text-xs font-bold">{value}</span></div>
}
function Review({event,save}:{event:any;save:(v:object)=>Promise<void>}){
 const [review,set]=useState(event.review??"");
 return <><textarea aria-label="Decision notes" className={input} placeholder="Evidence, entry, outcome or reason for passing…" maxLength={1500} value={review} onChange={e=>set(e.target.value)}/><div className="flex flex-wrap gap-2">{["Watch","Skipped","Demo logged","Manual trade logged"].map(decision=><button key={decision} className={button} onClick={()=>void save({id:event.id,decision,review})}>{decision}</button>)}</div></>
}
export default function GoldDesk({snapshot,open,onSaved}:{snapshot:any;onSaved:(receipt:any)=>Promise<void>;open:(t:"Strategy"|"Charts & Analysis"|"Experiment"|"Real Trades"|"Connectors"|"Backtest")=>void}){
 const [page,setPage]=useState("Today"),[desk,setDesk]=useState<any>(null),[time,setTime]=useState(0),[frame,select]=useState<typeof periods[number]>("H4");
 const [message,show]=useState(""),[notes,note]=useState(""),[prompt,ask]=useState(""),[reply,answer]=useState(""),[busy,setBusy]=useState(false),[history,remember]=useState<any[]>([]);
 const [draft,setDraft]=useState<any>(null);
 async function approve(){
  if(!draft||busy)return;
  setBusy(true);
  try{
   const r=await fetch("/api/trading-lab/strategies",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
   if(!r.ok)throw Error();
   const receipt=await r.json();
   await onSaved(receipt);
   setDraft(null);show("Strategy saved. Monitoring remains unchanged.");
  }catch{show("Save or refresh could not be confirmed. Retry with the same draft.")}
  finally{setBusy(false)}
 }
 const serial=useRef(0),sending=useRef(false);
 async function load(initial=false){
  const id=++serial.current;
  try{
   const r=await fetch("/api/trading-lab/desk",{cache:"no-store",signal:AbortSignal.timeout(14000)});
   if(!r.ok)throw Error();
   const d=await r.json();if(serial.current!==id)return;
   setDesk(d);if(initial)note(d.notes??"");setTime(Date.now());
  }catch{if(id===serial.current){setDesk(null);show("Connection unavailable. Refresh before reviewing any alerts.")}}
 }
 useEffect(()=>{
  if(new URLSearchParams(location.search).get("view")==="alerts")setPage("Alerts");
  void load(true);
  const tick=setInterval(()=>setTime(Date.now()),15000);
  let last=Date.now();const refresh=()=>{if(!document.hidden&&Date.now()-last>30000){last=Date.now();void load()}};
  const timer=setInterval(refresh,300000);
  document.addEventListener("visibilitychange",refresh);
  return ()=>{serial.current++;clearInterval(tick);clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
 },[]);
 async function save(body:object){
  if(sending.current)return;sending.current=true;show("Saving…");
  try{
   const r=await fetch("/api/trading-lab/desk",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   if(!r.ok)throw Error();show("Saved to your gold desk.");await load();
  }catch{show("Save failed. Your changes have not been confirmed.")}finally{sending.current=false}
 }
 const f:Frames|undefined=desk?.frames;
 const cfg=desk?.settings??{},active:string[]=cfg.active??[],paused=cfg.pauseUntil>time;
 const fresh=isCurrent(desk,time);
 const schedule=calendarState(desk?.calendar,time);
 const hold=!!schedule.block||(!schedule.fresh&&cfg.requireCalendar!==false);
 const events:any[]=desk?.events??[];
 const price=f?.M5.at(-1)?.close;
 const daily=f&&context(f.D1),range=f&&context(f.H4);
 const candles=useMemo(()=>f?.[frame].map(b=>({...b,time:new Date(b.time*1000).toISOString()}))??[],[f,frame]);
 const levels=useMemo(()=>{if(!f)return [];const c=context(f.H4);return [{kind:"support",price:c.low,timeframe:"H4"},{kind:"resistance",price:c.high,timeframe:"H4"}]},[f]);
 const go=(p:string)=>{setPage(p);show("");document.querySelector('[aria-label="Trading Lab workspace"]')?.scrollTo(0,0)};
 const change=(s:object)=>save({settings:{active,requireCalendar:cfg.requireCalendar!==false,push:!!cfg.push,pauseUntil:cfg.pauseUntil??0,...s}});
 async function analyze(news=false){
  if(busy)return;setBusy(true);answer("");setDraft(null);
  try{
   const evidence=fresh&&f?periods.map(k=>[k,context(f[k])]):"No current XM data";
   const r=await fetch("/api/trading-lab/"+(news?"decision":"copilot"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(news?{symbol:"XAU/USD",interval:"1h",includeNews:true}:{messages:history.slice(-6),prompt:JSON.stringify({question:prompt,notes:notes.slice(0,900),evidence,asOf:desk?.observed_ms,request:"Challenge assumptions, flag missing evidence and propose testable rules. Never assume the feed is live."}).slice(0,3950)})});
   const d=await r.json();if(!r.ok)throw Error(d.error||"Analysis unavailable");
   const result=news?(d.news?.reply??d.snapshot?.fundamental?.news?.reply??"No verified research returned."):(d.content||"No draft returned.");
   answer(result+(d.draft?"\n\nProposed rules · inactive\n"+JSON.stringify(d.draft,null,2):"")+(news?"\n"+(d.news?.citations??[]).map((c:any)=>c.url).join("\n"):""));
   if(!news&&d.draft)setDraft({requestId:crypto.randomUUID(),action:"save",definition:d.draft,changeNote:"Approved from gold workshop"});
   if(!news){remember(h=>[...h,{role:"user",content:prompt},{role:"assistant",content:result}].slice(-6));ask("")}
  }catch(e){answer((e as Error).message)}finally{setBusy(false)}
 }
 const title=!desk?"Checking your desk":!fresh?"Waiting for fresh gold data":(paused||hold)?"Monitoring paused":daily?.bias===context(f!.H1).bias?"Daily and hourly views agree":"The timeframes disagree";
 const news=desk?.news??[];
 return <div className="space-y-4">
 <header className="flex flex-wrap items-center justify-between gap-4 py-2">
 <div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-accent"><Activity size={16}/>Trading Lab · XAUUSD</p><h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Gold workshop</h1></div>
 <div className="flex items-center gap-3"><span className="text-xs text-muted">{fresh?'Last M5 close · '+money(price!):'XM · feed paused'}<br/>{desk?.observed_ms?stamp(desk.observed_ms):'No verified multi-frame update'}</span><button aria-label="Refresh desk" className={button} onClick={()=>void load()}><RefreshCw size={16}/></button></div></header>
 <div className="grid min-w-0 gap-4 xl:grid-cols-[150px_minmax(0,0.8fr)_minmax(0,1.45fr)]">
 <nav aria-label="Gold desk" className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap xl:flex-col">{pages.map(p=><button key={p} aria-pressed={page===p} onClick={()=>go(p)} className={"shrink-0 rounded-lg px-1 py-3 text-center text-xs sm:px-3 sm:text-left sm:text-sm font-semibold "+(page===p?"bg-accent text-white":"text-muted hover:bg-surface-subtle")}>{p}</button>)}</nav>
 <aside className={card+" self-start space-y-4"}>
 <p className="text-xs font-bold uppercase tracking-widest text-accent">Market brief</p>
 <h2 className="text-2xl font-semibold leading-tight">{title}</h2>
 <p className="text-sm leading-6">{fresh&&f&&range?<>Daily structure is {daily!.bias.toLowerCase()}. Gold is {price!>range.high?"above":price!<range.low?"below":"inside"} the 20-bar H4 range of {money(range.low)}–{money(range.high)}. The last 20 completed M5 candles moved {money(context(f.M5).change)} USD.</>:"Monitoring needs closed D1, H4, H1, M15 and M5 candles from the updated XM sender. Older prices and examples cannot activate a setup."}</p>
 {!fresh&&<button className={button} onClick={()=>open("Connectors")}>Data sources ↗</button>}
 {fresh&&range&&<div className="rounded-xl bg-surface-subtle p-4 text-sm"><b>Counterview</b><p className="mt-2">{rangeReading(f!)}</p></div>}
 <details open={page==="Strategies"}><summary className="cursor-pointer text-sm font-bold">Ask about a strategy</summary>
 <textarea className={input+" mt-3"} maxLength={1800} placeholder="Challenge my idea or turn it into rules…" value={prompt} onChange={e=>ask(e.target.value)}/>
 <button className={button} disabled={busy||!prompt.trim()} onClick={()=>void analyze()}>Ask AI ↗</button><p className="mt-2 text-xs text-muted">Uses configured AI and your notes on request. No automatic activation.</p></details>
 {busy&&<p role="status">Researching…</p>}{reply&&<p className="whitespace-pre-wrap break-words text-sm">{reply}</p>}
 {draft&&<button disabled={busy} className={button} onClick={()=>void approve()}>Approve and save strategy</button>}
 {message&&<p role="status" className="text-sm text-accent">{message}</p>}
 </aside>
 <section className={card+" space-y-4"}>
 <p className="text-xs font-bold uppercase tracking-widest text-accent">XAUUSD / {page}</p>
 {["Today","Intelligence","Monitors"].includes(page)&&<Row label="Economic calendar" value={schedule.block?"Blackout":schedule.fresh?"Updated":"Unverified"} detail={schedule.block?schedule.block.name+" · 15-minute buffer either side":!schedule.fresh?"XM calendar stale or incomplete. "+(cfg.requireCalendar!==false?"Alerts paused.":"Calendar safeguard waived."):(schedule.next?schedule.next.name+" · "+stamp(schedule.next.utc):"No upcoming gold event listed")}/>}
 {desk&&["Today","Review"].includes(page)&&<ResearchReview desk={desk} time={time} refresh={load}/>}
 {page==="Today"&&<>
 <h2 className="text-2xl font-semibold">Your market overview</h2>
 {!desk?.cached&&news[0]&&<button className="w-full rounded-xl bg-surface-subtle p-4 text-left text-sm" onClick={()=>go("Intelligence")}><b>{news[0].source} · {stamp(news[0].date)} ↗</b><p>{news[0].title}</p></button>}
 {!fresh&&<p className="text-sm text-muted">Directional readings withheld. You can still research strategies and review the journal.</p>}
 {periods.map(k=>{const c=fresh&&f?context(f[k]):null;return <Row key={k} label={k} value={c?.bias??"Unavailable"} detail={c?"Low "+money(c.low)+" · High "+money(c.high)+" · Close "+money(c.close):"Awaiting current candles"}/>})}
 <p className="text-xs text-muted">Direction compares the first and last five closes within 20 bars. A difference under 15% of the range is neutral. These are observations, not forecasts.</p>
 <div className="flex flex-wrap gap-2">{["Chart","Monitors","Alerts"].map(v=><button key={v} className={button} onClick={()=>go(v)}>{v} ↗</button>)}</div></>}
 {page==="Intelligence"&&<>
 <h2 className="text-xl font-semibold">Central bank releases</h2>
 <p className="text-sm text-muted">{desk?.cached?"Feeds unavailable. Any saved releases below are historical.":"Fed and ECB feeds · cached for 15 minutes. Publication times in PKT."}</p>
 {news.map((n:any)=><a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className="block border-t border-line py-3 text-sm"><span className="text-xs text-muted">{n.source} · {stamp(n.date)}</span><p>{n.title} ↗</p></a>)}
 <button className={button} disabled={busy} onClick={()=>void analyze(true)}>Research gold news with AI</button>
 <p className="text-xs text-muted">Broader research uses your connected provider on demand. The event calendar comes from XM.</p>
 {snapshot&&!snapshot.demo&&<>{[snapshot.fundamental,snapshot.positioning].map((x,j)=><Row key={j} label={j?"Positioning":"Macro"} value={x?.bias??"Unavailable"} detail={[x?.summary,...(x?.evidence??[])].join(" · ")}/>)}</>}</>}
 {page==="Chart"&&<>
 <div className="flex flex-wrap gap-2">{periods.map(k=><button key={k} onClick={()=>select(k)} className={button+(k===frame?" text-accent":"")}>{k}</button>)}</div>
 {candles.length?<><p className="text-xs text-muted">{fresh?"Completed XM bars":"Stale history · alerts paused"} · {frame} · tick volume</p><MarketChart key={frame} candles={candles} levels={levels}/></>:<p>Waiting for XM history. Open the chart tools for other connected data or a labeled preview.</p>}
 <button className={button} onClick={()=>open("Charts & Analysis")}>Chart tools and analysis ↗</button></>}
 {page==="Strategies"&&<>
 <h2 className="text-xl font-semibold">Watch rules · v1</h2>
 <p className="text-sm">Both require a rising D1 trend and use the preceding 20 H4 bars. Ask AI to challenge an idea, then build and test a separate version.</p>
 <Row label={rules[0]} value="M15" detail="Dip below support and close back inside the range."/>
 <Row label={rules[1]} value="M15" detail="After a close above resistance, retest it and close above it again."/>
 <p className="text-sm">Confirmation requires a close above the setup high within three M5 candles. Touching the setup low cancels the watch.</p>
 <button className={button} onClick={()=>open("Strategy")}>Strategy builder ↗</button> <button className={button} onClick={()=>go("Research")}>Compare tests</button></>}
 {page==="Research"&&<>
 <h2 className="text-xl font-semibold">Does tick activity help?</h2>
 <p className="text-sm">Independent research only. Compare an M5 close above the prior 20 highs with the same rule requiring tick activity over 1.2× the upper median of 20 bars. Measure next open to the twelfth close.</p>
 <p className="text-xs text-muted">{desk?.sample??0} XM bars · final 30% · non-overlapping samples · gross USD per ounce before costs. Separate from the alert rules.</p>
 {desk?.research?.length?desk.research.map((r:any)=><Row key={String(r.filter)} label={r.filter?"With volume filter":"Baseline"} value={r.count+" samples"} detail={r.count?[money(100*r.wins/r.count)+"% positive",money(r.average)+" mean",money(r.drawdown)+" drawdown"].join(" · "):"Insufficient observations"}/>):<p>Waiting for M5 history.</p>}
 <button className={button} onClick={()=>open("Experiment")}>Experiments ↗</button> <button className={button} onClick={()=>open("Backtest")}>Backtest ↗</button></>}
 {page==="Monitors"&&<>
 <h2 className="text-xl font-semibold">{paused?"Paused until "+stamp(cfg.pauseUntil):fresh?"Gold monitors":"Waiting for sender"}</h2>
 <p className="text-sm">Enable a rule to start watching on new XM candles, even when this page is closed. The desktop bridge must stay online. No orders are sent.</p>
 {rules.map(rule=><div key={rule} className="flex items-center justify-between gap-3 border-t border-line py-4 text-sm"><b>{rule} · v1</b><button disabled={!desk} className={button} onClick={()=>void change({active:active.includes(rule)?active.filter(x=>x!==rule):[...active,rule]})}>{active.includes(rule)?"Disable":"Enable"}</button></div>)}
 <details className="text-sm"><summary className="cursor-pointer font-semibold">Connect XM on Windows</summary><p className="my-3">Use the current read-only sender with GOLD open in XM MT5. Run one copy with the --publish option. Keep calendar sync running. Never paste sender keys into chat.</p><a className="text-accent underline" href="https://github.com/sobanahmad001-hash/buddies-os/blob/main/scripts/xm_mt5_link.py" target="_blank" rel="noreferrer">XM sender ↗</a></details>
 <button className={button} onClick={()=>go("Strategies")}>Review rules</button> <button className={button} disabled={!desk} onClick={()=>void change({pauseUntil:paused?0:Date.now()+1800000})}>{paused?"Resume":"Pause 30 min"}</button>
 <label className="flex gap-2 text-sm"><input type="checkbox" disabled={!desk} checked={cfg.requireCalendar!==false} onChange={e=>void change({requireCalendar:e.target.checked})}/>Pause if XM calendar is missing or stale</label>
 <PhonePush/>
 <p className="text-sm">{desk?.phones??0} registered devices · Refresh after registering. Alerts go to all registered devices when enabled.</p>
 <button className={button} disabled={!desk||(!cfg.push&&!desk.phones)} onClick={()=>void change({push:!cfg.push})}>{cfg.push?"Disable phone alerts":"Enable phone alerts"}</button></>}
 {["Alerts","Journal"].includes(page)&&<>
 <h2 className="text-xl font-semibold">{page==="Alerts"?"Opportunity inbox":"Your decisions"}</h2>
 <p className="text-sm text-muted">Latest 60 records · PKT · Manual records only. Verify conditions independently. No order execution.</p>
 {!events.some(e=>page==="Alerts"||e.decision)&&<button className={button} onClick={()=>go("Monitors")}>No entries yet · Check monitors</button>}
 {events.filter(e=>page==="Alerts"||e.decision).map((e,index)=>{
 const x=e.evidence;
 const invalid=f?.M5.some(b=>b.time>=x.time&&b.time<x.expires&&b.low<=x.stop);
 const status=invalid?"Invalidated":time>=x.expires*1000?"Expired":!fresh||paused||hold?"Paused":x.phase==="Developing"&&events.some(a=>a.evidence.rule===x.rule&&a.evidence.setup===x.setup&&a.evidence.phase==="Confirmed")?"Superseded":x.phase;
 return <details key={e.id} open={index===0} className="border-t border-line py-3"><summary className="cursor-pointer text-sm font-bold">{x.rule} · {status} · {stamp(x.time*1000)}</summary>
 <Row label={x.phase+" · v1"} value={money(x.price)} detail={"H4 range "+money(x.low)+"–"+money(x.high)+" · trigger above "+money(x.trigger)+" · invalid below "+money(x.stop)}/>
 <p className="mb-3 text-sm">Calendar {x.calendar} · {x.ticks} ticks · expires {stamp(x.expires*1000)} · {e.delivery} · {e.decision??"No decision"}</p>
 <button className={button+" mb-3"} onClick={()=>{select("M5");go("Chart")}}>Inspect M5 chart ↗</button>
 <Review event={e} save={save}/></details>})}
 <button className={button} onClick={()=>open("Real Trades")}>Trade log <ArrowUpRight className="inline" size={14}/></button></>}
 {page==="Review"&&<>
 <h2 className="text-xl font-semibold">Today in Pakistan time</h2>
 {["Developing","Confirmed","Skipped","Demo logged","Manual trade logged"].map(k=><Row key={k} label={k} value={String(events.filter(e=>stamp(e.created_at).slice(0,6)===stamp(time).slice(0,6)&&(e.decision===k||e.evidence.phase===k)).length)}/>)}
 <p className="text-xs text-muted">Counts from your latest 60 alerts. Notes below persist across sessions and inform your next strategy question.</p>
 <textarea aria-label="Research memory" rows={6} className={input} maxLength={4000} value={notes} onChange={e=>note(e.target.value)} placeholder="My hypotheses, competing explanations and what to test next…"/>
 <button className={button} disabled={!desk} onClick={()=>void save({notes})}>Save notes</button></>}
 </section></div></div>
}
