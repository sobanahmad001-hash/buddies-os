import { hourlySteps } from "./hourly-steps";
import { xmHourlyContext, xmScenarios, xmWyckoffPhase, type XmBar } from "./xm-hourly";
import "server-only";
import { resolveConnectorSecret } from "@/lib/trading-lab/connector-secrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildStructureHistories, decide, demoCandles, structurePillar, technicalPillar, volumePillar, type LabCandle, type PillarResult } from "@/lib/trading-lab/engine";

export type LabInterval = "1min" | "5min" | "15min" | "1h" | "4h" | "1day";

export function normalizeLabInterval(value: unknown): LabInterval {
  return value === "1min" || value === "5min" || value === "15min" || value === "4h" || value === "1day" ? value : "1h";
}

const intervalMinutes: Record<LabInterval, number> = { "1min": 1, "5min": 5, "15min": 15, "1h": 60, "4h": 240, "1day": 1440 };

async function twelveDataCandles(userId: string, symbol: string, interval = "1h", outputsize = 220) {
  const key = await resolveConnectorSecret(userId, "twelve_data");
  if (!key) return null;
  const response = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${interval}&outputsize=${outputsize}&timezone=UTC&apikey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Twelve Data request failed (${response.status})`);
  const payload = await response.json();
  if (!Array.isArray(payload.values)) throw new Error(payload.message ?? "Twelve Data returned no candles");
  const bars = payload.values.map((value: Record<string, string>): LabCandle => ({ time: new Date(value.datetime.replace(" ", "T") + "Z").toISOString(), open: Number(value.open), high: Number(value.high), low: Number(value.low), close: Number(value.close), volume: value.volume != null && value.volume !== "" && Number.isFinite(Number(value.volume)) && Number(value.volume) >= 0 ? Number(value.volume) : null })).sort((a:LabCandle,b:LabCandle)=>a.time.localeCompare(b.time));
  const duration=intervalMinutes[normalizeLabInterval(interval)]*60000;
  const completed=bars.filter((b:LabCandle)=>Date.parse(b.time)+duration<=Date.now());
  if (!completed.length || completed.some((b:LabCandle,i:number)=>![b.open,b.high,b.low,b.close].every(v=>Number.isFinite(v)&&v>0) || b.low>Math.min(b.open,b.close) || b.high<Math.max(b.open,b.close) || (i>0&&b.time===completed[i-1].time))) throw new Error("Provider candles are missing or invalid");
  return completed;
}

async function fredFundamental(userId: string): Promise<PillarResult> {
  const key = await resolveConnectorSecret(userId, "fred");
  if (!key) return { bias: "unavailable", score: 0, confidence: 0, summary: "FRED macro connector is not configured", evidence: [], warnings: ["Connect FRED to add real yields, nominal yields and dollar context"] };
  const getSeries = async (series: string) => {
    const response = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${series}&api_key=${key}&file_type=json&sort_order=desc&limit=2`, { signal: AbortSignal.timeout(10_000), next: { revalidate: 3600 } });
    if (!response.ok) return null; const values = (await response.json()).observations?.map((item: { value: string }) => Number(item.value)).filter(Number.isFinite) ?? [];
    return values.length ? { latest: values[0], previous: values[1] ?? values[0] } : null;
  };
  const [real, nominal, dollar] = await Promise.all([getSeries("DFII10"), getSeries("DGS10"), getSeries("DTWEXBGS")]);
  let score = 0; const evidence: string[] = [];
  for (const [name, item] of [["10Y real yield", real], ["10Y nominal yield", nominal], ["Broad dollar", dollar]] as const) {
    if (!item) continue; const change = item.latest - item.previous; score += change < 0 ? 1 : change > 0 ? -1 : 0; evidence.push(`${name}: ${item.latest} (${change >= 0 ? "+" : ""}${Number(change.toFixed(3))})`);
  }
  const bias = score >= 2 ? "bullish" : score <= -2 ? "bearish" : "neutral";
  return { bias, score, confidence: evidence.length === 3 ? 70 : 50, summary: `${bias} gold macro pressure from available FRED series`, evidence, warnings: ["Economic-calendar and COT context remain separate inputs"] };
}

async function cftcGoldPositioning(userId: string): Promise<PillarResult & { asOf?: string; openInterest?: number | null }> {
  try {
    const query = new URLSearchParams({ "$where": "cftc_contract_market_code='088691'", "$order": "report_date_as_yyyy_mm_dd DESC", "$limit": "2" });
    const response = await fetch(`https://publicreporting.cftc.gov/resource/6dca-aqww.json?${query}`, { signal: AbortSignal.timeout(10_000), next: { revalidate: 21_600 } });
    if (!response.ok) throw new Error(`CFTC request failed (${response.status})`);
    const rows = await response.json() as Record<string, string>[];
    const latest = rows[0];
    if (!latest) throw new Error("CFTC returned no gold positioning row");
    const long = Number(latest.noncomm_positions_long_all); const short = Number(latest.noncomm_positions_short_all); const openInterest = Number(latest.open_interest_all);
    if (![long, short, openInterest].every(Number.isFinite)) throw new Error("CFTC response shape changed");
    const net = long - short; const ratio = openInterest ? net / openInterest : 0;
    const bias = ratio > .08 ? "bullish" : ratio < -.08 ? "bearish" : "neutral";
    const asOf = latest.report_date_as_yyyy_mm_dd;
    try {
      await createAdminClient().from("trading_connector_profiles").upsert({ user_id: userId, provider: "cftc", label: "CFTC COT", masked_secret: "No key required", capabilities: ["positioning"], status: "connected", last_checked_at: new Date().toISOString(), last_success_at: new Date().toISOString(), last_error: null }, { onConflict: "user_id,provider" });
    } catch { /* Usage tracking must never suppress valid public market data. */ }
    return { bias, score: bias === "bullish" ? 1 : bias === "bearish" ? -1 : 0, confidence: 55, summary: `${bias} weekly CFTC positioning`, evidence: [`Non-commercial net ${net.toLocaleString()} contracts`, `Open interest ${openInterest.toLocaleString()}`, `Report date ${asOf}`], warnings: ["Weekly CFTC positioning is context only, never an intraday trigger"], asOf, openInterest };
  } catch (error) {
    return { bias: "unavailable", score: 0, confidence: 0, summary: "CFTC weekly positioning is unavailable", evidence: [], warnings: [error instanceof Error ? error.message : "CFTC request failed"], openInterest: null };
  }
}

export async function getLabSnapshot(userId: string, symbol = "XAU/USD", allowDemo = true, requestedInterval: unknown = "1h") {
  const interval = normalizeLabInterval(requestedInterval);
  let candles: LabCandle[] | null = null; let source = "Twelve Data"; let demo = false;
  let feedStatus: "reported" | "unconfigured" | "unavailable" = "reported";
  let xmOffset: number | null = null;
  let xmReceived = 0;
  let xm: ReturnType<typeof xmHourlyContext> | null = null;
  if (interval === "1h" && ["XAU/USD","GOLD"].includes(symbol.toUpperCase())) {
    const {data,error}=await createAdminClient().from("trading_mt5_feeds").select("bars,received_at").eq("user_id",userId).maybeSingle();
    if(error) throw new Error("Could not read your XM feed");
    if(data) {
      if(!Array.isArray(data.bars) || data.bars.length<21) throw new Error("Waiting for completed XM hourly bars");
      xm=xmHourlyContext(data.bars as XmBar[]);
      candles=xm.candles;
      xmReceived=Date.parse(data.received_at);
      const {data:clock}=await createAdminClient().from("trading_xm_calendar").select("snapshot").eq("user_id",userId).maybeSingle();
      const sample=clock?.snapshot;
      const sampleAge=Date.now()-Date.parse(sample?.asOf);
      if(sampleAge>=0 && sampleAge<25*60000 && [2,3].includes(sample?.offsetHours))xmOffset=sample.offsetHours;
      source="XM Global MT5 · GOLD · broker time · tick volume";
    }
  }
  try {
    candles ??= await twelveDataCandles(userId, symbol, interval);
    if (!candles) feedStatus = "unconfigured";
  } catch (error) {
    if (!allowDemo) throw error;
    feedStatus = "unavailable";
  }
  if (!candles) { if (!allowDemo) throw new Error("No historical-bar connector is configured"); candles = demoCandles(220, intervalMinutes[interval]); source = "Built-in deterministic preview dataset"; demo = true; }
  const retrievedAt = new Date().toISOString();
  const technical = technicalPillar(candles); const volume = volumePillar(candles);
  let structureHistories: { D1: LabCandle[]; H4: LabCandle[]; H1: LabCandle[] };
  if (xm) { structureHistories = { H1: candles, H4: [], D1: [] }; } else if (demo) {
    const history = demoCandles(1200); structureHistories = buildStructureHistories(history);
  } else {
    const safeHistory = async (interval: string, outputsize: number, fallback: LabCandle[]) => { try { return await twelveDataCandles(userId, symbol, interval, outputsize) ?? fallback; } catch { return fallback; } };
    const [h1, h4, d1] = await Promise.all([safeHistory("1h", 1500, interval === "1h" ? candles : []), safeHistory("4h", 1500, interval === "4h" ? candles : []), safeHistory("1day", 800, interval === "1day" ? candles : [])]);
    structureHistories = { H1: h1, H4: h4, D1: d1 };
  }
  const structure = structurePillar(structureHistories, candles);
  const [macro, positioning] = await Promise.all([demo ? Promise.resolve({ bias: "neutral", score: 0, confidence: 25, summary: "Preview macro context is neutral", evidence: ["Connect FRED for live macro evidence"], warnings: ["Demo context is not a live-market fact"] } as PillarResult) : fredFundamental(userId), cftcGoldPositioning(userId)]);
  const availableFundamentals = [macro, positioning].filter(item => item.bias !== "unavailable");
  const fundamental: PillarResult = availableFundamentals.length ? { bias: availableFundamentals.reduce((sum, item) => sum + item.score, 0) > 0 ? "bullish" : availableFundamentals.reduce((sum, item) => sum + item.score, 0) < 0 ? "bearish" : "neutral", score: availableFundamentals.reduce((sum, item) => sum + item.score, 0), confidence: Math.round(availableFundamentals.reduce((sum, item) => sum + item.confidence, 0) / availableFundamentals.length), summary: `${macro.summary}; ${positioning.summary}`, evidence: [...macro.evidence, ...positioning.evidence], warnings: [...macro.warnings, ...positioning.warnings] } : { bias: "unavailable", score: 0, confidence: 0, summary: "Macro and positioning data are unavailable", evidence: [], warnings: [...macro.warnings, ...positioning.warnings] };
  const last = candles.at(-1)!;
  const intervalMs = intervalMinutes[interval] * 60_000;
  const closeTime = Date.parse(xm ? last.time+"Z" : last.time) + intervalMs - (xmOffset??0)*3600000;
  const ageAtEvaluationMs = Date.now() - closeTime;
  // A later completed bar is expected after one full interval. A gap alone
  // cannot distinguish a closed market from delayed or missing provider data.
  const fresh = (!xm || (xmOffset!==null && Date.now()-xmReceived<45000)) && !demo && ageAtEvaluationMs >= 0 && ageAtEvaluationMs < intervalMs;
  const lastBarClosedAt = xm ? new Date(Date.parse(last.time+"Z")+intervalMs).toISOString().slice(0,19)+" XM time" : new Date(closeTime).toISOString();
  const verifiedUtc = xm && fresh ? new Date(closeTime-intervalMs).toISOString() : null;
  return { verifiedUtc, xmHourly: xm ? { step: hourlySteps(xm.candles).at(-1), regime:xm.regime, ...xmScenarios(structure) } : null, symbol, interval, source, demo, feedStatus, retrievedAt, lastBarClosedAt, asOf: last.time, currentPrice: last.close, candles, dataQuality: { price: demo ? "preview" : fresh ? "reported" : xm && Math.abs(ageAtEvaluationMs)<4*3600000 ? "broker-time-unverified" : "stale", volume: volume.available ? demo ? "preview" : "reported" : "unavailable", macro: macro.bias === "unavailable" ? "unavailable" : demo ? "preview" : "reported", positioning: positioning.bias === "unavailable" ? "unavailable" : "official-weekly", structure: structure.levels.length ? demo ? "preview" : xm ? "reported-hourly" : "reported-multi-timeframe" : "unavailable" }, fundamental, positioning, technical, volume: xm ? { ...volume, phase: xmWyckoffPhase(xm.regime, volume, structure) } : volume, structure, decision: decide(fundamental, technical, volume, fresh, structure) };
}
