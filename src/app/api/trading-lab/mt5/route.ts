import {ingest} from "@/lib/trading-lab/gold-service";
import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { volumePillar } from "@/lib/trading-lab/engine";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const bar = z.object({
  time: z.number().int().positive(), open: z.number().positive(), high: z.number().positive(),
  low: z.number().positive(), close: z.number().positive(), volume: z.number().int().nonnegative(),
}).strict().refine(b => b.low <= Math.min(b.open, b.close) && b.high >= Math.max(b.open, b.close));
const packet = z.object({
  frames:z.object({D1:z.array(bar).min(24).max(180),H4:z.array(bar).min(24).max(180),H1:z.array(bar).min(24).max(180),M15:z.array(bar).min(24).max(180),M5:z.array(bar).min(24).max(2400)}).strict().optional(),
  observedMs: z.number().int().positive(),
  bars: z.array(bar).min(21).max(501).refine(rows => rows.every((b,i) => !i || b.time > rows[i-1].time)),
}).strict();
const table = () => createAdminClient().from("trading_mt5_feeds");
async function owner() {
  return (await (await createClient()).auth.getUser()).data.user;
}
export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return reply({error:"Invalid origin"},403);
  const user = await owner();
  if (!user) return reply({error:"Sign in first"},401);
  const token = randomBytes(32).toString("hex");
  const {error} = await table().upsert({user_id:user.id, token_hash:hash(token)}, {onConflict:"user_id"});
  return error ? reply({error:"MT5 storage unavailable"},503) : reply({token});
}
export async function PUT(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer [0-9a-f]{64}$/.test(auth)) return reply({error:"Invalid sender token"},401);
  const digest = hash(auth.slice(7));
  const lookup = await table().select("user_id").eq("token_hash",digest).maybeSingle();
  if (lookup.error) return reply({error:"MT5 storage unavailable"},503);
  if (!lookup.data) return reply({error:"Invalid sender token"},401);
  const size = Number(req.headers.get("content-length"));
  if (!size || size > 650000) return reply({error:"Invalid packet size"},413);
  const parsed = packet.safeParse(await req.json().catch(()=>null));
  if (!parsed.success || parsed.data.observedMs > Date.now()+30000 || parsed.data.observedMs < Date.now()-120000)
    return reply({error:"Invalid or expired MT5 snapshot"},400);
  const {observedMs,bars} = parsed.data;
  const {error,data:written} = await table().update({bars, observed_ms:observedMs, received_at:new Date().toISOString()})
    .eq("user_id",lookup.data.user_id).eq("token_hash",digest).lt("observed_ms",observedMs).select("user_id").maybeSingle();
  if(error)return reply({error:"Snapshot write failed"},503);
  const gold=written&&parsed.data.frames?await ingest(lookup.data.user_id,parsed.data.frames,observedMs):false;
  return reply({ok:true,gold});
}
export async function GET() {
  const user = await owner();
  if (!user) return reply({error:"Sign in first"},401);
  const {data,error} = await table().select("received_at,bars").eq("user_id",user.id).maybeSingle();
  if (error) return reply({error:"MT5 storage unavailable"},503);
  if (!data?.bars) return reply({receivedAt:null});
  const rows = packet.shape.bars.parse(data.bars);
  // Terminal bar times represent the clock on the XM chart. Preserve that display clock.
  const closed = rows.slice(0,-1).map(b=>({...b,time:new Date(b.time*1000).toISOString().slice(0,19)}));
  return reply({receivedAt:data.received_at,current:rows.at(-1),lastClosed:closed.at(-1),analysis:volumePillar(closed).summary});
}

