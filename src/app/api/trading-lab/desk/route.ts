import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {headlines} from '@/lib/trading-lab/gold-service';
import {rules,experiment} from '@/lib/trading-lab/gold';
import {evidenceFor,usable} from '@/lib/trading-lab/research-review';
import {createHash} from 'node:crypto';
import {z} from 'zod';
const json=(o:object,status=200)=>NextResponse.json(o,{status,headers:{'Cache-Control':'private, no-store'}});
async function owner(){return (await (await createClient()).auth.getUser()).data.user?.id}
function snapshot(d:Parameters<typeof evidenceFor>[0]){
 const evidence=evidenceFor(d,Date.now());
 const fingerprint=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
 return {evidence,fingerprint};
}
export async function GET(){
 const uid=await owner();if(!uid)return json({error:'Sign in first'},401);
 const db=createAdminClient();
 const [state,alerts,devices,news,calendar,reviews]=await Promise.all([
  db.from('trading_gold_desk').select('*').eq('user_id',uid).maybeSingle(),
  db.from('trading_gold_events').select('*').eq('user_id',uid).order('created_at',{ascending:false}).limit(60),
  db.from('trading_push_devices').select('id',{count:'exact',head:true}).eq('user_id',uid),headlines(),db.from("trading_xm_calendar").select("snapshot").eq("user_id",uid).maybeSingle(),
  db.from('trading_desk_reviews').select('id,created_at,evidence,reflection').eq('user_id',uid).order('created_at',{ascending:false}).limit(12)]);
 if(state.error||alerts.error)return json({error:'Desk unavailable'},503);
 const desk=state.data??{},frames=usable(desk.frames)?desk.frames:null;
 const proof=snapshot({...desk,calendar:calendar.data?.snapshot,news:news.length?news:desk.news??[],cached:!news.length});
 return json({...desk,fingerprint:proof.fingerprint,reviews:reviews.error?null:reviews.data,calendar:calendar.data?.snapshot,frames:frames?Object.fromEntries(Object.entries(frames).map(([k,v])=>[k,(v as unknown[]).slice(-300)])):null,
  research:frames?experiment(frames.M5):[],sample:frames?.M5.length,events:alerts.data,phones:devices.count,news:news.length?news:desk.news??[],cached:!news.length});
}
const review=z.object({reviewId:z.string().uuid(),previous:z.string().uuid().nullable(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),
 reflection:z.object({decision:z.enum(['Observe','Wait','Demo hypothesis']),thesis:z.string().trim().min(1).max(900),against:z.string().trim().min(1).max(700),
 invalidate:z.string().trim().min(1).max(700),reviewOn:z.string().date()}).strict()}).strict();
const edit=z.union([review,z.object({notes:z.string().max(4000)}).strict(),z.object({settings:z.object({active:z.array(z.enum(rules)).max(2),push:z.boolean(),requireCalendar:z.boolean().default(true),pauseUntil:z.number().nonnegative()}).strict()}).strict(),z.object({id:z.string().max(100),decision:z.enum(['Watch','Skipped','Demo logged','Manual trade logged']),review:z.string().max(1500)}).strict()]);
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin)return json({error:'Invalid origin'},403);
 const uid=await owner();if(!uid)return json({error:'Sign in first'},401);
 const parsed=edit.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return json({error:'Invalid changes'},400);
 const input=parsed.data,db=createAdminClient();
 if('reviewId' in input){
  const {reviewId,previous,reflection,fingerprint}=input;
  const table=()=>db.from('trading_desk_reviews');
  const [state,calendar,news,prior]=await Promise.all([
   db.from('trading_gold_desk').select('frames,observed_ms,news').eq('user_id',uid).maybeSingle(),
   db.from('trading_xm_calendar').select('snapshot').eq('user_id',uid).maybeSingle(),headlines(),
   table().select('id,previous_id,reflection,evidence').eq('user_id',uid).eq('id',reviewId).maybeSingle()
  ]);
  if(state.error||prior.error)return json({error:'Review storage unavailable'},503);
  if(prior.data){
   const row=prior.data;
   return row.previous_id===previous&&Object.entries(reflection).every(([k,v])=>row.reflection[k]===v)
    ?json({ok:true,id:row.id}):json({error:'Review already recorded. Refresh the desk.'},409);
  }
  const desk=state.data??{frames:null,observed_ms:0,news:[]};
  const proof=snapshot({...desk,calendar:calendar.data?.snapshot,news:news.length?news:desk.news??[],cached:!news.length});
  if(proof.fingerprint!==fingerprint)return json({error:'Evidence changed. Refresh and review the new snapshot.'},409);
  if(!proof.evidence.current&&reflection.decision==='Demo hypothesis')return json({error:'Current frames required for a demo hypothesis.'},422);
  const {error}=await table().insert({user_id:uid,id:reviewId,previous_id:previous,reflection,evidence:proof.evidence});
  if(error)return error.code==='23505'||error.code==='23503'?json({error:'Review history changed. Refresh before saving.'},409):json({error:'Review could not be saved.'},503);
  return json({ok:true,id:reviewId});
 }
 const {error}='id' in input?await db.from('trading_gold_events').update({decision:input.decision,review:input.review}).eq('user_id',uid).eq('id',input.id).select('id').single():
 await db.from('trading_gold_desk').upsert({user_id:uid,...input},{onConflict:'user_id',defaultToNull:false});
 return error?json({error:'Changes could not be saved'},503):json({ok:true});
}
