import {assertEquals,assertRejects} from "jsr:@std/assert@1";
import {ask,providers,TOTAL_WAIT_MS} from "./providers.ts";
const env=(values:Record<string,string>)=>(name:string)=>values[name]??"";
const main={CLOUDFLARE_AI_API_TOKEN:"k",CLOUDFLARE_ACCOUNT_ID:"a"};
const both={...main,LEARNORA_AI_FALLBACK_PROVIDER:"gemini",LEARNORA_AI_FALLBACK_MODEL:"m2",GEMINI_API_KEY:"g"};
const good={text:"Answer",input:1,output:2};
Deno.test("only fully configured providers are used, and the fallback is opt-in",()=>{
  assertEquals(providers(env({})),[]);
  assertEquals(providers(env(main)).map(p=>p.provider),["workers_ai"]);
  assertEquals(providers(env(both)).map(p=>p.provider),["workers_ai","gemini"]);
  assertEquals(providers(env({...both,GEMINI_API_KEY:""})).map(p=>p.provider),["workers_ai"]);
  assertEquals(providers(env({...both,LEARNORA_AI_FALLBACK_MODEL:""})).map(p=>p.provider),["workers_ai"]);
  assertEquals(providers(env({LEARNORA_AI_PROVIDER:"unknown",OPENAI_API_KEY:"k"})),[]);
});
Deno.test("the fallback answers when the main provider fails or returns nothing, within the same total wait",async()=>{
  for(const first of [()=>Promise.reject(new Error("down")),()=>Promise.resolve({...good,text:" "})]){
    const waits:number[]=[];
    const r=await ask(providers(env(both)),env(both),"s",[],10,(p,_e,_s,_m,_t,wait)=>{waits.push(wait);return p.provider==="gemini"?Promise.resolve(good):first();});
    assertEquals([r.provider,r.model,r.text],["gemini","m2","Answer"]);
    assertEquals(waits.reduce((a,b)=>a+b)<=TOTAL_WAIT_MS,true);
  }
});
Deno.test("the main provider's answer is used without calling the fallback",async()=>{
  let calls=0;const r=await ask(providers(env(both)),env(both),"s",[],10,()=>{calls++;return Promise.resolve(good);});
  assertEquals([r.provider,calls],["workers_ai",1]);
});
Deno.test("when everything fails the caller is told, so the allowance can be returned",async()=>{
  await assertRejects(()=>ask(providers(env(both)),env(both),"s",[],10,()=>Promise.reject(new Error("down"))),Error,"down");
});
