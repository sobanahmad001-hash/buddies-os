import {after, NextRequest, NextResponse} from "next/server";
import {createHash, generateKeyPairSync, sign} from "node:crypto";
import {createClient} from "@/lib/supabase/server";
import {createAdminClient} from "@/lib/supabase/admin";

export const maxDuration=60;
const json=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function keys(){
  const table=createAdminClient().from("trading_push_keys");
  const first=await table.select("public_key,private_key").eq("id",1).maybeSingle();
  if(first.error)throw new Error("Push configuration unavailable");
  if(first.data)return first.data;
  const pair=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
  const jwk=pair.publicKey.export({format:"jwk"});
  const pub=Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x!,"base64url"),Buffer.from(jwk.y!,"base64url")]).toString("base64url");
  const inserted=await table.insert({id:1,public_key:pub,private_key:pair.privateKey.export({format:"pem",type:"pkcs8"}).toString()});
  if(inserted.error && inserted.error.code!=="23505")throw new Error("Push configuration unavailable");
  return (await table.select("public_key,private_key").eq("id",1).single().throwOnError()).data!;
}
async function owner(){return (await (await createClient()).auth.getUser()).data.user;}
export async function GET(){
  if(!await owner())return json({error:"Sign in first"},401);
  return json({key:(await keys()).public_key});
}
export async function POST(req:NextRequest){
  if(req.headers.get("origin")!==req.nextUrl.origin)return json({error:"Invalid origin"},403);
  const user=await owner();if(!user)return json({error:"Sign in first"},401);
  const input=await req.json().catch(()=>null);
  if(typeof input?.endpoint!=="string" || input.endpoint.length>4096)return json({error:"Invalid subscription"},400);
  let url:URL;try{url=new URL(input.endpoint);}catch{return json({error:"Invalid subscription"},400);}
  if(url.protocol!=="https:" || url.username || url.password || url.port ||
    !/^(fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname))return json({error:"Unsupported phone push service"},400);
  const id=createHash("sha256").update(input.endpoint).digest("hex");
  const table=createAdminClient().from("trading_push_devices");
  if(input.action==="enable"){
    const insert=await table.insert({id,user_id:user.id,endpoint:input.endpoint});
    if(insert.error && insert.error.code!=="23505")return json({error:"Could not register phone"},503);
  }
  const device=await table.select("status,last_test").eq("id",id).eq("user_id",user.id).maybeSingle();
  if(device.error)return json({error:"Push status unavailable"},503);
  if(!device.data)return json({error:"Enable this phone first"},404);
  if(input.action==="enable"||input.action==="status")return json(device.data);
  if(input.action!=="test")return json({error:"Unknown action"},400);
  const at=new Date().toISOString();
  const claim=await table.update({last_test:at,status:"scheduled"}).eq("id",id).eq("user_id",user.id)
    .or("last_test.is.null,last_test.lt."+new Date(Date.now()-60000).toISOString()).select("id").maybeSingle();
  if(claim.error||!claim.data)return json({error:"Wait a minute before testing again"},429);
  const key=await keys();
  after(async()=>{
    await new Promise(resolve=>setTimeout(resolve,25000));
    let status="failed";
    try{
      const encode=(obj:object)=>Buffer.from(JSON.stringify(obj)).toString("base64url");
      const header=encode({typ:"JWT",alg:"ES256"})+"."+encode({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:"https://buddies-os.vercel.app"});
      const token=header+"."+sign("sha256",Buffer.from(header),{key:key.private_key,dsaEncoding:"ieee-p1363"}).toString("base64url");
      const res=await fetch(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(9000),headers:{Authorization:"vapid t="+token+", k="+key.public_key,TTL:"120",Urgency:"high","Content-Length":"0"}});
      status=res.ok?"accepted by push service":"push service returned "+res.status;
    }finally{await table.update({status}).eq("id",id).eq("last_test",at);}
  });
  return json({status:"scheduled"},202);
}
