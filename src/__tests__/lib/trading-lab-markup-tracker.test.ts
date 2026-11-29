import { trackMarkup, type MarkupTrack } from "@/lib/trading-lab/xm-markup-tracker";
const initial:MarkupTrack={stage:"Watching breakout",anchor:20,checked:20,changed:20,support:100,resistance:110,breakoutVolume:null,reason:""};
const bar=(time:number,close=105,volume=100,low=104,high=112)=>({time,open:close,close,low,high,volume});
const base=Array.from({length:20},(_,i)=>bar(i+1));
test("breakout needs 1.8x and a separate quieter completed retest",()=>{
  const breakout=bar(21,112,180);
  expect(trackMarkup(initial,[...base,breakout])).toEqual(initial);
  const waiting=trackMarkup(initial,[...base,breakout,bar(22)])!;
  expect(waiting.stage).toBe("Waiting for retest");
  const bars=[...base,breakout,bar(22,112,190),bar(23,111,90),bar(24)];
  expect(trackMarkup(waiting,bars)).toMatchObject({stage:"Confirmed",changed:23});
  expect(trackMarkup(initial,bars)).toEqual(trackMarkup(waiting,bars));
  expect(trackMarkup(initial,[...base,bar(21,112,179),bar(22)])?.stage).toBe("Watching breakout");
});
test("a later failed reclaim invalidates; a successful reclaim resets",()=>{
  const data=[...base,bar(21,99,110,97,105)];
  expect(trackMarkup(initial,[...data,bar(22)])?.stage).toBe("Waiting for reclaim");
  expect(trackMarkup(initial,[...data,bar(22,98,80,96,101),bar(23)])?.stage).toBe("Invalidated");
  expect(trackMarkup(initial,[...data,bar(22,102,80,98,104),bar(23)])?.stage).toBe("Watching breakout");
});
test("history gaps are explicit and closed setups stay closed",()=>{
  expect(trackMarkup(initial,base.map(b=>({...b,time:b.time+100})).concat(bar(121)))?.stage).toBe("History gap");
  const done:MarkupTrack={...initial,stage:"Confirmed"};
  expect(trackMarkup(done,[...base,bar(21),bar(22)])).toEqual(done);
});
