import type { LabCandle, structurePillar } from "./engine";

export type XmBar = Omit<LabCandle, "time" | "volume"> & { time:number; volume:number };

export function xmHourlyContext(bars: XmBar[]) {
  // MT5 position zero can still change. A successor confirms the preceding bar.
  const candles = bars.slice(0,-1).map(b => ({...b,time:new Date(b.time*1000).toISOString().slice(0,19)}));
  const highs:number[] = [], lows:number[] = [];
  const recent = candles.slice(-48);
  for (let i=2;i<recent.length-2;i++) {
    const around=recent.slice(i-2,i+3).filter((_,j)=>j!==2);
    if (around.every(b=>recent[i].high>b.high)) highs.push(recent[i].high);
    if (around.every(b=>recent[i].low<b.low)) lows.push(recent[i].low);
  }
  let regime="Insufficient confirmed swings";
  if (highs.length>=2 && lows.length>=2) {
    const highChange=highs.at(-1)!-highs.at(-2)!;
    const lowChange=lows.at(-1)!-lows.at(-2)!;
    regime=highChange>0 && lowChange>0 ? "Uptrend · higher swing high and low"
      : highChange<0 && lowChange<0 ? "Downtrend · lower swing high and low" : "Mixed swings · range or transition";
  }
  return {candles,regime};
}

export function xmScenarios(structure: ReturnType<typeof structurePillar>) {
  const {support,resistance,levels}=structure;
  function scenario(side:"above"|"below") {
    const level=side==="above"?resistance:support;
    if (!level) return "No confirmed hourly level on this side.";
    const next=levels.map(l=>l.price).filter(p=>side==="above"?p>level.price:p<level.price)
      .sort((a,b)=>side==="above"?a-b:b-a)[0];
    const target=next===undefined?"The next target is unresolved.":`Next level to watch: ${next}.`;
    return `An hourly close ${side} ${level.price} followed by a hold on retest supports continuation. ${target} A close back inside weakens that case.`;
  }
  return {above:scenario("above"),below:scenario("below")};
}

export function xmWyckoffPhase(
  regime: string,
  volume: Pick<ReturnType<typeof import("./engine").volumePillar>, "relativeVolume" | "event">,
  structure: Pick<ReturnType<typeof structurePillar>, "support" | "resistance">,
) {
  const low = structure.support?.price;
  const high = structure.resistance?.price;
  const ratio = volume.relativeVolume;
  if (ratio === null || low == null || high == null || low >= high) {
    return { candidate: "Undetermined", evidence: "A valid tick-volume baseline and two hourly levels are required.", confirm: null, invalidate: null };
  }
  const up = regime.startsWith("Uptrend");
  const down = regime.startsWith("Downtrend");
  const spring = volume.event?.includes("spring") === true;
  const upthrust = volume.event?.includes("upthrust") === true;
  const mixed = regime.startsWith("Mixed swings");
  const bullish = (up && !upthrust) || (mixed && spring);
  const bearish = (down && !spring) || (mixed && upthrust);
  const relative = `The completed candle recorded ${ratio}× the previous 19-hour mean in XM tick volume.`;
  const above = `An H1 close above ${high} with tick volume at least 1.8× the prior 19-hour mean, followed by a quieter retest that closes above ${high}.`;
  const below = `An H1 close below ${low} with tick volume at least 1.8× the prior 19-hour mean, followed by a quieter retest that closes below ${low}.`;
  if (!bullish && !bearish) {
    return { candidate: "Undetermined", evidence: `${regime}. ${volume.event ?? "No qualifying spring or upthrust on the latest close"}. ${relative}`,
      confirm: `Bullish resolution: ${above}`, invalidate: `Bearish resolution: ${below}` };
  }
  const candidate = up ? "Markup candidate" : down ? "Markdown candidate"
    : spring ? "Accumulation candidate · possible Phase C spring" : "Distribution candidate · possible Phase C upthrust";
  return { candidate, evidence: `${regime}. ${volume.event ?? "No qualifying high-activity event on the latest close"}. ${relative}`,
    confirm: bullish ? above : below,
    invalidate: bullish ? `A completed H1 close below ${low} followed by a failed reclaim.` : `A completed H1 close above ${high} followed by a retest that holds above it.` };
}
