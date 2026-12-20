// Verifies LiveKit webhook signatures: HS256 JWT plus body SHA-256 claim.
const fromB64url=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
function same(a:Uint8Array,b:Uint8Array){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0}
export async function verifyLiveKitWebhook(authHeader:string,rawBody:string,apiKey:string,apiSecret:string){
  const jwt=authHeader.replace(/^Bearer\s+/i,"").trim();const parts=jwt.split(".");if(parts.length!==3)return false;
  let header:any,claims:any;try{header=JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));claims=JSON.parse(new TextDecoder().decode(fromB64url(parts[1])))}catch{return false}
  if(header?.alg!=="HS256")return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(apiSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const expected=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${parts[0]}.${parts[1]}`)));
  if(!same(expected,fromB64url(parts[2])))return false;
  const now=Math.floor(Date.now()/1000);
  if(claims.iss!==apiKey)return false;if(typeof claims.exp==="number"&&claims.exp<now-30)return false;if(typeof claims.nbf==="number"&&claims.nbf>now+30)return false;
  const digest=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(rawBody))));
  return typeof claims.sha256==="string"&&claims.sha256===digest;
}
