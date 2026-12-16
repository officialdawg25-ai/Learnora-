// Receives LiveKit Cloud webhooks. LiveKit signs each delivery with a JWT
// (HS256, the project API secret) in the Authorization header whose `sha256`
// claim is the base64 SHA-256 of the raw body. Both are verified before the
// event is recorded idempotently by public.record_livekit_event.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.58.0";
import {verifyLiveKitWebhook} from "./verify.ts";
const env=(k:string)=>Deno.env.get(k)??"";
const text=(status:number,body:string)=>new Response(body,{status,headers:{"Content-Type":"text/plain"}});
Deno.serve(async(req:Request)=>{
  if(req.method!=="POST")return text(405,"Method not allowed");
  const url=env("SUPABASE_URL"),service=env("SUPABASE_SERVICE_ROLE_KEY"),lkKey=env("LIVEKIT_API_KEY"),lkSecret=env("LIVEKIT_API_SECRET");
  if(!url||!service||!lkKey||!lkSecret)return text(503,"not configured");
  const raw=await req.text();
  if(!(await verifyLiveKitWebhook(req.headers.get("Authorization")??"",raw,lkKey,lkSecret)))return text(401,"invalid signature");
  let event:any;try{event=JSON.parse(raw)}catch{return text(400,"invalid body")}
  const id=String(event?.id??""),type=String(event?.event??"");if(!id||!type)return text(400,"missing event id");
  const at=Number(event?.createdAt)>0?new Date(Number(event.createdAt)*1000).toISOString():new Date().toISOString();
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc("record_livekit_event",{p_event_id:id,p_event_type:type,p_room_name:event?.room?.name??null,p_identity:event?.participant?.identity??null,p_event_at:at});
  if(error)return text(500,"could not record event");
  return text(200,String(data??"ok"));
});
