// Issues a short-lived LiveKit access token for a scheduled class session.
// Access (host / participant / observer), the joining window and the waiting
// room are decided in the database by public.live_session_access; this function
// only signs what the database allows. The LiveKit API secret never leaves here.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.58.0";
import {signLiveKitToken} from "./jwt.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:cors});
const env=(k:string)=>Deno.env.get(k)??"";
const TOKEN_TTL_SECONDS=2*60*60;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FRIENDLY:Record<string,string>={
  authentication_required:"Sign in to join this class.",not_found:"This class session could not be found.",
  not_a_member:"You are not enrolled in this class.",not_open_yet:"This class is not open yet.",
  session_window_closed:"This class has ended.",waiting_for_host:"Waiting for the educator to start the class.",
  session_cancelled:"This class was cancelled.",session_completed:"This class has ended.",session_rescheduled:"This class was rescheduled."};
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json(405,{error:"Method not allowed"});
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return json(401,{error:"Sign in required"});
  const url=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY");
  const lkUrl=env("LIVEKIT_URL"),lkKey=env("LIVEKIT_API_KEY"),lkSecret=env("LIVEKIT_API_SECRET");
  if(!url||!anon||!service||!lkUrl||!lkKey||!lkSecret)return json(503,{error:"Live classes are not configured yet."});
  let body:any;try{body=await req.json()}catch{return json(400,{error:"Invalid request body"})}
  const sessionId=String(body?.session_id??"");if(!UUID.test(sessionId))return json(400,{error:"Choose a class session"});
  const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await userClient.auth.getUser();if(authError||!user)return json(401,{error:"Invalid session"});
  const {data:access,error:accessError}=await admin.rpc("live_session_access",{p_session_id:sessionId,p_user_id:user.id});
  if(accessError||!access)return json(503,{error:"Class access could not be checked. Try again shortly."});
  if(!access.allowed){const status=access.reason==="not_a_member"||access.reason==="not_found"?403:409;return json(status,{error:FRIENDLY[access.reason]??"You cannot join this class right now.",reason:access.reason,opens_at:access.opens_at??null});}
  const role=String(access.role);
  // Count hosting / joining once per session per person, so reconnects are free.
  const {data:prior}=await admin.from("live_session_attendance").select("token_issued_count").eq("session_id",sessionId).eq("user_id",user.id).maybeSingle();
  if(!prior||Number(prior.token_issued_count)===0){
    const feature=role==="host"?"live.session.host":"live.session.join";
    const {data:ent,error:entError}=await admin.rpc("consume_entitlement",{p_user_id:user.id,p_feature_code:feature,p_quantity:1,p_context:{session_id:sessionId,role}});
    if(entError)return json(503,{error:"Plan limits could not be checked. Try again shortly."});
    if(!ent?.allowed)return json(402,{error:role==="host"?"Your plan's live-class hosting limit has been reached.":"Your plan does not include live classes.",reason:ent?.reason??"not_in_plan",upgrade_plans:ent?.upgrade_plans??[]});
  }
  const {data:profile}=await admin.from("profiles").select("display_name").eq("id",user.id).maybeSingle();
  const now=Math.floor(Date.now()/1000);
  const token=await signLiveKitToken(lkKey,lkSecret,{
    sub:user.id,name:String(profile?.display_name||"Learnora user").slice(0,80),nbf:now-10,exp:now+TOKEN_TTL_SECONDS,
    metadata:JSON.stringify({role}),
    video:{room:access.room,roomJoin:true,canSubscribe:true,canPublish:Boolean(access.can_publish),canPublishData:Boolean(access.can_publish_data),roomAdmin:Boolean(access.room_admin)}});
  const {error:recordError}=await admin.rpc("record_live_session_token",{p_session_id:sessionId,p_user_id:user.id,p_role:role});
  if(recordError)return json(500,{error:"Attendance could not be recorded"});
  return json(200,{server_url:lkUrl,token,role,room:access.room,can_publish:Boolean(access.can_publish),expires_at:new Date((now+TOKEN_TTL_SECONDS)*1000).toISOString()});
});
