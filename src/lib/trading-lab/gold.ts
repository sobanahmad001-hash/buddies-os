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
   events.push({id:[sweep?'sweep':'retest','v1',s.time,phase].join('-'),rule,phase,level,low,high,trigger:s.high,stop:s.low,price:last.close,time:end,expires:close+1200,setup:s.time,ticks:last.volume});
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
