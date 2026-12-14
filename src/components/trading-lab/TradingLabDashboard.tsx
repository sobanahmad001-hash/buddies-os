"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { Activity, Bot, Cable, ChevronRight, FlaskConical, LineChart, Loader2, RefreshCw, Save, ShieldCheck, WalletCards } from "lucide-react";
import PhonePush from "./PhonePush";
import LabChat from "./LabChat";
import StrategyWorkspace from "./StrategyWorkspace";
import PaperDesk from "./PaperDesk";
import XmVolume from "./XmVolume";
import XmRecords from "./XmRecords";
import LiveAnalysis from "./LiveAnalysis";
import SelectedExperimentResults from "./SelectedExperimentResults";
import type { ChatContext } from "@/lib/trading-lab/chat";
import MarketChart from "@/components/trading-lab/MarketChart";
import ExperimentWorkspace from "@/components/trading-lab/ExperimentWorkspace";
import ManualTrades from "@/components/trading-lab/ManualTrades";


type AnyMap = Record<string, any>;
const tabs = ["Chat", "Charts & Analysis", "Strategy", "Implementation", "Experiment", "Paper Desk", "Real Trades", "Results & Learning"] as const;
const supportingTabs = [ "Strategy Library", "Backtest", "Ladder", "Journal", "Connectors"] as const;
type LabTab = (typeof tabs)[number] | (typeof supportingTabs)[number];

const workspaces: {label:string; views:LabTab[]}[] = [
  
  {label:"AI workspace",views:["Chat","Strategy","Strategy Library","Backtest","Experiment","Implementation","Paper Desk","Ladder"]},
  {label:"Market",views:["Charts & Analysis","Connectors"]},
  {label:"XM journal",views:["Real Trades","Journal","Results & Learning"]},
];
const viewNames:Partial<Record<LabTab,string>> = {
  "Charts & Analysis":"Gold overview",Chat:"Conversation",Connectors:"Data sources",
  Strategy:"My strategies","Real Trades":"Trade log",Journal:"Earlier journal entries","Results & Learning":"Results",
};
async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function Sparkline({ values, color = "#d6a84b" }: { values: number[]; color?: string }) {
  const points = useMemo(() => {
    if (!values.length) return "";
    const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
    return values.map((value, index) => `${(index / Math.max(values.length - 1, 1)) * 100},${38 - ((value - min) / span) * 34}`).join(" ");
  }, [values]);
  return <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-48 w-full"><defs><linearGradient id="labfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs><polygon points={`0,40 ${points} 100,40`} fill="url(#labfill)"/><polyline points={points} fill="none" stroke={color} strokeWidth="1.2" vectorEffect="non-scaling-stroke"/></svg>;
}

function Pillar({ title, data }: { title: string; data?: AnyMap }) {
  const bias = data?.bias ?? "unavailable";
  const tone = bias === "bullish" ? "text-emerald-500" : bias === "bearish" ? "text-red-500" : "text-muted";
  return <article className="rounded-xl border border-line bg-surface-subtle p-4"><div className="flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-wider text-muted">{title}</p><span className={`text-xs font-bold uppercase ${tone}`}>{bias}</span></div><p className="mt-3 text-sm font-semibold leading-5">{data?.summary ?? "Run the decision engine"}</p><p className="mt-2 text-xs text-muted">Heuristic score confidence {data?.confidence ?? 0}% · not win probability</p>{data?.evidence?.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted">{data?.evidence?.map((item:string)=><li key={item}>{item}</li>)}</ul>}{data?.warnings?.[0] && <p className="mt-2 text-xs text-amber-500">{data.warnings[0]}</p>}</article>;
}

export default function TradingLabDashboard() {
  const [tab, setTab] = useState<LabTab>("Chat");
  const [context,setContext]=useState<ChatContext>({strategyId:null,strategyVersionId:null,experimentId:null,paperRunId:null});
  const [showChat,setShowChat]=useState(false),[experimentList,setExperimentList]=useState<any[]>([]),[recordRevision,setRecordRevision]=useState(0);
  const [market, setMarket] = useState<AnyMap | null>(null), [strategies, setStrategies] = useState<AnyMap | null>(null), [connectors, setConnectors] = useState<any[]>([]);
  const [backtest, setBacktest] = useState<AnyMap | null>(null), [ladder, setLadder] = useState<AnyMap | null>(null), [decision, setDecision] = useState<AnyMap | null>(null), [journal, setJournal] = useState<AnyMap>({ entries: [] });
  const [templateId, setTemplateId] = useState("swing"), [capital, setCapital] = useState(10000), [risk, setRisk] = useState(1), [ladderPreset, setLadderPreset] = useState("steady");
  const [busy, setBusy] = useState(""), [notice, setNotice] = useState("");
  const [timeframe, setTimeframe] = useState("1h");

  const marketLoadRevision=useRef(0);
  const load = async (selectedTimeframe = timeframe) => {
    const revision=++marketLoadRevision.current;
    setMarket(null);setDecision(null);
    setBusy("load"); setNotice("");
    const results = await Promise.allSettled([api(`/api/trading-lab/market?interval=${encodeURIComponent(selectedTimeframe)}`), api("/api/trading-lab/strategies"), api("/api/trading-lab/connectors"), api("/api/trading-lab/journal"),api("/api/trading-lab/experiments")]);
    if (revision!==marketLoadRevision.current) return;
    if (results[0].status === "fulfilled") setMarket(results[0].value);
    if (results[1].status === "fulfilled") setStrategies(results[1].value);
    if (results[2].status === "fulfilled") setConnectors(results[2].value.connectors ?? []);
    if (results[3].status === "fulfilled") setJournal(results[3].value);
    if(results[4].status==="fulfilled")setExperimentList(results[4].value.experiments);
    if (results.some(item => item.status === "rejected")) setNotice("Some data could not be loaded. Check the connection and Trading Lab database setup.");
    setBusy("");
  };
  useEffect(() => { setDecision(null); void load(timeframe); }, [timeframe]);

  const [xmClose,setXmClose]=useState("");
  useEffect(()=>{
    if(!xmClose || timeframe!=="1h")return;
    let active=true;
    const revision=marketLoadRevision.current;
    api("/api/trading-lab/market?interval=1h").then(result=>{
      if(active && revision===marketLoadRevision.current){setMarket(result);setDecision(null);}
    }).catch(()=>{if(active)setNotice("XM chart refresh failed. Reload to retry.");});
    return ()=>{active=false;};
  },[xmClose,timeframe]);
  const runDecision = async (includeNews = false) => {
    const revision=marketLoadRevision.current;
    try {setBusy("decision");setDecision(null);const result=await api("/api/trading-lab/decision",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({symbol:"XAU/USD",interval:timeframe,includeNews})});if(revision===marketLoadRevision.current)setDecision(result);}
    catch(e){if(revision===marketLoadRevision.current)setNotice((e as Error).message);}
    finally{if(revision===marketLoadRevision.current)setBusy("");}
  };
  const runTest = async () => { try { setBusy("backtest"); const saved = templateId.startsWith("saved:"); const data = await api("/api/trading-lab/strategies", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "backtest", templateId: saved ? undefined : templateId, strategyId: saved ? templateId.slice(6) : undefined, initialCapital: capital, riskPct: risk, ladderPreset }) }); setBacktest(data); setTab("Backtest"); } catch (e) { setNotice((e as Error).message); } finally { setBusy(""); } };
  const simulate = async () => { if (!backtest) return; try { setBusy("ladder"); const data = await api("/api/trading-lab/ladder", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "simulate", presetId: ladderPreset, startingBalance: capital, trades: backtest.result.trades }) }); setLadder(data); setTab("Ladder"); } catch (e) { setNotice((e as Error).message); } finally { setBusy(""); } };

  const refreshRecords = async(receipt?:any) => { const [saved,experiments]=await Promise.all([api("/api/trading-lab/strategies"),api("/api/trading-lab/experiments")]);setStrategies(saved);setExperimentList(experiments.experiments);setRecordRevision(r=>r+1);if(receipt?.version?.id)setContext(c=>({...c,strategyId:receipt.strategy.id,strategyVersionId:receipt.version.id}));if(receipt?.experiment?.id)setContext(c=>({...c,experimentId:receipt.experiment.id,strategyVersionId:receipt.experiment.strategy_version_id}));if(receipt?.run?.id)setContext(c=>({...c,paperRunId:receipt.run.id,experimentId:receipt.run.experiment_id,strategyVersionId:receipt.run.strategy_version_id})); };
  const versions=(strategies?.strategies??[]).flatMap((s:any)=>(s.trading_strategy_versions??[]).map((v:any)=>({...v,strategyId:s.id,name:s.name})));
  const workspace = workspaces.find(group=>group.views.includes(tab))!;
  const snapshot = decision?.snapshot ?? market;
  const requiredConnectors = connectors.filter(item => item.access === "required_free");
  const optionalConnectors = connectors.filter(item => item.access === "optional_paid");
  return <div role="region" aria-label="Trading Lab workspace" tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-canvas px-3 py-4 text-ink sm:px-6 lg:px-8"><div className="mx-auto max-w-7xl space-y-4">
    {workspace.label==="Market" && <header className="rounded-2xl border border-line bg-surface p-5 shadow-panel"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-2"><span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-500">{!snapshot ? "Market unavailable" : snapshot.demo ? "Synthetic chart preview" : snapshot.dataQuality?.price === "stale" ? "Stale provider bars" : "Provider market bars"}</span></div><h1 className="mt-3 text-2xl font-bold sm:text-3xl">Trading Lab</h1></div><div className="text-right"><p className="text-xs text-muted">XAU / USD · {snapshot?.demo ? "Preview candle close" : "Last completed candle close"}</p><p className="mt-1 text-2xl font-bold tabular-nums">{snapshot?.currentPrice ? `$${Number(snapshot.currentPrice).toLocaleString()}` : "—"}</p>
      {snapshot && <div className="mt-1 text-xs text-muted">
        <p>{snapshot.source} · {snapshot.interval}</p>
        {snapshot.feedStatus === "unconfigured" && <p>Connect a price feed for reported candles.</p>}
        {snapshot.feedStatus === "unavailable" && <p>The price provider returned no usable bars.</p>}
        {snapshot.lastBarClosedAt && <p>Closed <time dateTime={snapshot.lastBarClosedAt}>{snapshot.lastBarClosedAt}</time></p>}
        {snapshot.retrievedAt && <p>Snapshot retrieved <time dateTime={snapshot.retrievedAt}>{snapshot.retrievedAt}</time></p>}
        {snapshot.dataQuality?.price === "stale" && <p>Market hours and provider delay are unverified.</p>}
      </div>}
      <button onClick={() => void load()} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent"><RefreshCw size={13}/> Refresh</button></div></div></header>}
    {notice && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-500">{notice}</div>}
    <PhonePush/>
    <nav aria-label="Trading Lab sections" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1">
      {workspaces.map(group=><button key={group.label} aria-pressed={workspace===group} onClick={()=>setTab(group.views[0])} className={`rounded-lg px-2 py-3 text-sm font-semibold ${workspace===group?"bg-accent text-white":"text-muted hover:bg-surface-subtle"}`}>{group.label}</button>)}
    </nav>
    {tab==="Chat" ? null : workspace.label!=="Market" ? <details key={workspace.label} className="rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm">{tab==="Real Trades"?"Journal history and reviews":viewNames[tab]??tab}</summary>
      <label className="mt-2 block text-xs">Open view<select className="mt-1 w-full rounded border border-line bg-canvas p-2" value={tab} onChange={e=>setTab(e.target.value as LabTab)}>{workspace.views.map(view=><option value={view} key={view}>{viewNames[view]??view}</option>)}</select></label></details> :
      <nav aria-label={workspace.label+" views"} className="flex flex-wrap gap-2">
        {workspace.views.map(view=><button key={view} aria-current={tab===view?"page":undefined} onClick={()=>setTab(view)} className={`rounded-lg border px-3 py-2 text-xs ${tab===view?"border-accent font-bold text-ink":"border-line text-muted"}`}>{viewNames[view]??view}</button>)}
      </nav>}    {workspace.label!=="Market" && tab!=="Chat" && tab!=="Real Trades" && <section className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"><label className="text-xs text-muted">Working strategy version<select aria-label="Working strategy version" value={context.strategyVersionId??""} onChange={e=>{const v=versions.find((v:any)=>v.id===e.target.value);setContext(c=>({...c,strategyId:v?.strategyId??null,strategyVersionId:v?.id??null,experimentId:null,paperRunId:null}));}} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2 text-sm"><option value="">Choose a saved version</option>{versions.map((v:any)=><option key={v.id} value={v.id}>{v.name} · v{v.version}</option>)}</select></label><label className="text-xs text-muted">Working experiment<select value={context.experimentId??""} onChange={e=>{const x=experimentList.find(x=>x.id===e.target.value),v=versions.find((v:any)=>v.id===x?.strategy_version_id);setContext(c=>({...c,experimentId:x?.id??null,strategyVersionId:x?.strategy_version_id??c.strategyVersionId,strategyId:v?.strategyId??c.strategyId,paperRunId:null}));}} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2 text-sm"><option value="">Choose an experiment</option>{experimentList.map(x=><option key={x.id} value={x.id}>{x.protocol.name} · {x.protocol.executionSource??"broker_manual"}</option>)}</select></label><div className="flex items-end gap-3">{<button onClick={()=>setShowChat(!showChat)} className="rounded-lg border border-line px-3 py-2 text-xs">{showChat?"Hide chat":"Show chat"}</button>}</div></section>}
    {tab==="Charts & Analysis" && <section aria-label="Current market context" className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">{[["GOLD · hourly structure",snapshot?.xmHourly?.regime],["Wyckoff phase",snapshot?.xmHourly ? snapshot?.volume?.phase?.candidate : undefined],["Level tracker",snapshot?.xmHourly?.step ? snapshot.xmHourly.step.stage+" · "+snapshot.xmHourly.step.level : undefined]].map(([label,value])=><div key={label} className="bg-surface px-4 py-3"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-sm font-semibold">{value || "Awaiting XM evidence"}</p></div>)}</section>}
    <div className={tab!=="Chat"&&showChat?"grid items-start gap-4 xl:grid-cols-[minmax(280px,.38fr)_minmax(0,1fr)]":"space-y-4"}><div className={tab==="Chat"?"w-full":showChat?"min-w-0":"hidden"}><LabChat context={context} onContext={setContext} onSaved={refreshRecords} compact={tab!=="Chat"}/></div><div className={tab==="Chat"?"hidden":"min-w-0 space-y-4"}>
    {(tab==="Strategy"||tab==="Implementation")&&<StrategyWorkspace strategies={strategies?.strategies??[]} versionId={context.strategyVersionId} implementation={tab==="Implementation"} onSaved={refreshRecords}/>}
    {tab==="Paper Desk"&&<PaperDesk key={`paper-${recordRevision}`} context={context} onContext={setContext} onSaved={async()=>{}}/>}
    {tab==="Results & Learning"&&<><SelectedExperimentResults key={`analysis-${recordRevision}`} id={context.experimentId}/><PaperDesk key={`results-${recordRevision}`} context={context} onContext={setContext} resultsOnly onSaved={async()=>{}}/><ManualTrades key={`reviews-${recordRevision}`} reviewsOnly/></>}
    {tab === "Experiment" && <ExperimentWorkspace key={`experiment-${recordRevision}-${context.experimentId??"new"}`} selectedId={context.experimentId??""} onSelected={id=>setContext(c=>({...c,experimentId:id||null}))} strategies={strategies?.strategies ?? []} onStrategiesSaved={refreshRecords} onExecute={() => setTab("Real Trades")}/>}
    {tab === "Real Trades" && <XmRecords view="journal"/>}


    {tab === "Charts & Analysis" && timeframe === "1h" && <XmVolume onClose={setXmClose}/>}
    {tab === "Charts & Analysis" && snapshot?.xmHourly && <section className="rounded-xl border border-line bg-surface p-4"><h2 className="font-bold">Hourly gold structure</h2><p>{snapshot.xmHourly.regime}</p>{snapshot.xmHourly.step && <p className="mt-2">48-bar level tracker · <b>{snapshot.xmHourly.step.stage}</b> · {snapshot.xmHourly.step.direction === "up" ? "Upside break" : "Downside break"} at {snapshot.xmHourly.step.level} · {snapshot.xmHourly.step.time} XM. {snapshot.xmHourly.step.stage === "Confirmed" && (snapshot.xmHourly.step.direction === "up" ? "Former resistance held as support. " : "Former support held as resistance. ")}{snapshot.xmHourly.step.stage !== "Expired" && snapshot.xmHourly.step.stage !== "Invalidated" && (snapshot.xmHourly.step.target == null ? "Next level unresolved." : "Next level at breakout: " + snapshot.xmHourly.step.target)}</p>}<p className="mt-2"><b>Above resistance · </b>{snapshot.xmHourly.above}</p><p><b>Below support · </b>{snapshot.xmHourly.below}</p><p className="mt-2 text-xs text-muted">Chart times follow the XM desktop clock. {snapshot.verifiedUtc ? "Verified UTC candle open: "+snapshot.verifiedUtc : "This candle is unavailable for current news alignment."}</p></section>}

    {tab === "Charts & Analysis" && <LiveAnalysis snapshot={snapshot} decision={decision} busy={!!busy} onRefresh={()=>void runDecision(true)} onConnect={()=>setTab("Connectors")}/>}

    {tab === "Charts & Analysis" && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]"><section className="rounded-2xl border border-line bg-surface p-4 text-ink"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-widest text-muted">Completed candles · one shared dataset</p><h2 className="mt-1 text-lg font-bold">XAU/USD market workspace</h2></div><div className="text-right text-[11px] text-muted"><p>{snapshot?.source ?? "Loading"}</p><p>{snapshot?.asOf ?? "—"}</p></div></div><div className="mt-3 flex flex-wrap gap-1">{[["1min","1m"],["5min","5m"],["15min","15m"],["1h","1H"],["4h","4H"],["1day","1D"]].map(([value,label]) => <button key={value} onClick={() => setTimeframe(value)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${timeframe === value ? "bg-accent text-white" : "bg-surface-subtle text-muted"}`}>{label}</button>)}</div><MarketChart candles={snapshot?.candles ?? []} levels={snapshot?.xmHourly ? [snapshot.structure.support,snapshot.structure.resistance,...snapshot.structure.levels].filter((level,i,list)=>level && list.findIndex(other=>other?.price===level.price)===i) : snapshot?.structure?.levels ?? []}/><div className="mt-4"><Pillar title="Structure" data={snapshot?.structure}/></div><div className="mt-3 grid gap-2 rounded-xl border border-line bg-canvas p-3 text-[11px] text-muted sm:grid-cols-3"><p>Support <b className="text-ink">{snapshot?.structure?.support?.price ?? "—"}</b> · {snapshot?.structure?.distanceToSupportAtr ?? "—"} ATR</p><p>Resistance <b className="text-ink">{snapshot?.structure?.resistance?.price ?? "—"}</b> · {snapshot?.structure?.distanceToResistanceAtr ?? "—"} ATR</p><p>Typical hourly range <b className="text-ink">{snapshot?.structure?.expectedHourlyRange ?? "—"}</b> <span>(historical, direction-neutral)</span></p><p>Trigger <b className="text-ink">{snapshot?.decision?.trigger ?? "await rejection"}</b></p><p>Invalidation <b className="text-ink">{snapshot?.decision?.invalidation ?? "—"}</b></p><p>Structural target <b className="text-ink">{snapshot?.decision?.target ?? "—"}</b> · {snapshot?.decision?.rewardRisk ?? "—"}R</p><p className="sm:col-span-3">Similar-level hold frequency: <b className="text-ink">{snapshot?.structure?.historicalHitRate ?? "—"}%</b> across {snapshot?.structure?.hitRateSample ?? 0} historical touches. This is a frequency, not a forecast.</p></div></section><aside className="space-y-4"><section className="rounded-2xl border border-line bg-surface p-5"><p className="text-xs font-bold uppercase tracking-wider text-muted">Decision state</p><h2 className="mt-3 text-xl font-black">{snapshot?.decision?.state ?? "NOT RUN"}</h2><p className="mt-3 text-sm leading-6 text-muted">{decision?.narrative ?? snapshot?.decision?.trigger ?? "Run the engine to create an evidence-grounded view."}</p>{snapshot?.decision?.blockers?.map((item: string) => <p key={item} className="mt-2 text-xs text-amber-500">• {item}</p>)}<div className="mt-3 rounded-lg bg-surface-subtle p-3 text-[11px] text-muted"><p>Price: {snapshot?.dataQuality?.price ?? "unavailable"}</p><p>Volume: {snapshot?.dataQuality?.volume ?? "unavailable"}</p><p>Positioning: {snapshot?.dataQuality?.positioning ?? "unavailable"}</p><p>Structure: {snapshot?.dataQuality?.structure ?? "unavailable"}</p></div><button onClick={()=>void runDecision()} disabled={!!busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy === "decision" ? <Loader2 className="animate-spin" size={16}/> : <Activity size={16}/>} Run evidence check</button></section></aside></div>}


    {tab === "Charts & Analysis" && <XmRecords view="calendar"/>}
    {tab === "Strategy Library" && <section><div className="mb-4 flex items-center justify-between"><div><h2 className="font-bold">Strategy library</h2><p className="text-xs text-muted">Starter rules and your independently versioned strategies.</p></div><button onClick={() => setTab("Chat")} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-white">Build with AI</button></div><div className="grid gap-4 md:grid-cols-3">{Object.entries(strategies?.templates ?? {}).map(([id, item]: [string, any]) => <StrategyCard key={id} id={id} item={item} selected={templateId === id} onSelect={setTemplateId} label="Starter"/>)}{(strategies?.strategies ?? []).map((item: AnyMap) => { const version = [...(item.trading_strategy_versions ?? [])].sort((a: AnyMap,b: AnyMap) => b.version-a.version)[0]; return <StrategyCard key={item.id} id={`saved:${item.id}`} item={version?.definition ?? item} selected={templateId === `saved:${item.id}`} onSelect={setTemplateId} label={`Saved · v${version?.version ?? 1}`}/>; })}</div></section>}

    {tab === "Backtest" && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">Exploratory simulator: known timeframe and accounting limitations remain. Use the controlled manual sample for evidence review; these simulation results do not validate a strategy.</p>}
    {tab === "Backtest" && <div className="grid gap-4 lg:grid-cols-[.35fr_.65fr]"><section className="rounded-2xl border border-line bg-surface p-5"><h2 className="font-bold">Test configuration</h2><label className="mt-4 block text-xs text-muted">Strategy<select value={templateId} onChange={e => setTemplateId(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2.5 text-sm text-ink">{Object.entries(strategies?.templates ?? {}).map(([id, item]: [string, any]) => <option key={id} value={id}>{item.name} · starter</option>)}{(strategies?.strategies ?? []).map((item: AnyMap) => <option key={item.id} value={`saved:${item.id}`}>{item.name} · saved</option>)}</select></label><label className="mt-3 block text-xs text-muted">Starting capital<input type="number" value={capital} onChange={e => setCapital(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2.5 text-sm text-ink"/></label><label className="mt-3 block text-xs text-muted">Risk per trade %<input type="number" step=".25" value={risk} onChange={e => setRisk(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2.5 text-sm text-ink"/></label><label className="mt-3 block text-xs text-muted">Risk overlay<select value={ladderPreset} onChange={e => setLadderPreset(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-canvas p-2.5 text-sm text-ink"><option value="steady">Fixed risk</option><option value="controlled">Capped progression</option></select></label><button onClick={runTest} className="mt-5 flex w-full justify-center rounded-lg bg-accent py-2.5 text-sm font-bold text-white">Run deterministic test</button><p className="mt-3 text-[10px] leading-4 text-muted">AI may draft rules, but every result here is calculated from completed candles. It is historical research, not a forecast.</p></section><section className="rounded-2xl border border-line bg-surface p-5">{backtest ? <><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[["Net return", `${backtest.result.metrics.netReturnPct}%`],["Win rate", `${backtest.result.metrics.winRate}%`],["Profit factor", backtest.result.metrics.profitFactor ?? "—"],["Max drawdown", `${backtest.result.metrics.maxDrawdownPct}%`]].map(([label,value]) => <div key={label} className="rounded-xl bg-surface-subtle p-3"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-lg font-bold">{value}</p></div>)}</div><Sparkline values={backtest.result.equityCurve.map((item: AnyMap) => item.balance)} color="#3b82f6"/><div className="flex items-center justify-between text-xs text-muted"><span>{backtest.result.metrics.totalTrades} simulated trades · {backtest.dataset.demo ? "demo dataset" : backtest.dataset.source}</span><button onClick={simulate} className="font-bold text-accent">Send to ladder →</button></div></> : <div className="flex h-80 flex-col items-center justify-center text-center text-muted"><LineChart size={36}/><p className="mt-3 text-sm">Choose rules and run a test. Calculations are deterministic; AI does not produce the numbers.</p></div>}</section></div>}

    {tab === "Ladder" && <section className="rounded-2xl border border-line bg-surface p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase text-muted">Strategy campaign</p><h2 className="mt-1 text-xl font-bold">Reusable ladder simulator</h2></div><button onClick={simulate} disabled={!backtest} className="rounded-lg bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Simulate latest test</button></div>{ladder ? <><div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-surface-subtle p-4"><p className="text-xs text-muted">Status</p><p className="mt-1 text-lg font-bold uppercase">{ladder.result.status}</p></div><div className="rounded-xl bg-surface-subtle p-4"><p className="text-xs text-muted">Current step</p><p className="mt-1 text-lg font-bold">{ladder.result.currentStep}/{ladder.result.steps.length}</p></div><div className="rounded-xl bg-surface-subtle p-4"><p className="text-xs text-muted">Final balance</p><p className="mt-1 text-lg font-bold">${ladder.result.finalBalance.toLocaleString()}</p></div></div><div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">{ladder.result.steps.map((step: AnyMap) => <div key={step.step} className={`rounded-lg border p-3 ${step.status === "passed" ? "border-emerald-500/40 bg-emerald-500/10" : step.status === "failed" ? "border-red-500/40 bg-red-500/10" : "border-line"}`}><p className="text-xs font-bold">Step {step.step}</p><p className="mt-1 text-[10px] text-muted">{step.status} · {step.attempts} attempts</p></div>)}</div></> : <p className="mt-10 text-center text-sm text-muted">Run a backtest first, then apply its trade sequence to a capped ladder campaign.</p>}</section>}

    {tab === "Journal" && <section className="overflow-hidden rounded-2xl border border-line bg-surface"><div className="border-b border-line p-5"><h2 className="font-bold">Trade journal</h2><p className="mt-1 text-xs text-muted">{journal.entries?.length ?? 0} recent trades</p></div><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-surface-subtle text-muted"><tr><th className="p-3">Market</th><th className="p-3">Side</th><th className="p-3">Entry</th><th className="p-3">Result</th><th className="p-3">Strategy</th></tr></thead><tbody>{(journal.entries ?? []).slice(0,20).map((item: AnyMap) => <tr key={item.id} className="border-t border-line"><td className="p-3 font-bold">{item.instrument}</td><td className="p-3 uppercase">{item.direction}</td><td className="p-3">{item.entry_price}</td><td className={`p-3 ${item.result_usd == null ? "text-muted" : Number(item.result_usd) >= 0 ? "text-emerald-500" : "text-red-500"}`}>{item.result_usd ?? "Open"}</td><td className="p-3 text-muted">{item.strategy ?? "—"}</td></tr>)}</tbody></table>{!journal.entries?.length && <p className="p-8 text-center text-sm text-muted">No trades logged yet.</p>}</div></section>}

    {tab === "Connectors" && <section><div className="mb-5 flex items-start gap-2"><ShieldCheck className="mt-0.5 text-emerald-500" size={18}/><div><p className="text-sm font-bold">External live-data connectors</p><p className="mt-1 text-xs text-muted">Buddies OS AI is already configured and used automatically. Market-data credentials are encrypted server-side and never returned to the browser.</p></div></div>{connectors.length ? <div className="space-y-7"><ConnectorGroup title="Required · free" description="The free-first sources used by the current Trading Lab pipeline." items={requiredConnectors} onDone={load}/><ConnectorGroup title="Optional / paid" description="Deferred enhancements that are not required to operate the current Lab." items={optionalConnectors} onDone={load}/><div className="rounded-xl border border-dashed border-line bg-surface-subtle p-4"><p className="text-xs font-bold">Economic calendar remains open</p><p className="mt-1 text-xs leading-5 text-muted">No reliable free calendar source is connected. Scheduled event coverage is intentionally left unavailable rather than filled with scraped data.</p></div></div> : <p className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">Connector catalogue will appear after the database migration is applied.</p>}</section>}
    </div></div>
    {busy === "load" && <div className="fixed bottom-5 right-5 flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-bold text-canvas"><Loader2 className="animate-spin" size={14}/> Loading lab</div>}
  </div></div>;
}

function StrategyCard({ id, item, selected, onSelect, label }: { id: string; item: AnyMap; selected: boolean; onSelect: (id: string) => void; label: string }) {
  return <article className={`rounded-2xl border bg-surface p-5 ${selected ? "border-accent" : "border-line"}`}><div className="flex items-start justify-between"><FlaskConical size={20} className="text-accent"/><span className="rounded-full bg-surface-subtle px-2 py-1 text-[10px] font-bold text-muted">{label}</span></div><h2 className="mt-4 font-bold">{item.name}</h2><p className="mt-2 min-h-12 text-xs leading-5 text-muted">{item.description}</p><div className="mt-4 space-y-2 text-xs"><p>Context <b>{item.timeframes?.context?.join(" · ") || "—"}</b></p><p>Trigger <b>{item.timeframes?.trigger ?? "—"}</b></p><p>Risk <b>{item.sizing?.value ?? "—"}%</b> · Target <b>{item.exit?.targetValue ?? "—"}R</b></p></div><button onClick={() => onSelect(id)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-bold">{selected ? "Selected" : "Select for test"} <ChevronRight size={14}/></button></article>;
}

function ConnectorGroup({ title, description, items, onDone }: { title: string; description: string; items: AnyMap[]; onDone: () => Promise<void> }) {
  return <div><div className="mb-3"><h2 className="text-sm font-bold">{title}</h2><p className="mt-1 text-xs text-muted">{description}</p></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(item => <ConnectorCard key={item.id} item={item} onDone={onDone}/>)}</div></div>;
}

function ConnectorCard({ item, onDone }: { item: AnyMap; onDone: () => Promise<void> }) {
  const [secret, setSecret] = useState(""), [busy, setBusy] = useState(false), [result, setResult] = useState("");
  const act = async (action: string) => { try { setBusy(true); const data = await api("/api/trading-lab/connectors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: item.id, action, secret }) }); setResult(data.message || data.status || "Saved and verified"); setSecret(""); await onDone(); } catch (e) { setResult((e as Error).message); } finally { setBusy(false); } };
  const tradingView = item.id === "tradingview_webhook";
  const publicActive = item.effectiveStatus === "active_no_setup";
  const connected = item.effectiveStatus === "connected";
  const statusLabel = publicActive ? "active · no setup required" : connected ? "connected" : "not connected";
  return <article className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-start justify-between"><Cable size={19} className="text-accent"/><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${publicActive || connected ? "bg-emerald-500/10 text-emerald-500" : "bg-surface-subtle text-muted"}`}>{statusLabel}</span></div><h2 className="mt-4 font-bold">{item.name}</h2><p className="mt-2 min-h-12 text-xs leading-5 text-muted">{item.note}</p>{item.auth !== "none" ? <><input type="password" value={secret} onChange={e => setSecret(e.target.value)} placeholder={item.profile?.masked_secret ?? (tradingView ? "Create a dedicated 16+ character secret" : "API key")} className="mt-3 w-full rounded-lg border border-line bg-canvas p-2.5 text-xs"/>{tradingView && <p className="mt-1 text-[10px] text-muted">Use a new webhook-only secret—not your TradingView password.</p>}<div className="mt-3 flex gap-2"><button onClick={() => act("test")} disabled={busy} className="flex-1 rounded-lg border border-line py-2 text-xs font-bold">Test</button><button onClick={() => act("save")} disabled={busy} className="flex-1 rounded-lg bg-accent py-2 text-xs font-bold text-white">Save</button></div></> : <p className="mt-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-600">Public server source. No API key or connect action is needed.</p>}{tradingView && item.webhookUrl && <div className="mt-3 rounded-lg bg-surface-subtle p-3"><p className="text-[10px] font-bold uppercase text-muted">Webhook URL</p><button onClick={() => void navigator.clipboard.writeText(item.webhookUrl)} className="mt-1 break-all text-left text-[11px] font-semibold text-accent">{item.webhookUrl}</button><p className="mt-3 text-[10px] font-bold uppercase text-muted">Alert message template</p><button onClick={() => void navigator.clipboard.writeText('{"secret":"YOUR_DEDICATED_SECRET","alert_id":"{{time}}-{{ticker}}-{{interval}}","symbol":"{{ticker}}","timeframe":"{{interval}}","price":"{{close}}","action":"watch"}')} className="mt-1 text-left text-[10px] leading-4 text-muted">Click to copy the JSON template. Replace YOUR_DEDICATED_SECRET with the webhook-only secret you saved.</button></div>}{result && <p className="mt-2 text-[11px] text-muted">{result}</p>}</article>;
}
