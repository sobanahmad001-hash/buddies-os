export const periods=['D1','H4','H1','M15','M5'] as const;
export type Bar={time:number;open:number;high:number;low:number;close:number;volume:number};
export type Frames=Record<typeof periods[number],Bar[]>;
export const durations={D1:86400,H4:14400,H1:3600,M15:900,M5:300};
export const rules=['Sweep & reclaim','Breakout retest'] as const;
export function valid(frames:Frames,now:number){
 return periods.every(k=>{
  const list=frames[k],step=durations[k],age=now-list.at(-1)!.time-step;
  return age>=0 && age<step && list.every((b,i)=>!i||b.time-list[i-1].time>=step-3600*(k==='D1'?1:0))
 }) && frames.M5.slice(-6).every((b,i,a)=>!i||b.time-a[i-1].time===300);
}
export function context(rows:Bar[]){
 const a=rows.slice(-20),last=a.at(-1)!,low=Math.min(...a.map(b=>b.low)),high=Math.max(...a.map(b=>b.high));
 const mean=(xs:Bar[])=>xs.reduce((s,b)=>s+b.close,0)/xs.length;
 const delta=mean(a.slice(-5))-mean(a.slice(0,5)),span=high-low;
 const bias=delta>span*.15?'Rising':delta< -span*.15?'Falling':'Range';
 return {bias,high,low,close:last.close,change:last.close-a[0].open,position:span?(last.close-low)/span:.5};
}
// Use only bars known before the M15 setup. Freeze the same levels for its three trigger bars.
export function evaluate(f:Frames){
 const five=f.M5,last=five.at(-1)!,end=last.time+300;
 const events=[];
 for(const s of f.M15.slice(-2)){
  const close=s.time+900;
  if(end<close||end>close+900)continue;
  const days=f.D1.filter(b=>b.time+86400<=s.time),four=f.H4.filter(b=>b.time+14400<=s.time);
  if(days.length<20||four.length<20||context(days).bias!=='Rising')continue;
  const {low,high}=context(four);
  const prev=f.M15.find(b=>b.time===s.time-900);
  const post=five.filter(b=>b.time>=close);
  for(const rule of rules){
   const sweep=rule===rules[0],level=sweep?low:high;
   if(!(sweep?s.low<low&&s.close>low&&s.close<high:prev&&prev.close>high&&s.low<=high&&s.close>high))continue;
   const breach=post.find(b=>b.low<=s.low),trigger=post.find(b=>b.close>s.high);
   if(breach||trigger&&trigger.time!==last.time||!trigger&&end!==close)continue;
   const phase=trigger?'Confirmed':'Developing';
   events.push({id:[sweep?'sweep':'retest','v1',s.time,phase].join('-'),rule,phase,level,low,high,trigger:s.high,stop:s.low,price:last.close,time:end,expires:trigger?end+300:close+900,setup:s.time,ticks:last.volume});
  }
 }
 return events;
}
// Independent, trailing-window research. No forward data enters the breakout or volume threshold.
export function experiment(rows:Bar[]){
 const split=Math.floor(rows.length*.7);
 return [false,true].map(filter=>{
  let peak=0,drawdown=0,total=0,wins=0,count=0;
  for(let i=Math.max(split,20);i+12<rows.length;i++){
   const b=rows[i],past=rows.slice(i-20,i),exit=rows[i+12];
   if(exit.time-b.time!==3600||b.close<=Math.max(...past.map(x=>x.high)))continue;
   if(filter&&b.volume<=1.2*past.map(x=>x.volume).sort((a,b)=>a-b)[10])continue;
   const move=exit.close-rows[i+1].open;
   total+=move;count++;if(move>0)wins++;
   peak=Math.max(total,peak);drawdown=Math.max(drawdown,peak-total);i+=11;
  }
  return {filter,count,wins,average:count?total/count:null,drawdown};
 });
}

export function calendarState(calendar:any,now:number){
 const age=now-Date.parse(calendar?.asOf);
 const events:{name:string;utc:string;symbol:string;source:string}[]=Array.isArray(calendar?.events)?calendar.events:[];
 const gold=events.filter(e=>e.symbol==="GOLD"&&Number.isFinite(Date.parse(e.utc))).sort((a,b)=>Date.parse(a.utc)-Date.parse(b.utc));
 const fresh=age>=0&&age<25*60000&&gold.length>0&&!calendar.unavailable?.length;
 const block=gold.find(e=>Math.abs(Date.parse(e.utc)-now)<=15*60000);
 return {fresh,block,next:gold.find(e=>Date.parse(e.utc)>now)};
}

export function rangeReading(f:Frames){
 const prior=f.H4.slice(-21,-1),b=f.H4.at(-1)!, {high,low,bias}=context(prior);
 const expansion=b.volume>prior.reduce((s,c)=>s+c.volume,0)/20;
 if(b.low<low&&b.high>high)return "Both edges broke. A single Wyckoff phase is unresolved.";
 if(b.low<low&&b.close>low)return "Possible spring. A retest and recovery are still needed. A failed retest would weaken the accumulation case.";
 if(b.high>high&&b.close<high)return "Possible upthrust. A return above the high would challenge the distribution case.";
 if(b.close>high||b.close<low)return "H4 closed outside the range "+(expansion?"on elevated tick activity.":"without elevated tick activity.")+" Check whether the move holds.";
 return bias==="Range"?"Possible phase B. Accumulation and distribution are both plausible. Neither edge has confirmed a break.":"No clear range phase. The preceding H4 structure is "+bias.toLowerCase()+".";
}
