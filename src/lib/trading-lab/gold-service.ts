import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {calendarState,evaluate,valid,type Frames} from './gold';
import {sign} from 'node:crypto';

export async function headlines(){
 const feeds=[['Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml'],['ECB','https://www.ecb.europa.eu/rss/press.html']];
 return (await Promise.all(feeds.map(async ([source,url])=>{
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(4500),next:{revalidate:900}});
   if(!r.ok)return [];
   return ((await r.text()).match(/<item\b[^>]*>[\s\S]*?<\/item>/gi)??[]).slice(0,4).flatMap(item=>{
    function field(tag:string){return item.split('<'+tag+'>')[1]?.split('</'+tag+'>')[0]?.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/&amp;/g,'&').trim()??''}
    const href=field('link'),title=field('title'),date=Date.parse(field('pubDate')||field('dc:date'));
    return href.startsWith('https://')&&title&&Number.isFinite(date)?[{source,title,href,date}]:[];
   });
  }catch{return []}
 }))).flat().sort((a,b)=>b.date-a.date);
}
async function notify(uid:string){
 const db=createAdminClient();
 const {data:phones}=await db.from('trading_push_devices').select('endpoint').eq('user_id',uid).limit(10);
 if(!phones?.length)return 'No registered phone';
 const {data:key}=await db.from('trading_push_keys').select('public_key,private_key').eq('id',1).single();
 if(!key)return 'Keys missing';
 const results=await Promise.allSettled(phones.map(async ({endpoint})=>{
  const url=new URL(endpoint);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/^(fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname))return false;
  const enc=(o:object)=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const h=enc({typ:'JWT',alg:'ES256'})+'.'+enc({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://buddies-os.vercel.app'});
  const jwt=h+'.'+sign('sha256',Buffer.from(h),{key:key.private_key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return (await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'vapid t='+jwt+', k='+key.public_key,TTL:'120',Urgency:'high','Content-Length':'0'}})).ok;
 }));
 return results.some(x=>x.status==='fulfilled'&&x.value)?'Push service accepted':'Push unavailable';
}
export async function ingest(uid:string,frames:Frames,ms:number){
 if(!valid(frames,Date.now()/1000))return false;
 const db=createAdminClient(),table=db.from('trading_gold_desk');
 await table.upsert({user_id:uid},{onConflict:'user_id',ignoreDuplicates:true}).throwOnError();
 const {data}=await table.update({frames,observed_ms:ms}).eq('user_id',uid).lt('observed_ms',ms).select('settings,news_at').maybeSingle().throwOnError();
 if(!data)return false;
 if(!data.news_at||Date.now()-Date.parse(data.news_at)>900000){
  const news=await headlines();
  if(news.length)await table.update({news,news_at:new Date().toISOString()}).eq('user_id',uid);
 }
 const candidates=evaluate(frames);
 if(!candidates.length||!data.settings?.active?.length)return true;
 const {data:calendar,error}=await db.from('trading_xm_calendar').select('snapshot').eq('user_id',uid).maybeSingle();
 const schedule=calendarState(calendar?.snapshot,Date.now());
 if(error||schedule.block||(!schedule.fresh&&data.settings.requireCalendar!==false))return true;
 for(const evidence of candidates){
  const cfg=data.settings;
  if(!cfg?.active?.includes(evidence.rule)||cfg.pauseUntil>Date.now()||Date.now()/1000-evidence.time>120)continue;
  const events=db.from('trading_gold_events');
  const {error}=await events.insert({user_id:uid,id:evidence.id,evidence:{...evidence,calendar:schedule.fresh?'Checked':'Unverified'},delivery:'In app'});
  if(error?.code==='23505')continue;
  if(error)throw error;
  if(cfg.push){
   const delivery=await notify(uid).catch(()=>'Push failed');
   await events.update({delivery}).eq('user_id',uid).eq('id',evidence.id);
  }
 }
 return true;
}
