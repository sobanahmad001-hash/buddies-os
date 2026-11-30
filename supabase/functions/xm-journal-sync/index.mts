import {createClient} from "npm:@supabase/supabase-js@2.112.3";
import {z} from "npm:zod@4.4.3";
const id=z.string().regex(/^\d{1,20}$/);
const fill=z.object({ticket:id,position_id:id,symbol:z.enum(["GOLD","ETHUSD"]),time_msc:z.number().int().positive(),
 side:z.enum(["buy","sell"]),entry_kind:z.number().int().min(0).max(3),lots:z.number().positive(),
 price:z.number().positive(),profit:z.number(),commission:z.number(),swap:z.number(),fee:z.number(),currency:z.string().max(8)}).strict();
const window=z.object({change:z.number(),ticks:z.number().int().nonnegative()});
const event=z.object({name:z.string().max(300),utc:z.string().datetime(),source:z.enum(["BEA","BLS","Fed","FXStreet","MetaQuotes"]),symbol:z.enum(["GOLD","ETHUSD"]),
 url:z.string().url().regex(/^https:\/\//).max(1200).optional(),kind:z.string().max(40).optional(),values:z.object({actual:z.string().max(60),forecast:z.string().max(60),previous:z.string().max(60),surprise:z.string().max(60).optional()}).optional(),status:z.string().max(120),before:window.nullable(),after:window.nullable(),reaction:z.string().max(120)});
const calendar=z.object({asOf:z.string().datetime(),offsetHours:z.number().int().nullable(),unavailable:z.array(z.string().max(120)).max(12).optional(),events:z.array(event).max(300)});
const trade=z.object({symbol:z.literal("GOLD"),family:z.literal("Scalp"),side:z.union([z.literal(1),z.literal(-1)]),entered:z.string().datetime(),entry:z.number().positive(),stop:z.number().positive(),target:z.number().positive(),risk:z.number().positive()});
const checklist=z.object({signalOpen:z.string().datetime(),checks:z.array(z.object({rule:z.string().max(100),status:z.enum(["pass","fail","unknown"]),evidence:z.string().max(400)})).min(1).max(32)});
const forward=z.object({checklist:checklist.optional(),start:z.string().datetime(),asOf:z.string().datetime(),closed:z.number().int().nonnegative(),wins:z.number().int().nonnegative(),net:z.number(),drawdown:z.number().nonnegative(),open:trade.nullable(),recent:z.array(trade.extend({exit:z.number(),exited:z.string().datetime(),R:z.number()})).max(25)});
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response(null,{status:405});
 const token=req.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)return new Response(null,{status:401});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const owner=await db.from("trading_mt5_feeds").select("user_id").eq("journal_token_hash",hash).maybeSingle();
 if(owner.error || !owner.data)return new Response(null,{status:owner.error?503:401});
 const n=Number(req.headers.get("content-length"));if(n<1||n>500000)return new Response(null,{status:413});
 const packet=z.object({fills:z.array(fill).max(400),calendar:calendar.optional(),forward:forward.optional()}).strict().safeParse(await req.json().catch(()=>null));
 if(!packet.success)return new Response(null,{status:400});
 const user_id=owner.data.user_id;
 if(packet.data.fills.length){
 const result=await db.from("trading_xm_fills").upsert(packet.data.fills.map(f=>({...f,user_id})),{onConflict:"user_id,ticket"});
 if(result.error)return new Response(null,{status:503});}
 if(packet.data.calendar){
 const result=await db.from("trading_xm_calendar").upsert({user_id,snapshot:packet.data.calendar});
 if(result.error)return new Response(null,{status:503});}
 if(packet.data.forward){
 const result=await db.from("trading_xm_forward").upsert({user_id,snapshot:packet.data.forward,received_at:new Date().toISOString()});
 if(result.error)return new Response(null,{status:503});}
 return Response.json({ok:true});
});
