import { xmWyckoffPhase } from "@/lib/trading-lab/xm-hourly";
import { structurePillar, volumePillar } from "@/lib/trading-lab/engine";

const level = {timeframe:"H1" as const, touches:2, holds:1, lastTest:"2026-11-27", strength:7};
const structure: Pick<ReturnType<typeof structurePillar>,"support"|"resistance"> = {
  support:{...level,kind:"support",price:100},resistance:{...level,kind:"resistance",price:110}
};
const quiet = {...volumePillar([]), available:true,relativeVolume:0.53};
test("quiet uptrend is provisional and names both levels",()=>{
  const phase=xmWyckoffPhase("Uptrend",quiet,structure);
  expect(phase.candidate).toBe("Markup candidate");
  expect(phase.confirm).toContain("above 110");
  expect(phase.invalidate).toContain("below 100");
});
test.each([["spring","Accumulation"],["upthrust","Distribution"]])("range %s yields a conditional phase C candidate",(event,label)=>{
  expect(xmWyckoffPhase("Mixed swings",{...quiet,event,relativeVolume:2},structure).candidate).toContain(label);
});
test("conflicts, missing levels, and missing volume withhold a directional phase",()=>{
  expect(xmWyckoffPhase("Downtrend",{...quiet,event:"spring"},structure).candidate).toBe("Undetermined");
  expect(xmWyckoffPhase("Mixed swings",quiet,structure).candidate).toBe("Undetermined");
  expect(xmWyckoffPhase("Uptrend",quiet,{...structure,support:null}).confirm).toBeNull();
  expect(xmWyckoffPhase("Uptrend",volumePillar([]),structure).confirm).toBeNull();
});
