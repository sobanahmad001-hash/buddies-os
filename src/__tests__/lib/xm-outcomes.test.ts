import {positionOutcome,summarize,type XmFill} from "@/lib/trading-lab/xm-outcomes";
const fill=(ticket:string,side:string,lots:number,entry_kind:number,profit:number):XmFill=>({ticket,side,lots,entry_kind,profit,time_msc:1000,commission:-1,swap:0,fee:0,position_id:"1",symbol:"GOLD",price:10,currency:"USD"});
const entry=fill("9","buy",1,0,0),half=fill("10","sell",0.5,1,5),last=fill("11","sell",0.5,1,-1);
test("partial exits are one closed outcome after costs",()=>{
 const closed=positionOutcome([last,entry,half])!;
 expect(closed.net).toBe(1);
 expect(summarize([closed,{...closed,net:-3},{...closed,net:0}])).toMatchObject({wins:1,losses:1,even:1,net:-2,lost:3});
});
test("unresolved or reversal histories are excluded",()=>{
 for(const rows of [[entry,half],[half,last],[entry,{...last,entry_kind:2}]])expect(positionOutcome(rows)).toBeNull();
});
