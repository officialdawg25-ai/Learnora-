// HS256 signing for LiveKit access tokens using Web Crypto (no SDK).
const b64url=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const b64urlText=(s:string)=>b64url(new TextEncoder().encode(s));
export async function signLiveKitToken(apiKey:string,apiSecret:string,claims:Record<string,unknown>){
  const header=b64urlText(JSON.stringify({alg:"HS256",typ:"JWT"}));
  const payload=b64urlText(JSON.stringify({iss:apiKey,...claims}));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(apiSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${header}.${payload}`)));
  return `${header}.${payload}.${b64url(sig)}`;
}
