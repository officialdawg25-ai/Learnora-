import {verifyLiveKitWebhook} from "./verify.ts";
import {signLiveKitToken} from "../livekit-token/jwt.ts";
const assert=(c:boolean,m:string)=>{if(!c)throw new Error(m)};
const sha=async(s:string)=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))));
const now=()=>Math.floor(Date.now()/1000);
Deno.test("access token is a valid HS256 JWT carrying the grant",async()=>{
  const t=await signLiveKitToken("APIkey","secret-1",{sub:"u1",exp:now()+60,video:{room:"learnora-session-x",roomJoin:true,canPublish:false}});
  const [h,p]=t.split(".");const claims=JSON.parse(atob(p.replace(/-/g,"+").replace(/_/g,"/")));
  assert(JSON.parse(atob(h)).alg==="HS256","alg");assert(claims.iss==="APIkey"&&claims.sub==="u1"&&claims.video.canPublish===false,"claims");
  // The same verifier LiveKit-style signatures pass through accepts our signature when the body hash matches.
  const body='{"event":"room_finished"}';
  const signed=await signLiveKitToken("APIkey","secret-1",{exp:now()+60,sha256:await sha(body)});
  assert(await verifyLiveKitWebhook(`Bearer ${signed}`,body,"APIkey","secret-1"),"valid webhook accepted");
});
Deno.test("webhook verification rejects tampering",async()=>{
  const body='{"event":"participant_joined","id":"EV_1"}';
  const signed=await signLiveKitToken("APIkey","secret-1",{exp:now()+60,sha256:await sha(body)});
  assert(!(await verifyLiveKitWebhook(signed,body+" ","APIkey","secret-1")),"body changed");
  assert(!(await verifyLiveKitWebhook(signed,body,"APIkey","other-secret")),"wrong secret");
  assert(!(await verifyLiveKitWebhook(signed,body,"OtherKey","secret-1")),"wrong issuer");
  const expired=await signLiveKitToken("APIkey","secret-1",{exp:now()-600,sha256:await sha(body)});
  assert(!(await verifyLiveKitWebhook(expired,body,"APIkey","secret-1")),"expired");
  assert(!(await verifyLiveKitWebhook("not-a-jwt",body,"APIkey","secret-1")),"garbage");
});
