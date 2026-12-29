// Calls to the AI providers, and the choice between the main one and the fallback.
type Env=(name:string)=>string;
export type Chat=Array<{role:string;content:string}>;
export type Provider={provider:string;model:string};
type Answer={text:string;input:number|null;output:number|null};
async function callOpenAI(base: string, key: string, model: string, system: string, messages: Array<{role:string;content:string}>, maxTokens: number, wait: number) {
  const response = await fetch(base.replace(/\/$/,"") + "/chat/completions", {
    method:"POST", headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json"},
    body:JSON.stringify({model,messages:[{role:"system",content:system},...messages],temperature:0.25,max_tokens:maxTokens}),
    signal:AbortSignal.timeout(wait)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message ?? "AI provider request failed");
  return {text:data.choices?.[0]?.message?.content ?? "",input:data.usage?.prompt_tokens ?? null,output:data.usage?.completion_tokens ?? null};
}
async function callAnthropic(key: string, model: string, system: string, messages: Array<{role:string;content:string}>, maxTokens: number, wait: number) {
  const response=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":key,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model,system,messages:messages.map(m=>({role:m.role==="assistant"?"assistant":"user",content:m.content})),max_tokens:maxTokens,temperature:0.25}),signal:AbortSignal.timeout(wait)});
  const data=await response.json(); if(!response.ok) throw new Error(data?.error?.message ?? "AI provider request failed");
  return {text:(data.content??[]).filter((x:any)=>x.type==="text").map((x:any)=>x.text).join("\n"),input:data.usage?.input_tokens??null,output:data.usage?.output_tokens??null};
}
async function callGemini(key: string, model: string, system: string, messages: Array<{role:string;content:string}>, maxTokens: number, wait: number) {
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{method:"POST",signal:AbortSignal.timeout(wait),headers:{"content-type":"application/json","x-goog-api-key":key},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:messages.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})),generationConfig:{temperature:0.25,maxOutputTokens:maxTokens}})});
  const data=await response.json(); if(!response.ok) throw new Error(data?.error?.message ?? "AI provider request failed");
  return {text:(data.candidates?.[0]?.content?.parts??[]).map((x:any)=>x.text??"").join("\n"),input:data.usageMetadata?.promptTokenCount??null,output:data.usageMetadata?.candidatesTokenCount??null};
}

const DEFAULT_MODEL="@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const KEYS:Record<string,string>={workers_ai:"CLOUDFLARE_AI_API_TOKEN",anthropic:"ANTHROPIC_API_KEY",gemini:"GEMINI_API_KEY",openai:"OPENAI_API_KEY",openai_compatible:"OPENAI_API_KEY"};
// The providers to try, in order. The second is used only when LEARNORA_AI_FALLBACK_PROVIDER, its model and its key are all set.
export function providers(env:Env):Provider[]{
  const main=(env("LEARNORA_AI_PROVIDER")||"workers_ai").toLowerCase(), second=env("LEARNORA_AI_FALLBACK_PROVIDER").toLowerCase();
  const list=[{provider:main,model:env("LEARNORA_AI_MODEL")||(main==="workers_ai"?DEFAULT_MODEL:"")}];
  if(second&&second!==main) list.push({provider:second,model:env("LEARNORA_AI_FALLBACK_MODEL")||(second==="workers_ai"?DEFAULT_MODEL:"")});
  return list.filter(p=>KEYS[p.provider]&&p.model&&env(KEYS[p.provider])&&(p.provider!=="workers_ai"||env("CLOUDFLARE_ACCOUNT_ID")));
}
function call(p:Provider,env:Env,system:string,messages:Chat,maxTokens:number,wait:number):Promise<Answer>{
  const key=env(KEYS[p.provider]);
  if(p.provider==="anthropic") return callAnthropic(key,p.model,system,messages,maxTokens,wait);
  if(p.provider==="gemini") return callGemini(key,p.model,system,messages,maxTokens,wait);
  const base=p.provider==="workers_ai"?`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env("CLOUDFLARE_ACCOUNT_ID"))}/ai/v1`:env("LEARNORA_AI_BASE_URL")||"https://api.openai.com/v1";
  return callOpenAI(base,key,p.model,system,messages,maxTokens,wait);
}
// A provider that hangs must not hold the learner indefinitely: 45 seconds in all, shared when there are two to try.
export const TOTAL_WAIT_MS=45000;
export async function ask(list:Provider[],env:Env,system:string,messages:Chat,maxTokens:number,ask1=call):Promise<Answer&Provider>{
  let last:unknown=new Error("No AI provider is configured");
  for(const p of list){
    try{
      const answer=await ask1(p,env,system,messages,maxTokens,Math.floor(TOTAL_WAIT_MS/list.length));
      if(!answer.text.trim()) throw new Error("AI provider returned an empty response");
      return {...answer,...p};
    }catch(error){ last=error; console.error("learnora-ai provider error",p.provider,error instanceof Error?error.message:error); }
  }
  throw last;
}
