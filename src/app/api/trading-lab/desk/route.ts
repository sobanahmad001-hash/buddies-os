import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {headlines} from '@/lib/trading-lab/gold-service';
import {rules,experiment} from '@/lib/trading-lab/gold';
import {z} from 'zod';
const json=(o:object,status=200)=>NextResponse.json(o,{status,headers:{'Cache-Control':'private, no-store'}});
async function owner(){return (await (await createClient()).auth.getUser()).data.user?.id}
export async function GET(){
 const uid=await owner();if(!uid)return json({error:'Sign in first'},401);
 const db=createAdminClient();
 const [state,alerts,devices,news,calendar]=await Promise.all([
  db.from('trading_gold_desk').select('*').eq('user_id',uid).maybeSingle(),
  db.from('trading_gold_events').select('*').eq('user_id',uid).order('created_at',{ascending:false}).limit(60),
  db.from('trading_push_devices').select('id',{count:'exact',head:true}).eq('user_id',uid),headlines(),db.from("trading_xm_calendar").select("snapshot").eq("user_id",uid).maybeSingle()]);
 if(state.error||alerts.error)return json({error:'Desk unavailable'},503);
 const desk=state.data??{},frames=desk.frames;
 return json({...desk,calendar:calendar.data?.snapshot,frames:frames?Object.fromEntries(Object.entries(frames).map(([k,v])=>[k,(v as unknown[]).slice(-300)])):null,
  research:frames?experiment(frames.M5):[],sample:frames?.M5.length,events:alerts.data,phones:devices.count,news:news.length?news:desk.news??[],cached:!news.length});
}
const edit=z.union([z.object({notes:z.string().max(4000)}).strict(),z.object({settings:z.object({active:z.array(z.enum(rules)).max(2),push:z.boolean(),requireCalendar:z.boolean().default(true),pauseUntil:z.number().nonnegative()}).strict()}).strict(),z.object({id:z.string().max(100),decision:z.enum(['Watch','Skipped','Demo logged','Manual trade logged']),review:z.string().max(1500)}).strict()]);
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin)return json({error:'Invalid origin'},403);
 const uid=await owner();if(!uid)return json({error:'Sign in first'},401);
 const parsed=edit.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return json({error:'Invalid changes'},400);
 const input=parsed.data,db=createAdminClient();
 const {error}='id' in input?await db.from('trading_gold_events').update({decision:input.decision,review:input.review}).eq('user_id',uid).eq('id',input.id).select('id').single():
 await db.from('trading_gold_desk').upsert({user_id:uid,...input},{onConflict:'user_id',defaultToNull:false});
 return error?json({error:'Changes could not be saved'},503):json({ok:true});
}
