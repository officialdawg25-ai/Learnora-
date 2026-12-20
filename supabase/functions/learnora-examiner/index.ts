// Marks the expression questions of a submitted exam attempt with the Learnora
// answer checker (cas.ts, a byte-identical copy of _shared/cas.ts).
// Only 'equivalent' and 'not_equivalent' award marks; 'undetermined' sends the
// answer to an educator. The answer key never leaves the server.
// AI rubric marking is not done here: it needs provider credentials and an
// agreement study against educators first (blueprint AC-3).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2.58.0";
import {checkAnswer} from "./cas.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:cors});
const env=(k:string)=>Deno.env.get(k)??"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Pending={result_id:string;answer:string|null;key:string|null};
export function verdicts(pending:Pending[]){
  return pending.map((p)=>{
    if(typeof p.answer!=="string"||typeof p.key!=="string") return {result_id:p.result_id,verdict:"undetermined",reason:"missing answer or key"};
    const r=checkAnswer(p.answer,p.key);
    return {result_id:p.result_id,verdict:r.verdict,reason:r.reason};
  });
}
if(import.meta.main) Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json(405,{error:"Method not allowed"});
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return json(401,{error:"Sign in required"});
  const url=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return json(503,{error:"Marking is not configured."});
  let body:any;try{body=await req.json()}catch{return json(400,{error:"Invalid request body"})}
  const sim=String(body?.simulation_id??"");if(!UUID.test(sim))return json(400,{error:"Choose an attempt"});
  const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await userClient.auth.getUser();if(authError||!user)return json(401,{error:"Invalid session"});
  const {data:pending,error}=await admin.rpc("examiner_pending_cas",{p_user_id:user.id,p_sim:sim});
  if(error)return json(503,{error:"Marking could not start. Try again shortly."});
  const list=(pending??[]) as Pending[];
  if(!list.length)return json(200,{recorded:0});
  const results=verdicts(list.slice(0,200));
  const {data,error:recErr}=await admin.rpc("examiner_record_cas",{p_user_id:user.id,p_sim:sim,p_results:results});
  if(recErr)return json(500,{error:"Marks could not be saved."});
  return json(200,{recorded:data?.recorded??0,undetermined:results.filter((r)=>r.verdict==="undetermined").length});
});
