import {periods,context,valid,calendarState,type Frames,durations} from './gold';

export type Release={source:string;title:string;href:string;date:number};
type Desk={frames?:Frames;observed_ms?:number;news?:Release[];cached?:boolean;calendar?:unknown};
export type Reflection={decision:"Observe"|"Wait"|"Demo hypothesis";thesis:string;against:string;invalidate:string;reviewOn:string};
export type DeskReview={id:string;created_at:string;reflection:Reflection;evidence:ReturnType<typeof evidenceFor>};

export function usable(f?:Frames):f is Frames{
 return !!f&&periods.every(k=>Array.isArray(f[k])&&f[k].length>=21&&f[k].every(b=>
  b&&[b.time,b.close,b.low,b.high,b.open,b.volume].every(Number.isFinite)));
}
export function isCurrent(d:Desk|undefined,now:number){
 const age=now-Number(d?.observed_ms);
 return age>=0&&age<330000&&usable(d?.frames)&&valid(d.frames,now/1000);
}
export function evidenceFor(d:Desk,now:number){
 const current=isCurrent(d,now), f=d.frames;
 const readings=current&&f?periods.map(frame=>{
  const bars=f[frame],last=bars.at(-1)!;
  return {frame,closedAt:(last.time+durations[frame])*1000,...context(bars)};
 }):[];
 const calendar=calendarState(d.calendar,now);
 const news=(d.news??[]).filter(s=>['Federal Reserve','ECB'].includes(s.source)&&s.date<=now&&
   /^https:\/\//.test(s.href)&&s.href.length<1024).slice(0,8).map(({source,title,href,date})=>({source,title:title.slice(0,350),href,date}));
 const missing=['Federal Reserve','ECB'].filter(source=>d.cached||!news.some(n=>n.source===source));
 const issues=periods.filter(k=>{
  const bars=f?.[k],step=durations[k];
  if(!Array.isArray(bars)||bars.length<21||!bars.at(-1))return true;
  const age=now/1000-bars.at(-1)!.time-step;
  return age<0||age>=step;
 });
 return {observed:d.observed_ms??0,current,readings,news,missing,issues,
  schedule:calendar.fresh?(calendar.block?'Blackout':'Available'):'Unverified',
  next:calendar.fresh?calendar.next?.utc??null:null};
}
export function compareReview(now:DeskReview['evidence'],prev?:DeskReview['evidence']){
 const old=new Map(prev?.news.map(n=>[n.href,n]));
 const releases=now.news.flatMap(n=>{
  if(now.missing.includes(n.source))return [];
  const before=old.get(n.href);
  if(before&&before.date===n.date&&before.title===n.title)return [];
  return [{...n,kind:!prev?'Baseline':before?'Revised':'New to view'}];
 });
 const shifts=now.readings.flatMap(n=>{
  const before=prev?.readings.find(x=>x.frame===n.frame);
  if(!before||n.closedAt<before.closedAt||n.bias===before.bias&&n.close===before.close)return [];
  return [{frame:n.frame,from:before.bias,to:n.bias,delta:n.close-before.close,revised:n.closedAt===before.closedAt}];
 });
 return {releases,shifts,comparable:!!prev?.current&&now.current&&now.observed>=prev.observed,
  scheduleChanged:!!prev&&(prev.schedule!==now.schedule||prev.next!==now.next)};
}
