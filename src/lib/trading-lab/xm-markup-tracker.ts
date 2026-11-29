import { structurePillar, volumePillar } from "./engine";
import { xmHourlyContext, xmWyckoffPhase, type XmBar } from "./xm-hourly";

type Stage = "Watching breakout" | "Waiting for retest" | "Waiting for reclaim" | "Confirmed" | "Invalidated" | "History gap";
export type MarkupTrack = {
  stage: Stage; support: number; resistance: number; anchor: number;
  checked: number; changed: number; breakoutVolume: number | null; reason: string;
};

export function trackMarkup(saved: MarkupTrack | null, bars: XmBar[]): MarkupTrack | null {
  const completed = bars.slice(0,-1);
  const last = completed.at(-1);
  if (!last || completed.length < 20) return saved;
  if (!saved) {
    const {candles,regime} = xmHourlyContext(bars);
    const levels = structurePillar({H1:candles},candles);
    const phase = xmWyckoffPhase(regime,volumePillar(candles),levels);
    if (phase.candidate !== "Markup candidate" || !levels.support || !levels.resistance) return null;
    return {stage:"Watching breakout", support:levels.support.price,resistance:levels.resistance.price,
      anchor:last.time,checked:last.time,changed:last.time,breakoutVolume:null,reason:"Markup candidate recorded at the hourly close."};
  }
  if (last.time <= saved.checked || ["Confirmed","Invalidated","History gap"].includes(saved.stage)) return saved;
  const cursor = completed.findIndex(b=>b.time===saved.checked);
  if (cursor < 0 || cursor+1 < 19) return {...saved,stage:"History gap",changed:last.time,reason:"Missing hourly history prevents verification."};
  const t = {...saved};
  function move(stage: Stage, time: number, reason: string) {
    t.stage=stage; t.changed=time; t.reason=reason;
  }
  for (let i=cursor+1;i<completed.length;i++) {
    const b=completed[i];
    t.checked=b.time;
    if (b.close < t.support) {
      if (t.stage==="Waiting for reclaim" && b.high>=t.support) {
        move("Invalidated",b.time,"Price retested support from below and closed below it again.");
        break;
      }
      if(t.stage!=="Waiting for reclaim") move("Waiting for reclaim",b.time,"Price closed below support. Watching for a failed reclaim.");
      t.breakoutVolume=null;
      continue;
    }
    if(t.stage==="Waiting for reclaim") move("Watching breakout",b.time,"Price reclaimed support.");
    if(t.stage==="Waiting for retest") {
      if(b.close>t.resistance) {
        if(b.low<=t.resistance && t.breakoutVolume!==null && b.volume<t.breakoutVolume) {
          move("Confirmed",b.time,"A later candle touched resistance and closed above it on fewer ticks than the breakout.");
          break;
        }
        continue;
      }
      t.breakoutVolume=null;
      move("Watching breakout",b.time,"The breakout lost resistance before a qualifying retest.");
    }
    const baseline=completed.slice(i-19,i).reduce((sum,bar)=>sum+bar.volume,0)/19;
    if(b.close>t.resistance && baseline>0 && b.volume>=1.8*baseline) {
      t.breakoutVolume=b.volume;
      move("Waiting for retest",b.time,"Price closed above resistance on at least 1.8× the previous 19-hour average tick volume.");
    }
  }
  return t;
}
